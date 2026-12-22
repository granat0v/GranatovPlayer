'use strict';
// Все обработчики IPC между рендерером и основным процессом.
const fs = require('fs');
const { ipcMain, dialog, app, BrowserWindow, desktopCapturer, session } = require('electron');

// Зеркало браузера: какое окно захватывать при следующем getDisplayMedia.
let requestedMirrorId = '';
const BROWSER_RE =
  /chrome|chromium|edge|firefox|opera|brave|vivaldi|yandex|youtube|рутуб|rutube|браузер|browser|видео|video/i;
const musicApi = require('./music-api');
const tags = require('./tags');
const { DEFAULTS } = require('./settings');

function registerIpc(ctx) {
  const { settings, win, passthrough, hotkeys, windowCtl } = ctx;

  const send = (channel, payload) => {
    if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
  };

  // ——— настройки ———
  ipcMain.handle('settings:get', () => settings.getAll());

  // Список окон для зеркала браузера (захват окна в рендере).
  ipcMain.handle('desktop:windows', async () => {
    try {
      const sources = await desktopCapturer.getSources({ types: ['window'] });
      return sources.map((s) => ({ id: s.id, name: s.name }));
    } catch (_) {
      return [];
    }
  });

  // Зеркало: рендерер вызывает getDisplayMedia, а этот обработчик подставляет
  // выбранное окно браузера. Камера не используется вообще — только окна.
  ipcMain.handle('desktop:use', (_e, id) => {
    requestedMirrorId = String(id || '');
    return true;
  });
  session.defaultSession.setDisplayMediaRequestHandler((request, callback) => {
    desktopCapturer
      .getSources({ types: ['window'] })
      .then((sources) => {
        const chosen =
          (requestedMirrorId && sources.find((s) => s.id === requestedMirrorId)) ||
          sources.find((s) => BROWSER_RE.test(s.name)) ||
          null;
        if (chosen) callback({ video: chosen });
        else callback({});
      })
      .catch(() => callback({}));
  });

  ipcMain.handle('settings:set', (_e, key, value) => {
    if (!(key in DEFAULTS)) return { ok: false, error: 'unknown key' };

    // Валидация горячих клавиш до сохранения.
    if ((key === 'hotkeyToggle' || key === 'hotkeyPassthrough') && !hotkeys.test(value)) {
      return { ok: false, error: 'Комбинация занята или недопустима' };
    }

    settings.set(key, value);
    applySideEffect(key, value);
    send('settings:changed', { key, value });
    return { ok: true };
  });

  function applySideEffect(key, value) {
    if (key === 'alwaysOnTop' && win && !win.isDestroyed()) {
      win.setAlwaysOnTop(value, 'screen-saver');
    } else if (key === 'gameMode' && win && !win.isDestroyed()) {
      win.setFocusable(!value);
      if (win.isVisible()) win.showInactive();
    } else if (
      key === 'clickMode' ||
      key === 'hotkeyToggle' ||
      key === 'hotkeyPassthrough' ||
      key === 'mediaHotkeys'
    ) {
      if (key !== 'clickMode') hotkeys.registerAll();
      passthrough._apply();
    } else if (key === 'margin') {
      windowCtl.applyMargin();
    }
  }

  // ——— диалоги открытия файлов ———
  ipcMain.handle('dialog:open', async (_e, kind) => {
    const filters = {
      video: [
        { name: 'Видео', extensions: ['mp4', 'mkv', 'webm', 'mov', 'avi', 'm4v', 'ts', 'flv'] },
        { name: 'Все файлы', extensions: ['*'] }
      ],
      audio: [
        { name: 'Аудио', extensions: ['mp3', 'flac', 'ogg', 'opus', 'm4a', 'wav', 'aac', 'wma'] },
        { name: 'Все файлы', extensions: ['*'] }
      ],
      media: [
        {
          name: 'Видео и аудио',
          extensions: ['mp4', 'mkv', 'webm', 'mov', 'avi', 'm4v', 'mp3', 'flac', 'ogg', 'opus', 'm4a', 'wav', 'aac']
        },
        { name: 'Все файлы', extensions: ['*'] }
      ],
      subtitles: [{ name: 'Субтитры', extensions: ['vtt', 'srt', 'ass', 'ssa'] }]
    }[kind] || null;

    const result = await dialog.showOpenDialog(win, {
      properties: kind === 'subtitles' ? ['openFile'] : ['openFile', 'multiSelections'],
      filters
    });
    return result.canceled ? [] : result.filePaths;
  });

  // ——— окно: скрытие, выход, полноэкранный режим ———
  ipcMain.on('window:hide', () => {
    if (win && !win.isDestroyed()) win.hide();
  });
  ipcMain.on('window:quit', () => {
    ctx.quitting = true;
    app.quit();
  });
  ipcMain.on('window:fullscreen-toggle', () => {
    if (win && !win.isDestroyed()) win.setFullScreen(!win.isFullScreen());
  });

  // ——— перетаскивание и изменение размера (границы считает основной процесс) ———
  ipcMain.on('chrome:drag-start', (_e, sx, sy) => windowCtl.dragStart(sx, sy));
  ipcMain.on('chrome:drag-end', () => windowCtl.dragEnd());
  ipcMain.on('chrome:resize-start', (_e, handle, sx, sy) => windowCtl.resizeStart(handle, sx, sy));
  ipcMain.on('chrome:resize-end', () => windowCtl.resizeEnd());

  // ——— регионы интерактивности для пропуска кликов ———
  ipcMain.on('regions:set', (_e, regions) => passthrough.setRegions(regions));

  ipcMain.handle('passthrough:get', () => ({
    interactive: passthrough._ignore === false,
    override: passthrough.override,
    mode: settings.get('clickMode')
  }));
  ipcMain.handle('passthrough:toggle-override', () => {
    const override = passthrough.toggleOverride();
    send('passthrough:state', { interactive: override || passthrough._ignore === false, override });
    return { override };
  });

  // ——— музыка: поиск и теги ———
  ipcMain.handle('music:search', (_e, term, opts) =>
    musicApi.search(String(term || ''), {
      limit: (opts && opts.limit) || 12,
      source: (opts && opts.source) || settings.get('apiSource'),
      enabled: opts && 'enabled' in opts ? opts.enabled : settings.get('apiEnabled')
    })
  );
  ipcMain.handle('music:clear-cache', () => {
    musicApi.clearCache();
    return true;
  });
  ipcMain.handle('music:tags', async (_e, filePath, opts) => {
    const result = await tags.readTags(filePath);
    const enrich = opts && 'enrich' in opts ? opts.enrich : settings.get('enrichLocal');
    if ((!result.art || !result.title) && enrich && !result.error) {
      try {
        const art = await musicApi.enrichArt(result.title || '', result.artist || '');
        if (art && !result.art) result.art = art;
      } catch (_) {
        /* обогащение необязательно */
      }
    }
    return result;
  });

  // ——— диагностика из рендерера ———
  ipcMain.on('renderer:log', (_e, message) => {
    if (ctx.onRendererLog) ctx.onRendererLog(String(message).slice(0, 2000));
  });
  ipcMain.on('renderer:ready', () => {
    if (ctx.onRendererReady) ctx.onRendererReady();
  });

  // ——— прочее ———
  ipcMain.handle('hotkeys:test', (_e, accelerator) => hotkeys.test(accelerator));

  ipcMain.handle('file:read-text', (_e, filePath) => {
    if (typeof filePath !== 'string' || filePath.includes('\0')) throw new Error('bad path');
    return fs.readFileSync(filePath, 'utf8');
  });

  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    versions: process.versions,
    isPackaged: app.isPackaged,
    platform: process.platform,
    locale: app.getLocale()
  }));
  ipcMain.handle('app:relaunch', () => {
    app.relaunch();
    ctx.quitRequested = true;
    app.quit();
    return true;
  });

  passthrough.onState = (interactive) => {
    send('passthrough:state', { interactive, override: passthrough.override });
  };
}

module.exports = { registerIpc };
