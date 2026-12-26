'use strict';
/* Действия приложения — то, что вызывают интерфейс, бинды и наблюдатель. */

const path = require('node:path');
const fs = require('node:fs');
const https = require('node:https');
const { app, dialog, shell } = require('electron');
const { execFile } = require('node:child_process');
const catalog = require('../shared/games.js');
const { pretty } = require('./hotkeys');

const execFileAsync = (file, args) =>
  new Promise((resolve) => {
    execFile(file, args, { windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (error, stdout) => {
      resolve(error ? '' : String(stdout || ''));
    });
  });

function createActions(deps) {
  const { store, engine, bridge, hotkeys, log, emit, getWindow, overlay, showMain, onState } = deps;
  let watcher = null;
  let lastError = null;

  const info = () => ({
    version: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    platform: process.platform,
    osVersion: `${process.getSystemVersion ? 'Windows ' + process.getSystemVersion() : process.platform}`,
    packaged: app.isPackaged,
    dataPath: store.dir
  });

  const snapshot = () => ({
    settings: store.settings,
    monitors: engine.monitors,
    stretched: engine.stretched,
    foreground: watcher ? watcher.foreground : { process: '', title: '' },
    version: app.getVersion(),
    platform: process.platform,
    info: info(),
    lastError
  });

  const broadcast = (channel, payload) => emit(channel, payload);

  const pushState = () => {
    broadcast('engine:state', snapshot());
    if (onState) onState();
  };

  /* ─────────── Бинды ─────────── */
  const registerHotkeys = () => {
    const result = hotkeys.registerAll();
    if (result.failed.length) {
      lastError = `Клавиша ${pretty(result.failed[0])} занята другой программой`;
      broadcast('engine:error', { error: lastError });
    } else {
      lastError = null;
    }
    return result;
  };

  /* ─────────── Растяг ─────────── */
  const applyStretch = async ({ gameId = null, reason = 'manual' } = {}) => {
    const settings = store.settings;
    const game = gameId ? store.settings.games.find((item) => item.id === gameId) : null;
    const result = await engine.apply({
      quality: settings.quality,
      displayId: settings.displayId,
      baseRes: (game && game.base) || settings.baseRes,
      switchMode: settings.switchMode,
      gameId: gameId || settings.activeGameId,
      reason
    });
    if (result.ok) {
      lastError = null;
      if (gameId && gameId !== settings.activeGameId) store.patch({ activeGameId: gameId });
    } else {
      lastError = result.error;
    }
    pushState();
    return result;
  };

  const releaseStretch = async ({ silent = false } = {}) => {
    const result = await engine.release({ silent });
    if (!silent) pushState();
    return result;
  };

  const toggleStretch = async (opts = {}) => {
    if (engine.stretched) return releaseStretch({ silent: false });
    return applyStretch(opts);
  };

  /* ─────────── Настройки ─────────── */
  const applyAutostart = (enabled) => {
    if (!app.isPackaged) return;
    try {
      app.setLoginItemSettings({
        openAtLogin: !!enabled,
        path: process.execPath,
        args: ['--hidden']
      });
    } catch (error) {
      log('autostart: ' + error.message);
    }
  };

  const patch = async (patchObject = {}) => {
    const before = store.settings;
    const next = store.patch(patchObject);

    if ('autostart' in patchObject) applyAutostart(next.autostart);

    const hotkeyChanged = 'hotkey' in patchObject;
    const gamesHotkeysChanged =
      Array.isArray(patchObject.games) &&
      JSON.stringify(before.games.map((game) => game.hotkey)) !== JSON.stringify(patchObject.games.map((game) => game.hotkey));

    if (hotkeyChanged || gamesHotkeysChanged) registerHotkeys();

    // Если растяг уже включён — сразу применяем новые настройки качества/дисплея.
    if (engine.stretched && ('quality' in patchObject || 'baseRes' in patchObject || 'displayId' in patchObject)) {
      await applyStretch({ gameId: engine.current ? engine.current.gameId : next.activeGameId, reason: engine.current ? engine.current.reason : 'manual' });
    }

    pushState();
    return snapshot();
  };

  /* ─────────── Игры ─────────── */
  const selectGame = async (id) => {
    store.patch({ activeGameId: id });
    pushState();
    return snapshot();
  };

  const addGame = async (game) => {
    if (!game || !game.id) throw new Error('Игра без идентификатора');
    store.addGame(game);
    registerHotkeys();
    pushState();
    return snapshot();
  };

  const removeGame = async (id) => {
    store.removeGame(id);
    registerHotkeys();
    pushState();
    return snapshot();
  };

  const pickExe = async () => {
    const window = getWindow();
    const result = await dialog.showOpenDialog(window, {
      title: 'Выберите .exe игры',
      properties: ['openFile'],
      filters: [{ name: 'Программы', extensions: ['exe'] }]
    });
    if (result.canceled || !result.filePaths.length) return null;
    const file = result.filePaths[0];
    const exe = path.basename(file);
    const known = catalog.find((item) => item.exe.some((name) => name.toLowerCase() === exe.toLowerCase()));
    const name = known ? known.name : exe.replace(/\.exe$/i, '').replace(/[-_]+/g, ' ').trim();
    return {
      id: known ? known.id : 'custom-' + exe.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      name,
      exe: [exe],
      path: file,
      letters: (known ? known.letters : name.slice(0, 2)).toUpperCase(),
      accent: known ? known.accent : 'orange',
      base: known ? known.base : store.settings.baseRes,
      custom: !known
    };
  };

  const runningGames = async () => {
    if (process.platform !== 'win32') {
      return [{ name: 'Counter-Strike 2', exe: 'cs2.exe', path: null }];
    }
    const output = await execFileAsync('tasklist', ['/fo', 'csv', '/nh']);
    if (!output) return [];
    const exes = new Set();
    output.split(/\r?\n/).forEach((line) => {
      const match = line.match(/^"([^"]+)","(\d+)"/);
      if (match) exes.add(match[1].toLowerCase());
    });
    const known = new Map();
    catalog.forEach((game) => game.exe.forEach((exe) => known.set(exe.toLowerCase(), game)));
    store.settings.games.forEach((game) => (game.exe || []).forEach((exe) => known.set(String(exe).toLowerCase(), game)));

    const seen = new Set();
    const result = [];
    exes.forEach((exe) => {
      const game = known.get(exe);
      if (!game || seen.has(game.id)) return;
      seen.add(game.id);
      result.push({ name: game.name, exe, path: null, id: game.id });
    });
    return result;
  };

  /* ─────────── Бинды из интерфейса ─────────── */
  const setHotkey = async (accelerator, gameId) => {
    const check = hotkeys.test(accelerator);
    if (!check.ok) return { ok: false, error: check.error };

    if (gameId) {
      const games = store.settings.games.map((game) => (game.id === gameId ? Object.assign({}, game, { hotkey: accelerator }) : game));
      store.patch({ games });
    } else {
      store.patch({ hotkey: accelerator });
    }
    registerHotkeys();
    pushState();
    return { ok: true, accelerator };
  };

  /* ─────────── Прочее ─────────── */
  const showOverlay = (on, accelerator) => {
    if (!store.settings.overlayToast) return;
    if (overlay) overlay.show(on, accelerator);
  };

  const openData = async () => {
    try {
      fs.mkdirSync(store.dir, { recursive: true });
      await shell.openPath(store.dir);
      return true;
    } catch (error) {
      return false;
    }
  };

  const resetAll = async () => {
    await engine.release({ silent: true });
    store.reset();
    applyAutostart(false);
    registerHotkeys();
    pushState();
    return snapshot();
  };

  const resetStretch = async () => {
    const result = await engine.release({ silent: false });
    pushState();
    return result;
  };

  const checkUpdate = async () => {
    const current = app.getVersion();
    const latest = await new Promise((resolve) => {
      const request = https.get(
        {
          hostname: 'api.github.com',
          path: '/repos/granat0v/GranatovPlayer/releases/latest',
          headers: { 'User-Agent': 'grtvSprain' },
          timeout: 5000
        },
        (response) => {
          let body = '';
          response.on('data', (chunk) => (body += chunk));
          response.on('end', () => {
            try {
              const parsed = JSON.parse(body);
              resolve(String(parsed.tag_name || '').replace(/^v/, '') || current);
            } catch {
              resolve(current);
            }
          });
        }
      );
      request.on('error', () => resolve(current));
      request.on('timeout', () => {
        request.destroy();
        resolve(current);
      });
    });
    return { ok: true, latest, hasUpdate: latest !== current && latest > current };
  };

  return {
    info,
    snapshot,
    pushState,
    patch,
    selectGame,
    addGame,
    removeGame,
    pickExe,
    runningGames,
    setHotkey,
    registerHotkeys,
    applyStretch,
    releaseStretch,
    toggleStretch,
    showOverlay,
    openData,
    resetAll,
    resetStretch,
    checkUpdate,
    attachWatcher(instance) {
      watcher = instance;
    },
    get lastError() {
      return lastError;
    },
    clearError() {
      lastError = null;
    },
    showMain
  };
}

module.exports = { createActions };
