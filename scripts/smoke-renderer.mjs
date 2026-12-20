// Смоук-тест рендерера: поднимает index.html в jsdom, ставит мок window.gp
// и загружает точку входа — проверяет, что вся связка модулей собирается.
import { JSDOM } from 'jsdom';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'src/renderer/index.html'), 'utf8');

const dom = new JSDOM(html, {
  url: pathToFileURL(path.join(root, 'src/renderer/index.html')).href,
  pretendToBeVisual: true,
  runScripts: 'outside-only'
});

const win = dom.window;
const doc = win.document;

// Глобали для ES-модулей рендерера.
globalThis.window = win;
globalThis.document = doc;
globalThis.HTMLElement = win.HTMLElement;
globalThis.Element = win.Element;
globalThis.Node = win.Node;
globalThis.Event = win.Event;
globalThis.CustomEvent = win.CustomEvent;
globalThis.Blob = win.Blob;
globalThis.URL = win.URL;
globalThis.MutationObserver = win.MutationObserver;
globalThis.getComputedStyle = win.getComputedStyle.bind(win);
globalThis.requestAnimationFrame = win.requestAnimationFrame.bind(win);
globalThis.cancelAnimationFrame = win.cancelAnimationFrame.bind(win);
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

// jsdom не реализует pointer capture.
win.Element.prototype.setPointerCapture = function () {};
win.Element.prototype.releasePointerCapture = function () {};

const DEFAULTS = {
  theme: 'glass',
  radius: 16,
  opacity: 0.94,
  blur: 24,
  motion: 'full',
  margin: 24,
  alwaysOnTop: true,
  clickMode: 'auto',
  gameMode: false,
  autoHideControls: true,
  seekStep: 5,
  subSize: 1,
  subOn: true,
  resume: true,
  volume: 0.8,
  apiEnabled: true,
  apiSource: 'both',
  enrichLocal: true,
  hwAccel: true,
  mediaHotkeys: true,
  hotkeyToggle: 'CommandOrControl+Shift+Space',
  hotkeyPassthrough: 'CommandOrControl+Shift+C',
  bounds: null,
  sizeByMode: null,
  positions: {}
};

const store = { ...DEFAULTS };
const captured = { regions: null, modes: [], settingsEvents: [] };
const listeners = { settings: [], passthrough: [], fullscreen: [], resized: [], hotkey: [] };

const gp = {
  settings: {
    get: async () => ({ ...store }),
    set: async (key, value) => {
      if (!(key in DEFAULTS)) return { ok: false, error: 'unknown' };
      store[key] = value;
      for (const cb of listeners.settings) cb({ key, value });
      return { ok: true };
    },
    onChanged: (cb) => {
      listeners.settings.push(cb);
      return () => {};
    }
  },
  dialog: { open: async () => [] },
  file: { readText: async () => 'WEBVTT\n' },
  window: {
    hide() {},
    quit() {},
    fullscreenToggle() {},
    onFullscreen: (cb) => listeners.fullscreen.push(cb),
    onResized: (cb) => listeners.resized.push(cb),
    show() {}
  },
  chrome: { dragStart() {}, dragEnd() {}, resizeStart() {}, resizeEnd() {} },
  regions: { set: (r) => (captured.regions = r) },
  passthrough: {
    get: async () => ({ interactive: true, override: false, mode: 'auto' }),
    toggleOverride: async () => ({ override: true }),
    onState: (cb) => listeners.passthrough.push(cb)
  },
  music: {
    search: async () => ({ results: [] }),
    tags: async () => ({ title: 'Тест', artist: 'Исполнитель', art: null }),
    clearCache: async () => true
  },
  hotkeys: {
    test: async () => true,
    onAction: (cb) => listeners.hotkey.push(cb)
  },
  overlay: {
    onMode: () => {},
    setMode: (m) => captured.modes.push(m),
    saveModeSize: () => {}
  },
  app: {
    info: async () => ({ versions: { electron: '45.0.0', chrome: '130' }, isPackaged: false, platform: 'win32' }),
    relaunch: async () => true
  },
  log: {
    write: () => {},
    ready: () => {
      captured.rendererReady = true;
    }
  }
};

Object.defineProperty(win, 'gp', { value: gp, configurable: true });

let failures = 0;
function assert(cond, msg) {
  if (cond) console.log('  ok  ' + msg);
  else {
    failures++;
    console.error('  FAIL ' + msg);
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

try {
  console.log('1. boot рендерера');
  await import(pathToFileURL(path.join(root, 'src/renderer/js/main.js')).href);
  await sleep(120);
  assert(true, 'main.js загрузился без исключений');

  console.log('2. инициализация');
  const btnPlay = doc.getElementById('btnPlay');
  assert(btnPlay.innerHTML.includes('<svg'), 'иконки кнопок отрисованы');
  assert(doc.getElementById('card').dataset.mode === 'empty', 'стартовый режим — empty');
  assert(Array.isArray(captured.regions) && captured.regions.length >= 1, 'регионы отправлены в основной процесс');
  assert(doc.getElementById('npArt').src.startsWith('data:image/svg'), 'заглушка обложки установлена');
  assert(doc.getElementById('statusDot').className.includes('brand-dot'), 'индикатор режима нажатий обновлён');

  console.log('3. контекстное меню');
  doc.getElementById('card').dispatchEvent(
    new win.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 30 })
  );
  const ctx = doc.getElementById('ctx');
  assert(ctx.hidden === false, 'меню открылось');
  const labels = [...ctx.querySelectorAll('.mi-label')].map((el) => el.textContent);
  assert(labels.includes('Закруглённые углы'), 'пункт «Закруглённые углы» есть');
  assert(labels.includes('Режим нажатий') && labels.includes('Тема'), 'подменю режима и темы есть');
  assert(labels.includes('Выход'), 'пункт «Выход» есть');

  console.log('4. панель настроек');
  doc.dispatchEvent(new CustomEvent('gp:open-settings'));
  await sleep(50);
  const sheet = doc.getElementById('sheet');
  assert(sheet.hidden === false, 'панель открылась');
  assert(sheet.querySelectorAll('[data-seg]').length >= 5, 'сегментированные контролы собраны');
  assert(sheet.querySelectorAll('[data-switch]').length >= 8, 'переключатели собраны');
  assert(sheet.querySelectorAll('[data-hk]').length === 2, 'формы горячих клавиш собраны');
  assert(!!doc.getElementById('appInfo'), 'блок о приложении есть');

  console.log('5. палитра поиска');
  const paletteMod = await import(pathToFileURL(path.join(root, 'src/renderer/js/palette.js')).href);
  paletteMod.openPalette();
  await sleep(30);
  const mask = doc.getElementById('paletteMask');
  assert(mask.hidden === false, 'палитра открылась');
  assert(doc.getElementById('paletteList').querySelectorAll('.pr').length >= 1, 'список имеет строки');
  assert(doc.getElementById('paletteIcon').innerHTML.includes('<svg'), 'иконка поиска на месте');
  paletteMod.closePalette();
  assert(mask.hidden === true, 'палитра закрылась');

  console.log('6. onSettingsChanged применяет тему');
  await gp.settings.set('theme', 'midnight');
  await gp.settings.set('radius', 0);
  await sleep(30);
  assert(doc.documentElement.dataset.theme === 'midnight', 'тема применена к DOM');
  assert(doc.documentElement.style.getPropertyValue('--radius') === '0px', 'радиус применён к DOM');
  await gp.settings.set('theme', 'glass');
  await gp.settings.set('radius', 16);
} catch (err) {
  failures++;
  console.error('  FAIL исключение:', err);
}

console.log('');
if (failures) {
  console.error('ПРОВАЛЕНО проверок: ' + failures);
  process.exit(1);
}
console.log('Смоук рендерера: все проверки пройдены');
process.exit(0);
