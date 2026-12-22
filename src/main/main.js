'use strict';
// Точка входа GranatovPlayer: единое прозрачное окно-оверлей,
// всегда поверх (включая полноэкранные игры), без лишних процессов.
const { app, ipcMain, dialog } = require('electron');
const fs = require('fs');
const path = require('path');
const { log, logError, file: LOG_FILE } = require('./log');
const { Settings } = require('./settings');
const { Passthrough } = require('./passthrough');
const { Hotkeys } = require('./hotkeys');
const { registerIpc } = require('./ipc');
const { createWindowCtl } = require('./window');

// ——— Мост SMTC: фоновое воспроизведение браузера (YouTube, RuTube…) ———
let mediaBridge = null;
let lastThumbKey = null;
let lastBridgeError = null;

function startMediaBridge(send) {
  if (process.platform !== 'win32') return; // SMTC существует только в Windows
  try {
    const { spawn } = require('child_process');
    const ps1 = path.join(__dirname, 'media-bridge.ps1');
    if (!fs.existsSync(ps1)) {
      log('media-bridge: файл не найден — ' + ps1);
      return;
    }
    mediaBridge = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', ps1],
      { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true }
    );
    mediaBridge.stdout.setEncoding('utf8');
    let buffer = '';
    mediaBridge.stdout.on('data', (chunk) => {
      buffer += chunk;
      let idx;
      while ((idx = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, idx).trim();
        buffer = buffer.slice(idx + 1);
        if (line) onBridgeLine(line, send);
      }
    });
    mediaBridge.on('error', (err) => logError('media-bridge', err));
    mediaBridge.on('exit', (code) => log('media-bridge завершён, code=' + code));
    log('мост SMTC запущен');
  } catch (err) {
    logError('media-bridge', err);
  }
}

function onBridgeLine(line, send) {
  let data;
  try {
    data = JSON.parse(line);
  } catch (_) {
    return;
  }
  if (data.error) {
    // Ошибки моста логируем один раз на тип, а не каждые 700 мс.
    if (data.error !== lastBridgeError) {
      lastBridgeError = data.error;
      log('media-bridge: ' + data.error);
    }
    return;
  }
  if (data.thumbKey !== undefined) {
    if (data.thumbKey !== lastThumbKey) {
      lastThumbKey = data.thumbKey;
      data.thumbUrl = data.thumb ? thumbToDataUrl(data.thumb) : null;
    }
    delete data.thumb;
    delete data.thumbKey;
  }
  send('media:smtc', data);
}

function thumbToDataUrl(file) {
  try {
    const buf = fs.readFileSync(file);
    if (!buf.length) return null;
    const mime = buf[0] === 0x89 ? 'image/png' : 'image/jpeg';
    return 'data:' + mime + ';base64,' + buf.toString('base64');
  } catch (_) {
    return null;
  }
}

// ——— Диагностика: любое падение попадает в лог, а не в никуда. ———
log('=== запуск, electron=' + process.versions.electron + ' node=' + process.versions.node + ' ===');

let fatalShown = false;
function fatal(where, err) {
  logError(where, err);
  if (fatalShown) return;
  fatalShown = true;
  const detail = err && err.stack ? err.stack : String(err);
  app
    .whenReady()
    .then(() =>
      dialog.showErrorBox(
        'GranatovPlayer не смог запуститься',
        detail + '\n\nПолный лог: ' + LOG_FILE
      )
    )
    .catch(() => {});
}

process.on('uncaughtException', (err) => fatal('uncaughtException', err));
process.on('unhandledRejection', (err) => fatal('unhandledRejection', err));

// Аппаратное ускорение читаем до ready: переключатель требует перезапуска.
function readHwAccelFlag() {
  try {
    const file = path.join(app.getPath('userData'), 'settings.json');
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    return raw.hwAccel !== false;
  } catch (_) {
    return true;
  }
}

if (!readHwAccelFlag()) {
  app.commandLine.appendSwitch('disable-gpu');
  app.commandLine.appendSwitch('disable-software-rasterizer');
}
// Прозрачное окно на некоторых системах требует этого флага до ready.
app.commandLine.appendSwitch('enable-transparent-visuals');
// Воспроизведение из оверлея (и зеркало браузера) без лишних жестов.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  log('второй экземпляр — выход (первый уже запущен)');
  app.quit();
} else {
  // Идентичность приложения в Windows: ярлыки, пиннинг на панели, медиа-кнопки.
  if (process.platform === 'win32') {
    app.setAppUserModelId('ru.granatov.player');
  }

  let settings = null;
  let windowCtl = null;
  let passthrough = null;
  let hotkeys = null;
  let quitting = false;
  let rendererReady = false;
  let reloadTried = false;

  app.on('second-instance', () => {
    log('второй запуск — показываем существующее окно');
    const win = windowCtl && windowCtl.win;
    if (win && !win.isDestroyed()) {
      if (!win.isVisible()) win.showInactive();
      win.setAlwaysOnTop(true, 'screen-saver');
      win.moveTop();
    }
  });

  app.whenReady().then(() => {
    try {
      log('whenReady');
      settings = new Settings();

      windowCtl = createWindowCtl(settings, {
        isQuitting: () => quitting,
        pausePassthrough: () => passthrough && passthrough.pause(),
        resumePassthrough: () => passthrough && passthrough.resume(),
        onReadyToShow: () => {
          log('ready-to-show');
          if (passthrough) passthrough._apply();
        }
      });
      const win = windowCtl.win;
      log('окно создано');

      // PiP: пока идёт воспроизведение, окно должно оставаться поверх всего
      // (безрамочные F11-игры и другие topmost-окна периодически перехватывают
      // z-order) — раз в2 секунды возвращаем окно на верхний уровень.
      // moveTop не перетаскивает фокус, поэтому игра не выдергивается.
      const keepTopmost = () => {
        try {
          if (settings.get('alwaysOnTop')) {
            win.setAlwaysOnTop(true, 'screen-saver');
            win.moveTop();
          }
        } catch (_) {
          /* ignore */
        }
      };
      setInterval(keepTopmost, 2000);

      win.webContents.on('render-process-gone', (_e, details) => {
        log('render-process-gone: ' + JSON.stringify(details));
        if (!reloadTried && details && details.reason !== 'clean-exit') {
          reloadTried = true;
          win.webContents.reload();
        }
      });

      passthrough = new Passthrough(win, settings);

      const send = (channel, payload) => {
        if (!win.isDestroyed()) win.webContents.send(channel, payload);
      };

      // Фоновое воспроизведение браузера: мост к системным SMTC-сессиям.
      startMediaBridge(send);

      // Автообновление: при запуске проверяем релиз на GitHub, качаем молча
      // и устанавливаем при выходе (autoInstallOnAppQuit). В разработке — off.
      if (app.isPackaged) {
        try {
          const { autoUpdater } = require('electron-updater');
          autoUpdater.autoDownload = true;
          autoUpdater.autoInstallOnAppQuit = true;
          autoUpdater.on('update-available', (info) => log('доступно обновление ' + info.version));
          autoUpdater.on('update-downloaded', (info) => {
            log('обновление ' + info.version + ' скачано — установится при выходе');
            send('update:event', { type: 'downloaded', version: info.version });
          });
          autoUpdater.on('error', (err) => logError('updater', err));
          autoUpdater.checkForUpdates().catch((err) => logError('checkForUpdates', err));
        } catch (err) {
          logError('updater', err);
        }
      }

      // Глобальные действия → рендерер.
      hotkeys = new Hotkeys(settings, (action) => {
        if (action === 'toggle-visible') {
          if (win.isVisible()) win.hide();
          else {
            win.showInactive();
            keepTopmost();
            passthrough._apply();
          }
        } else if (action === 'toggle-passthrough') {
          const override = passthrough.toggleOverride();
          send('passthrough:state', {
            interactive: override || passthrough._ignore === false,
            override
          });
        } else {
          send('hotkey', { action });
        }
      });
      hotkeys.registerAll();
      log('горячие клавиши зарегистрированы');

      let readyTimer = null;
      registerIpc({
        settings,
        win,
        passthrough,
        hotkeys,
        windowCtl,
        onRendererLog: (message) => log('рендерер: ' + message),
        onRendererReady: () => {
          if (rendererReady) return;
          rendererReady = true;
          clearTimeout(readyTimer);
          log('рендерер готов');
        },
        get quitting() {
          return quitting;
        },
        set quitting(v) {
          quitting = v;
        }
      });

      // Смена режима карточки (видео / музыка / пусто) из рендерера.
      ipcMain.on('overlay:mode', (_e, mode) => windowCtl.setMode(mode));
      ipcMain.on('overlay:save-mode-size', (_e, mode) => windowCtl.saveModeSize(mode));
      ipcMain.on('overlay:show', () => {
        if (!win.isVisible()) win.showInactive();
        keepTopmost();
        passthrough._apply();
      });

      // Управление фоновым воспроизведением (кнопки карточки) → медиа-клавиши.
      ipcMain.on('media:cmd', (_e, command) => {
        if (!mediaBridge || !mediaBridge.stdin || mediaBridge.stdin.destroyed) return;
        if (['playpause', 'next', 'prev', 'stop'].includes(command)) {
          mediaBridge.stdin.write(command + '\n');
        }
      });

      const indexHtml = path.join(__dirname, '..', 'renderer', 'index.html');
      log('загрузка ' + indexHtml);
      win
        .loadFile(indexHtml)
        .then(() => log('loadFile завершён'))
        .catch((err) => fatal('loadFile', err));

      // Если интерфейс не поднялся за6 секунд — сообщаем об этом явно.
      readyTimer = setTimeout(() => {
        if (!rendererReady) {
          log('рендерер не прислал ready');
          dialog
            .showErrorBox(
              'GranatovPlayer: интерфейс не запустился',
              'Окно есть, но скрипты не отработали.\nПолный лог: ' + LOG_FILE
            )
            .catch(() => {});
        }
      }, 6000);

      // Небольшая пауза: без неё на части систем прозрачное окно
      // может появиться с белой подложкой.
      const shown = setTimeout(() => {
        if (!win.isVisible()) {
          win.showInactive();
          log('окно показано (fallback300мс)');
        }
      }, 300);
      win.once('ready-to-show', () => clearTimeout(shown));
    } catch (err) {
      fatal('whenReady', err);
    }
  });

  app.on('before-quit', () => {
    quitting = true;
    log('before-quit');
  });

  app.on('will-quit', () => {
    if (hotkeys) hotkeys.unregisterAll();
    if (passthrough) passthrough.destroy();
    if (windowCtl) windowCtl.stopAll();
    if (mediaBridge) {
      try {
        mediaBridge.kill();
      } catch (_) {
        /* ignore */
      }
      mediaBridge = null;
    }
  });

  // Закрытие всех окон не должно завершать приложение — оверлей остаётся,
  // восстановление — по горячей клавише или из контекстного меню.
  app.on('window-all-closed', () => {
    log('window-all-closed (окно скрыто, приложение живёт)');
  });
}
