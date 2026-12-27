'use strict';
/* Действия приложения — то, что вызывают интерфейс, бинды и наблюдатель. */

const path = require('node:path');
const fs = require('node:fs');
const https = require('node:https');
const { app, dialog, shell } = require('electron');
const { execFile } = require('node:child_process');
const catalog = require('../shared/games.js');
const { detectInstalled } = require('./detect');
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

  let detectedCache = { at: 0, value: null };

  const snapshot = () => {
    const fitting = engine.fitting ? engine.fitting(store.settings.displayId) : null;
    return {
      settings: store.settings,
      monitors: engine.monitors,
      stretched: engine.stretched,
      foreground: watcher ? watcher.foreground : { process: '', title: '' },
      fitting,
      method: engine.current ? engine.current.method : null,
      lastApply: engine.lastApply || null,
      runningApps: runningCache.value || [],
      saturation: saturationFor(store.settings.activeGameId),
      colorLive: engine.color ? engine.color.value : 100,
      pollMs: watcher && watcher.interval ? watcher.interval() : 0,
      // Сколько процессора занимает само приложение — видно в «Диагностике».
      cpu: (() => {
        try {
          return Math.round(
            app.getAppMetrics().reduce((sum, item) => sum + ((item.cpu && item.cpu.percentCPUUsage) || 0), 0)
          );
        } catch (error) {
          return 0;
        }
      })(),
      colorOk: engine.color ? engine.color.ok : true,
      version: app.getVersion(),
      platform: process.platform,
      info: info(),
      lastError
    };
  };

  const broadcast = (channel, payload) => emit(channel, payload);
  const runningCache = { at: 0, value: [] };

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

  /* ─────────── Цветокор ─────────── */
  /* Насыщенность живёт в профиле игры: у каждого приложения своя, а вне игр
     экран остаётся нетронутым. */
  const saturationFor = (gameId) => {
    const game = gameId ? store.settings.games.find((item) => item.id === gameId) : null;
    const value = game && typeof game.saturation === 'number' ? game.saturation : 100;
    return Math.max(0, Math.min(200, Math.round(value)));
  };

  const gameInFocus = () => {
    if (!watcher) return null;
    const process = (watcher.foreground && watcher.foreground.process) || '';
    if (!process) return null;
    return store.settings.games.find((game) =>
      (game.exe || []).some((exe) => String(exe).toLowerCase() === process.toLowerCase())
    ) || null;
  };

  /* ─────────── Растяг ─────────── */
  const applyStretch = async ({ gameId = null, reason = 'manual', forceMode = false } = {}) => {
    const settings = store.settings;
    const game = gameId ? store.settings.games.find((item) => item.id === gameId) : null;
    const fitting = engine.fitting ? engine.fitting(settings.displayId) : null;
    // Автоподгонка: пока пользователь не выбрал разрешение вручную, берём
    // лучшее 4:3, которое даёт эта панель.
    const baseRes =
      settings.baseMode === 'manual'
        ? settings.baseRes
        : (fitting && fitting.available ? fitting.baseRes : (game && game.base) || settings.baseRes);
    const result = await engine.apply({
      quality: settings.quality,
      displayId: settings.displayId,
      baseRes,
      saturation: saturationFor(gameId || settings.activeGameId),
      switchMode: settings.switchMode,
      // Растяг рабочего стола — тот же видимый путь, что и кнопка «Проверить»:
      // без него на панелях ноутбуков нажатие выглядит как «ничего не произошло».
      desktopStretch: !!settings.stretchDesktop,
      forceMode,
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

  /* Цветокор включается только для приложения в фокусе и снимается, как только
     оно ушло на второй план — рабочий стол и чужие окна остаются как есть. */
  const syncColor = async (gameId) => {
    const target = gameId === undefined ? (gameInFocus() || { id: null }) : { id: gameId };
    const value = target.id ? saturationFor(target.id) : 100;
    if (engine.color && engine.color.value === value) return { ok: true, value };
    return engine.applyColor(value);
  };

  const applyColorSetting = () => syncColor();

  const releaseStretch = async ({ silent = false } = {}) => {
    const result = await engine.release({ silent });
    // Растяг снят, но игра всё ещё в фокусе — цветокор остаётся.
    await syncColor();
    if (!silent) pushState();
    return result;
  };

  const toggleStretch = async (opts = {}) => {
    if (engine.stretched) return releaseStretch({ silent: false });
    return applyStretch(opts);
  };

  /** Проверка «на живую»: включаем растяг с гарантированно видимым эффектом и откатываем. */
  const previewStretch = async ({ ms = 2200 } = {}) => {
    if (engine.stretched) return { ok: false, error: 'Растяг уже включён — сначала выключите его биндом' };
    const applied = await applyStretch({ reason: 'preview', forceMode: true });
    if (!applied.ok) return applied;
    await new Promise((resolve) => setTimeout(resolve, ms));
    await releaseStretch({ silent: false });
    return { ok: true, method: applied.method };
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
    if (
      engine.stretched &&
      ('quality' in patchObject ||
        'baseRes' in patchObject ||
        'baseMode' in patchObject ||
        'displayId' in patchObject ||
        'stretchDesktop' in patchObject)
    ) {
      await applyStretch({ gameId: engine.current ? engine.current.gameId : next.activeGameId, reason: engine.current ? engine.current.reason : 'manual' });
    }

    if ('games' in patchObject) {
      await syncColor();
    }

    // Настройки могли включить авто-растяг или сменить область — будим наблюдатель.
    if (watcher && watcher.nudge) watcher.nudge();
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
    const fitting = engine.fitting ? engine.fitting(store.settings.displayId) : null;
    const prepared = Object.assign({}, game);
    if (!prepared.base && fitting && fitting.available) prepared.base = fitting.baseRes;
    store.addGame(prepared);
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

  const exeOwners = () => {
    const known = new Map();
    catalog.forEach((game) => game.exe.forEach((exe) => known.set(exe.toLowerCase(), game)));
    store.settings.games.forEach((game) => (game.exe || []).forEach((exe) => known.set(String(exe).toLowerCase(), game)));
    return known;
  };

  /** Любые приложения с окном: игры, лаунчеры, что угодно запущенное. */
  const runningApps = async ({ force = false } = {}) => {
    // Окна читаются из PowerShell (~120 мс), поэтому держим короткий кэш:
    // переключение страниц не должно каждый раз опрашивать систему.
    if (!force && runningCache.at && Date.now() - runningCache.at < 2500) return runningCache.value;
    const known = exeOwners();
    const result = [];
    try {
      const answer = await bridge.call('windows', {}, 8000);
      (answer.apps || []).forEach((app) => {
        const exe = String(app.process || '');
        const game = known.get(exe.toLowerCase());
        result.push({
          name: game ? game.name : String(app.title || exe).split(' - ').pop().slice(0, 48),
          windowTitle: app.title,
          exe,
          path: app.path || null,
          pid: app.pid,
          id: game ? game.id : null,
          known: !!game,
          inList: !!(game && store.settings.games.some((item) => item.id === game.id))
        });
      });
    } catch (error) {
      log('runningApps: ' + error.message);
    }
    runningCache.at = Date.now();
    runningCache.value = result;
    return result;
  };

  const runningGames = async () => {
    const apps = await runningApps();
    const games = apps.filter((app) => app.known);
    return games.length ? games : apps.slice(0, 8);
  };

  const detectGames = async ({ force = false } = {}) => {
    if (!force && detectedCache.value && Date.now() - detectedCache.at < 60000) return detectedCache.value;
    const result = await detectInstalled(catalog, { log });
    detectedCache = { at: Date.now(), value: result };
    log('detect: найдено игр ' + result.found.length);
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
    applyColorSetting,
    pushState,
    patch,
    selectGame,
    saturationFor,
    syncColor,
    addGame,
    removeGame,
    pickExe,
    runningGames,
    runningApps,
    detectGames,
    previewStretch,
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
