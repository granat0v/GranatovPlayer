'use strict';
/* grtvSprain — точка входа основного процесса. */

const { app, BrowserWindow } = require('electron');
const { createLog } = require('./log');
const { Store } = require('./store');
const { DisplayBridge } = require('./bridge');
const { Engine } = require('./engine');
const { HotkeyManager } = require('./hotkeys');
const { Watcher } = require('./watcher');
const { Overlay } = require('./overlay');
const { createTray } = require('./tray');
const { createActions } = require('./actions');
const { createMainWindow } = require('./window');
const { registerIpc } = require('./ipc');

app.setAppUserModelId('ru.granatov.grtvsprain');

const startHidden = process.argv.includes('--hidden');

let win = null;
let trayApi = null;
let overlay = null;
let store = null;
let bridge = null;
let engine = null;
let hotkeys = null;
let watcher = null;
let actions = null;
let log = () => {};
let quitting = false;

const emit = (channel, payload) => {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed() && window.webContents && !window.webContents.isDestroyed()) {
      window.webContents.send(channel, payload);
    }
  }
};

const showMain = () => {
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
};

const createWindow = () => {
  win = createMainWindow({
    log,
    onClose: (event) => {
      if (quitting || app.isQuitting) return;
      if (store && store.settings.trayOnClose) {
        event.preventDefault();
        win.hide();
        return;
      }
      app.isQuitting = true;
      app.quit();
    }
  });
  if (startHidden) {
    win.once('ready-to-show', () => win.hide());
  }
  win.on('closed', () => {
    win = null;
  });
  // Спрятанное окно = незачем часто опрашивать фокус (см. Watcher#idle).
  win.on('hide', () => {
    if (watcher) watcher.setPaused(true);
  });
  win.on('show', () => {
    if (watcher) watcher.setPaused(false);
  });
};

const cleanup = () => {
  try {
    if (watcher) watcher.stop();
    if (hotkeys) hotkeys.dispose();
    if (overlay) overlay.destroy();
    if (bridge) bridge.stop();
  } catch (error) {
    log('cleanup: ' + error.message);
  }
};

const bootstrap = async () => {
  const dir = app.getPath('userData');
  log = createLog(dir);
  log('--- запуск grtvSprain ' + app.getVersion() + ' ---');

  store = new Store(dir);
  bridge = new DisplayBridge(log);
  bridge.start();

  engine = new Engine({ bridge, store, log, emit });
  hotkeys = new HotkeyManager({ store, log, emit });
  overlay = new Overlay({ log });

  actions = createActions({
    store,
    engine,
    bridge,
    hotkeys,
    log,
    emit,
    overlay,
    showMain,
    getWindow: () => win,
    onState: () => trayApi && trayApi.refresh()
  });
  watcher = new Watcher({ bridge, store, engine, log, emit, actions });
  actions.attachWatcher(watcher);

  hotkeys.setHandler((payload) => {
    watcher.handleHotkey(payload).catch((error) => {
      log('бинды: ' + error.message);
      emit('engine:error', { error: 'Бинд не сработал: ' + error.message });
    });
  });

  registerIpc({ actions, engine, store, log, getWindow: () => win });

  createWindow();
  trayApi = createTray({ app, actions, overlay, log });

  await engine.init();
  actions.registerHotkeys();
  // Сохранённый цветокор в режиме «везде» должен работать сразу после запуска.
  try {
    await actions.applyColorSetting();
  } catch (error) {
    log('цветокор: ' + error.message);
  }
  // Окно могло стартовать спрятанным в трей — тогда опрос фокуса сразу ленивый.
  if (win && !win.isVisible()) watcher.setPaused(true);
  watcher.start();
  actions.pushState();
  log('движок готов: дисплеев ' + engine.monitors.length + ', растяг ' + (engine.stretched ? 'включён' : 'выключен'));
};

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => showMain());

  app.whenReady().then(() => {
    bootstrap().catch((error) => {
      log('bootstrap: ' + error.stack);
      app.exit(1);
    });
  });

  app.on('activate', () => {
    if (!win) createWindow();
    showMain();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin' && !store?.settings.trayOnClose) app.quit();
  });

  app.on('before-quit', async (event) => {
    if (quitting) return;
    const needsRestore = !!(store && engine && store.settings.restoreOnExit && engine.stretched);
    if (!needsRestore) {
      cleanup();
      return;
    }
    event.preventDefault();
    quitting = true;
    app.isQuitting = true;
    log('выход: возвращаю режим дисплея');
    try {
      await engine.release({ silent: true });
    } catch (error) {
      log('выход: не удалось вернуть режим: ' + error.message);
    }
    cleanup();
    app.quit();
  });
}
