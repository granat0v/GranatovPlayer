'use strict';
// Точка входа GranatovPlayer: единое прозрачное окно-оверлей,
// всегда поверх (включая полноэкранные игры), без лишних процессов.
const { app, ipcMain } = require('electron');
const fs = require('fs');
const path = require('path');
const { Settings } = require('./settings');
const { Passthrough } = require('./passthrough');
const { Hotkeys } = require('./hotkeys');
const { registerIpc } = require('./ipc');
const { createWindowCtl } = require('./window');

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

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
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

  app.on('second-instance', () => {
    const win = windowCtl && windowCtl.win;
    if (win && !win.isDestroyed()) {
      if (!win.isVisible()) win.showInactive();
      win.setAlwaysOnTop(true, 'screen-saver');
    }
  });

  app.whenReady().then(() => {
    settings = new Settings();

    windowCtl = createWindowCtl(settings, {
      isQuitting: () => quitting,
      pausePassthrough: () => passthrough && passthrough.pause(),
      resumePassthrough: () => passthrough && passthrough.resume(),
      onReadyToShow: () => {
        if (passthrough) passthrough._apply();
      }
    });
    const win = windowCtl.win;

    passthrough = new Passthrough(win, settings);

    const send = (channel, payload) => {
      if (!win.isDestroyed()) win.webContents.send(channel, payload);
    };

    // Глобальные действия → рендерер.
    hotkeys = new Hotkeys(settings, (action) => {
      if (action === 'toggle-visible') {
        if (win.isVisible()) win.hide();
        else {
          win.showInactive();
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

    registerIpc({
      settings,
      win,
      passthrough,
      hotkeys,
      windowCtl,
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
      passthrough._apply();
    });

    win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));

    // Небольшая пауза: без неё на части систем прозрачное окно
    // может появиться с белой подложкой.
    const shown = setTimeout(() => {
      if (!win.isVisible()) win.showInactive();
    }, 300);
    win.once('ready-to-show', () => clearTimeout(shown));
  });

  app.on('before-quit', () => {
    quitting = true;
  });

  app.on('will-quit', () => {
    if (hotkeys) hotkeys.unregisterAll();
    if (passthrough) passthrough.destroy();
    if (windowCtl) windowCtl.stopAll();
  });

  // Закрытие всех окон не должно завершать приложение — оверлей живёт в трее-смысле,
  // восстановление — по горячей клавише или из контекстного меню.
  app.on('window-all-closed', () => {
    /* намеренно пусто */
  });
}
