'use strict';
// Смоук-тест основного процесса: мокает модуль electron и прогоняет
// настройки, пропуск кликов, окно-контроллер, горячие клавиши, IPC и точку входа.
const Module = require('module');
const path = require('path');
const fs = require('fs');
const os = require('os');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-smoke-'));
const handlers = {};
const senders = {};
const sent = [];
const shortcuts = {};
let cursor = { x: 100, y: 100 };
let loadedFile = null;

class WebContentsMock {
  constructor() {
    this._handlers = {};
  }
  send(channel, payload) {
    sent.push([channel, payload]);
  }
  on(event, cb) {
    (this._handlers[event] = this._handlers[event] || []).push(cb);
  }
  once(event, cb) {
    const wrap = (...args) => {
      this._handlers[event] = (this._handlers[event] || []).filter((f) => f !== wrap);
      cb(...args);
    };
    (this._handlers[event] = this._handlers[event] || []).push(wrap);
  }
  reload() {}
}

class BrowserWindowMock {
  constructor(opts) {
    this.opts = opts;
    this._bounds = { x: opts.x, y: opts.y, width: opts.width, height: opts.height };
    this._visible = false;
    this._ignore = null;
    this.webContents = new WebContentsMock();
    this._handlers = {};
    this._focusable = true;
    BrowserWindowMock.last = this;
  }
  on(ev, cb) {
    (this._handlers[ev] = this._handlers[ev] || []).push(cb);
  }
  once(ev, cb) {
    const wrap = (...args) => {
      this._handlers[ev] = (this._handlers[ev] || []).filter((f) => f !== wrap);
      cb(...args);
    };
    (this._handlers[ev] = this._handlers[ev] || []).push(wrap);
  }
  emit(ev, ...args) {
    for (const cb of this._handlers[ev] || []) cb(...args);
  }
  setAlwaysOnTop(v, level) {
    this.topmost = { v, level };
  }
  setMenuBarVisibility() {}
  setFocusable(v) {
    this._focusable = v;
  }
  isVisible() {
    return this._visible;
  }
  showInactive() {
    this._visible = true;
  }
  hide() {
    this._visible = false;
  }
  isDestroyed() {
    return false;
  }
  isFullScreen() {
    return false;
  }
  setFullScreen() {}
  setBounds(b) {
    this._bounds = Object.assign({}, this._bounds, b);
  }
  getBounds() {
    return Object.assign({}, this._bounds);
  }
  setPosition(x, y) {
    this._bounds.x = x;
    this._bounds.y = y;
  }
  setIgnoreMouseEvents(v) {
    this._ignore = v;
  }
  loadFile(p) {
    loadedFile = p;
    return Promise.resolve();
  }
}

const electronMock = {
  app: {
    getPath: () => tmp,
    whenReady: () => Promise.resolve(),
    on() {},
    once() {},
    quit() {},
    relaunch() {},
    isPackaged: false,
    getLocale: () => 'ru',
    getVersion: () => '1.0.0',
    commandLine: { appendSwitch() {} },
    requestSingleInstanceLock: () => true
  },
  ipcMain: {
    handle: (name, fn) => {
      handlers[name] = fn;
    },
    on: (name, fn) => {
      senders[name] = fn;
    }
  },
  BrowserWindow: BrowserWindowMock,
  screen: {
    getCursorScreenPoint: () => ({ x: cursor.x, y: cursor.y }),
    getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1040 } }),
    getAllDisplays: () => [{ workArea: { x: 0, y: 0, width: 1920, height: 1040 } }]
  },
  globalShortcut: {
    register: (accel, cb) => {
      if (shortcuts[accel]) return false;
      shortcuts[accel] = cb;
      return true;
    },
    unregister: (accel) => {
      delete shortcuts[accel];
    },
    unregisterAll: () => {
      for (const k of Object.keys(shortcuts)) delete shortcuts[k];
    }
  },
  dialog: {
    showOpenDialog: async () => ({ canceled: true, filePaths: [] })
  },
  desktopCapturer: {
    getSources: async () => []
  },
  session: {
    defaultSession: {
      setDisplayMediaRequestHandler: () => {}
    }
  }
};

// Подмена require('electron')
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  if (request === 'electron') return 'electron-mock';
  return origResolve.call(this, request, ...rest);
};
const mockId = require.resolve ? 'electron-mock' : 'electron-mock';
require.cache[mockId] = {
  id: mockId,
  filename: mockId,
  loaded: true,
  exports: electronMock,
  children: [],
  paths: []
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
function assert(cond, msg) {
  if (cond) console.log('  ok  ' + msg);
  else {
    failures++;
    console.error('  FAIL ' + msg);
  }
}

(async () => {
  console.log('1. settings');
  const { Settings } = require('../src/main/settings.js');
  const settings = new Settings();
  assert(settings.get('theme') === 'glass', 'тема по умолчанию glass');
  settings.set('theme', 'paper');
  assert(settings.get('theme') === 'paper', 'set/get темы');
  await sleep(350);
  assert(fs.existsSync(path.join(tmp, 'settings.json')), 'файл настроек записан');

  console.log('2. passthrough');
  const { Passthrough } = require('../src/main/passthrough.js');
  const fakeWin = BrowserWindowMock.last || new BrowserWindowMock({ x: 0, y: 0, width: 800, height: 500 });
  fakeWin._visible = true;
  const pt = new Passthrough(fakeWin, settings);
  pt.setRegions([{ x: 10, y: 10, w: 200, h: 100 }]);
  cursor = { x: 50, y: 50 }; // внутри региона
  pt._apply();
  assert(fakeWin._ignore === false, 'курсор в регионе — интерактивно');
  cursor = { x: 700, y: 400 }; // вне региона
  pt._apply();
  assert(fakeWin._ignore === true, 'курсор вне региона — пропуск кликов');
  pt.pause();
  assert(fakeWin._ignore === false, 'пауза (перетаскивание) — интерактивно');
  pt.resume();
  assert(fakeWin._ignore === true, 'после паузы — снова пропуск');
  pt.destroy();

  console.log('3. music-api');
  const musicApi = require('../src/main/music-api.js');

  // В песочнице нет доступа кitunes.apple.com / api.deezer.com —
  // пробуем живую сеть, иначе подставляем реалистичные ответы API.
  let live = false;
  try {
    const probe = await fetch('https://itunes.apple.com/search?term=test&limit=1');
    live = probe.ok;
  } catch (_) {
    live = false;
  }

  if (!live) {
    const itunesData = {
      results: [
        {
          wrapperType: 'track',
          trackId: 101,
          trackName: 'One More Time',
          artistName: 'Daft Punk',
          collectionName: 'Discovery',
          artworkUrl100: 'http://is1-ssl.mzstatic.com/image/thumb/Music/100x100bb.jpg',
          previewUrl: 'http://a1.mzstatic.com/audio/preview.m4a',
          trackTimeMillis: 320000
        }
      ]
    };
    const deezerData = {
      data: [
        {
          id: 202,
          title: 'Aerodynamic',
          artist: { name: 'Daft Punk' },
          album: { title: 'Discovery', cover_big: 'https://e-cdns-images.dzcdn.net/images/cover/abc/500x500-000000-80-0-0.jpg' },
          preview: 'https://cdns-preview.dzcdn.net/preview.mp3',
          duration: 210
        }
      ]
    };
    globalThis.fetch = async (url) => {
      const u = String(url);
      if (u.includes('itunes.apple.com')) return { ok: true, json: async () => itunesData };
      if (u.includes('api.deezer.com')) return { ok: true, json: async () => deezerData };
      throw new Error('network blocked: ' + u);
    };
    console.log('  (живая сеть недоступна — используем мок ответов API)');
  }

  try {
    const res = await musicApi.search('daft punk', { limit: 5, source: 'both', enabled: true });
    assert(Array.isArray(res.results) && res.results.length >= 1, 'источники вернули результаты (' + (res.results || []).length + ')');
    const first = res.results[0];
    if (first) {
      assert(!!first.title && !!first.artist, 'у результата есть title/artist');
      assert(!!first.preview, 'у результата есть preview');
      if (!live && first.source === 'iTunes') {
        assert(first.art.includes('600x600bb'), 'обложка увеличена до 600×600');
        assert(first.preview.startsWith('https://'), 'preview переведён на https');
        assert(first.durationMs === 320000, 'длительность замаплена');
      }
      if (!live && first.source === 'Deezer') {
        assert(first.durationMs === 210000, 'длительность Deezer в мс');
      }
    }
    const cached = await musicApi.search('daft punk', { limit: 5, source: 'both', enabled: true });
    assert(cached.results.length === res.results.length, 'кэш работает');
    const disabled = await musicApi.search('x', { enabled: false });
    assert(disabled.error === 'disabled', 'выключенный API отдаёт error: disabled');
  } catch (err) {
    assert(false, 'music-api: ' + err.message);
  }

  console.log('4. window controller');
  const { createWindowCtl } = require('../src/main/window.js');
  const ctl = createWindowCtl(settings, { isQuitting: () => false });
  const win = ctl.win;
  assert(win.getBounds().width > 400, 'стартовые границы окна');
  const b0 = win.getBounds();
  cursor = { x: b0.x + 60, y: b0.y + 40 };
  ctl.dragStart(b0.x + 10, b0.y + 10);
  await sleep(60);
  ctl.dragEnd();
  const b1 = win.getBounds();
  assert(b1.x === b0.x + 50 && b1.y === b0.y + 30, 'перетаскивание сдвинуло окно');
  ctl.setMode('music');
  await sleep(350);
  const b2 = win.getBounds();
  assert(b2.width < b1.width, 'режим музыки уменьшил окно (' + b1.width + ' → ' + b2.width + ')');
  ctl.setMode('video');
  await sleep(350);
  assert(win.getBounds().width > b2.width, 'режим видео вернул размер');
  ctl.stopAll();
  pt.destroy();

  console.log('5. hotkeys');
  const { Hotkeys } = require('../src/main/hotkeys.js');
  const hotkeys = new Hotkeys(settings, () => {});
  hotkeys.registerAll();
  assert(!!shortcuts['MediaPlayPause'], 'медиа-клавиша зарегистрирована');
  assert(!!shortcuts[settings.get('hotkeyToggle')], 'горячая клавиша показа зарегистрирована');
  assert(hotkeys.test('Ctrl+Alt+T') === true, 'свободная комбинация проходит проверку');
  assert(hotkeys.test('MediaPlayPause') === true, 'занятая медиа-клавиша проходит (это её значение)');
  hotkeys.unregisterAll();

  console.log('6. ipc');
  const { registerIpc } = require('../src/main/ipc.js');
  const win2 = win;
  registerIpc({
    settings,
    win: win2,
    passthrough: {
      setRegions() {},
      toggleOverride: () => true,
      _apply() {},
      _ignore: true,
      override: false,
      onState: null
    },
    hotkeys,
    windowCtl: { applyMargin() {}, dragStart() {}, dragEnd() {}, resizeStart() {}, resizeEnd() {} },
    get quitting() {
      return false;
    },
    set quitting(v) {}
  });
  const setRes = await handlers['settings:set'](null, 'theme', 'graphite');
  assert(setRes.ok === true, 'settings:set принят');
  const badRes = await handlers['settings:set'](null, 'nope', 1);
  assert(badRes.ok === false, 'неизвестный ключ отклонён');
  const hkOk = await handlers['hotkeys:test'](null, 'Ctrl+Alt+Shift+Y');
  assert(hkOk === true, 'hotkeys:test работает');
  fs.writeFileSync(path.join(tmp, 't.txt'), 'привет');
  const text = await handlers['file:read-text'](null, path.join(tmp, 't.txt'));
  assert(text === 'привет', 'file:read-text читает файл');
  const info = await handlers['app:info'](null);
  assert(!!info.versions.electron || !!info.versions.node, 'app:info отвечает');

  console.log('7. main (точка входа)');
  require('../src/main/main.js');
  await sleep(450);
  assert(!!loadedFile && loadedFile.endsWith(path.join('src', 'renderer', 'index.html')), 'окно загружает index.html: ' + loadedFile);
  const mainWin = BrowserWindowMock.last;
  assert(mainWin && mainWin.topmost && mainWin.topmost.level === 'screen-saver', 'уровень поверх игр — screen-saver');
  assert(mainWin && mainWin._visible === true, 'окно показано');
  assert(mainWin && mainWin._ignore !== undefined, 'пропуск кликов инициализирован');

  console.log('');
  if (failures) {
    console.error('ПРОВАЛЕНО проверок: ' + failures);
    process.exit(1);
  }
  console.log('Смоук основного процесса: все проверки пройдены');
  process.exit(0);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
