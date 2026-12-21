// Скриншоты реального интерфейса в настоящем Chromium (без дисплея).
// Запуск: npm run shots — снимает screenshots/*.png по всем режимам и темам.
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import zlib from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'screenshots');
mkdirSync(outDir, { recursive: true });

// ——— библиотеки Chromium из @sparticuz/chromium (нужны вне AWS) ———
if (!existsSync('/tmp/al2023/lib')) {
  const tar = zlib.brotliDecompressSync(
    readFileSync(path.join(root, 'node_modules/@sparticuz/chromium/bin/al2023.tar.br'))
  );
  mkdirSync('/tmp/al2023', { recursive: true });
  const res = spawnSync('tar', ['-x', '-C', '/tmp/al2023'], { input: tar });
  if (res.status !== 0) throw new Error('не удалось распаковать библиотеки chromium');
}
process.env.LD_LIBRARY_PATH = ['/tmp/al2023/lib', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':');
process.env.FONTCONFIG_PATH = '/tmp/fonts';
process.env.HOME = process.env.HOME || '/tmp';

const { default: chromium } = await import('@sparticuz/chromium');
const puppeteer = require('puppeteer-core');

// ——— тестовое видео: детерминированный MP4, собранный в Node ———
// MediaRecorder в headless-Chromium отдаёт непредсказуемые таймкоды (duration
// от 0.001с до 2с на одинаковом коде), поэтому ролик генерируем сами:
// закатная сцена,60 кадров @30fps = ровно 2.000с, длительность всегда известна.
async function ensureTestVideo() {
  const os = await import('node:os');
  const file = path.join(os.tmpdir(), 'gp-sunset.mp4');
  if (existsSync(file) && statSync(file).size > 10000) return file;
  const HME = require('h264-mp4-encoder');
  const enc = await HME.createH264MP4Encoder();
  const W = 640;
  const H = 360;
  enc.width = W;
  enc.height = H;
  enc.frameRate = 30;
  enc.kbps = 1500;
  enc.quantizationParameter = 28;
  enc.initialize();
  const frame = new Uint8Array(W * H * 4);
  for (let f = 0; f < 60; f++) {
    const t = f / 30;
    const sx = W / 2 + Math.sin(t * 0.6) * 12;
    const sy = H * 0.66;
    for (let y = 0; y < H; y++) {
      const ny = y / H;
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        let r;
        let g;
        let b;
        if (ny < 0.55) {
          r = 10 + ny * 30;
          g = 15 + ny * 40;
          b = 30 + ny * 30;
        } else if (ny < 0.64) {
          const k = (ny - 0.55) / 0.09;
          r = 194 - k * 30;
          g = 80 - k * 40;
          b = 58 - k * 30;
        } else {
          const k = Math.min(1, (ny - 0.64) / 0.3);
          r = 26 - k * 16;
          g = 20 - k * 14;
          b = 32 - k * 22;
        }
        const d = Math.hypot(x - sx, y - sy);
        if (d < 40) {
          r = 232;
          g = 178;
          b = 74;
        }
        const ridge = H * 0.76 - 34 * Math.sin(x * 0.018 + 1.7) - 14 * Math.sin(x * 0.043 + 0.6);
        if (y > ridge) {
          r = 8;
          g = 7;
          b = 12;
        }
        frame[i] = r;
        frame[i + 1] = g;
        frame[i + 2] = b;
        frame[i + 3] = 255;
      }
    }
    enc.addFrameRgba(frame);
  }
  enc.finalize();
  writeFileSync(file, enc.FS.readFile(enc.outputFilename));
  enc.delete();
  return file;
}

// ——— мост window.gp (в проде его даёт preload, здесь — заглушка) ———
const GP_MOCK = () => {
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
    positions: {},
    hintShown: false
  };
  const store = { ...DEFAULTS };
  const listeners = { settings: [], passthrough: [], fullscreen: [], resized: [], hotkey: [] };
  const cover = (bg, fg, letter) =>
    'data:image/svg+xml;utf8,' +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120">` +
        `<rect width="120" height="120" rx="8" fill="${bg}"/>` +
        `<circle cx="60" cy="52" r="26" fill="${fg}" opacity="0.9"/>` +
        `<text x="60" y="104" font-family="sans-serif" font-size="16" fill="${fg}" text-anchor="middle">${letter}</text></svg>`
    );
  const RESULTS = [
    { id: 'it-1', source: 'iTunes', title: 'Nightcall', artist: 'Kavinsky', album: 'OutRun', art: cover('#1d2430', '#ce3e33', 'K'), preview: 'blob:x1', durationMs: 258000 },
    { id: 'it-2', source: 'iTunes', title: 'Midnight City', artist: 'M83', album: 'Hurry Up, We’re Dreaming', art: cover('#26202e', '#e8b24a', 'M'), preview: 'blob:x2', durationMs: 244000 },
    { id: 'dz-3', source: 'Deezer', title: 'Resonance', artist: 'HOME', album: 'Odyssey', art: cover('#16232a', '#57b9a8', 'H'), preview: 'blob:x3', durationMs: 212000 },
    { id: 'it-4', source: 'iTunes', title: 'One More Time', artist: 'Daft Punk', album: 'Discovery', art: cover('#2a2320', '#d9a441', 'D'), preview: 'blob:x4', durationMs: 320000 },
    { id: 'dz-5', source: 'Deezer', title: 'After Dark', artist: 'Mr.Kitty', album: 'Time', art: cover('#20222a', '#8f9bb3', 'M'), preview: 'blob:x5', durationMs: 259000 },
    { id: 'it-6', source: 'iTunes', title: 'Sweet Dreams (Are Made of This)', artist: 'Eurythmics', album: 'Sweet Dreams', art: cover('#2b1f24', '#ce3e33', 'E'), preview: 'blob:x6', durationMs: 226000 }
  ];
  window.gp = {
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
    regions: { set() {} },
    passthrough: {
      get: async () => ({ interactive: true, override: false, mode: 'auto' }),
      toggleOverride: async () => ({ override: true }),
      onState: (cb) => listeners.passthrough.push(cb)
    },
    music: {
      search: async (term) => ({
        results: RESULTS.filter((r) => !term || (r.title + r.artist).toLowerCase().includes(String(term).toLowerCase().slice(0, 3)) || true).slice(0, 7)
      }),
      tags: async () => ({ title: null, artist: null, art: null }),
      clearCache: async () => true
    },
    hotkeys: { test: async () => true, onAction: (cb) => listeners.hotkey.push(cb) },
    overlay: { onMode: () => {}, setMode: () => {}, saveModeSize: () => {} },
    app: {
      info: async () => ({ versions: { electron: '45.8.2', chrome: '158' }, isPackaged: false, platform: 'win32' }),
      relaunch: async () => true
    },
    log: { write: () => {}, ready: () => {} }
  };
};

const errors = [];

// Диагностика состояния приложения рядом с каждым кадром — чтобы интерпретировать
// снимки по данным DOM, а не «на глаз».
const diag = (page) =>
  page.evaluate(() => {
    const card = document.getElementById('card');
    const r = card.getBoundingClientRect();
    return {
      mode: card.dataset.mode || '?',
      sheet: document.getElementById('sheet').classList.contains('open'),
      menu: !document.getElementById('ctx').hidden,
      card: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)],
      t: document.getElementById('tCur').textContent + '/' + document.getElementById('tDur').textContent,
      seek: document.getElementById('seekFill').style.width || '0%',
      edge: document.getElementById('edgeFill').style.width || '0%',
      media: (() => {
        const m = document.getElementById('media');
        return {
          dur: String(m.duration),
          ct: +m.currentTime.toFixed(2),
          rs: m.readyState,
          paused: m.paused,
          ended: m.ended,
          src: (m.currentSrc || m.src || '').slice(0, 12),
        };
      })(),
    };
  });

const shot = async (page, name) => {
  await new Promise((r) => setTimeout(r, 350));
  await page.screenshot({ path: path.join(outDir, name) });
  console.log('  снимок:', name, JSON.stringify(await diag(page)));
};

// webm из MediaRecorder часто имеет duration=Infinity — без известной длительности
// перемотка и таймеры не работают. Форсируем через сверхбольшую перемотку.
const prepSeek = async (page, ratio) => {
  await page.evaluate(async (rr) => {
    const media = document.getElementById('media');
    for (let i = 0; i < 60 && !isFinite(media.duration); i++) await new Promise((r) => setTimeout(r, 50));
    if (!isFinite(media.duration)) {
      await new Promise((res) => {
        const done = () => {
          media.removeEventListener('durationchange', done);
          res();
        };
        media.addEventListener('durationchange', done);
        try {
          media.currentTime = 1e101;
        } catch {
          res();
        }
        setTimeout(res, 1200);
      });
    }
    if (isFinite(media.duration) && media.duration > 0) {
      await new Promise((res) => {
        const done = () => {
          media.removeEventListener('seeked', done);
          res();
        };
        media.addEventListener('seeked', done);
        media.currentTime = media.duration * rr;
        setTimeout(res, 1500);
      });
    }
    // Кадр фиксируем: статичное видео = детерминированный скриншот (иначе ролик
    // доигрывает до конца между перемоткой и снимком).
    media.pause();
    document.getElementById('card').dispatchEvent(new PointerEvent('pointermove', { bubbles: true }));
  }, ratio);
  await new Promise((r) => setTimeout(r, 300));
};

// Escape закрывает меню → палитру → настройки; проверяем, что панель реально закрылась.
const esc = async (page) => {
  await page.keyboard.press('Escape');
  await new Promise((r) => setTimeout(r, 350));
  const open = await page.evaluate(() => document.getElementById('sheet').classList.contains('open'));
  if (open) {
    console.log('  ! панель не закрылась по Escape — закрываю кнопкой');
    await page.click('#sheetClose');
    await new Promise((r) => setTimeout(r, 350));
  }
};

const browser = await puppeteer.launch({
  executablePath: await chromium.executablePath(),
  args: [...chromium.args, '--autoplay-policy=no-user-gesture-required', '--hide-scrollbars'],
  headless: 'shell'
});

try {
  const page = await browser.newPage();
  await page.setViewport({ width: 900, height: 560, deviceScaleFactor: 2 });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push('console: ' + m.text());
  });

  await page.evaluateOnNewDocument(GP_MOCK);
  // «Рабочий стол» за прозрачным оверлеем — видно стекло.
  await page.evaluateOnNewDocument(() => {
    document.addEventListener('DOMContentLoaded', () => {
      document.documentElement.style.background =
        'radial-gradient(1200px 700px at 20% 10%, #22304a 0%, transparent 60%),' +
        'radial-gradient(900px 600px at 85% 80%, #3a1e28 0%, transparent 55%),' +
        'linear-gradient(140deg, #131722 0%, #0c0e14 55%, #17121c 100%)';
    });
  });

  await page.goto('file://' + path.join(root, 'src/renderer/index.html'), { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await new Promise((r) => setTimeout(r, 1000)); // подсказка первого запуска

  console.log('снимки:');
  await shot(page, '01-empty.png');

  // ——— тестовый ролик: MP4, собранный в Node (см. ensureTestVideo) ———
  const { pathToFileURL } = await import('node:url');
  const videoUrl = pathToFileURL(await ensureTestVideo()).href;


  // Видео через настоящие модули приложения.
  await page.evaluate(async (url) => {
    const player = await import('./js/player.js');
    player.addAndPlay([{ src: url, kind: 'video', title: 'Тестовый ролик — Город на закате', artist: '' }]);
  }, videoUrl);
  await prepSeek(page, 0.34);
  await shot(page, '02-video.png');

  // Контекстное меню (ПКМ).
  await page.evaluate(() => {
    document.getElementById('card').dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 250, clientY: 130 })
    );
  });
  await shot(page, '03-context-menu.png');
  await esc(page);

  // Панель настроек.
  await page.click('#btnSettings');
  await new Promise((r) => setTimeout(r, 550));
  await shot(page, '04-settings.png');
  await esc(page);

  // Музыкальный режим с бегущей строкой.
  await page.evaluate(async (url) => {
    const player = await import('./js/player.js');
    player.addAndPlay([
      {
        src: url,
        kind: 'audio',
        title: 'Resonance — Extended Night Drive Mix (Live in Tokyo)',
        artist: 'HOME',
        album: 'Odyssey',
        art:
          'data:image/svg+xml;utf8,' +
          encodeURIComponent(
            '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><rect width="120" height="120" rx="8" fill="#16232a"/><circle cx="60" cy="50" r="30" fill="#57b9a8"/><rect x="52" y="34" width="6" height="32" fill="#0e1418"/><circle cx="48" cy="66" r="7" fill="#0e1418"/></svg>'
          )
      }
    ]);
    const media = document.getElementById('media');
    for (let i = 0; i < 60 && !isFinite(media.duration); i++) await new Promise((r) => setTimeout(r, 50));
    if (isFinite(media.duration)) media.currentTime = media.duration * 0.42;
    document.getElementById('card').dispatchEvent(new PointerEvent('pointermove', { bubbles: true }));
  }, videoUrl);
  await prepSeek(page, 0.42);
  await new Promise((r) => setTimeout(r, 1400)); // бегущая строка выходит в движение
  await shot(page, '05-music.png');

  // Поиск музыки.
  await page.click('#btnSearch');
  await new Promise((r) => setTimeout(r, 350));
  await page.type('#paletteInput', 'night');
  await new Promise((r) => setTimeout(r, 700));
  await shot(page, '06-search.png');
  await esc(page);

  // Смена темы: бумага (через настоящую панель настроек).
  const setTheme = async (theme) => {
    await page.click('#btnSettings');
    await new Promise((r) => setTimeout(r, 500));
    await page.click(`[data-seg="theme"] button[data-v="${theme}"]`);
    await new Promise((r) => setTimeout(r, 350));
    await esc(page);
  };
  const toVideo = async (url) => {
    await page.evaluate(async (u) => {
      const player = await import('./js/player.js');
      player.addAndPlay([{ src: u, kind: 'video', title: 'Тестовый ролик — Город на закате', artist: '' }]);
      document.getElementById('card').dispatchEvent(new PointerEvent('pointermove', { bubbles: true }));
    }, url);
    await prepSeek(page, 0.55);
  };

  await setTheme('paper');
  await toVideo(videoUrl);
  await shot(page, '07-theme-paper.png');

  await setTheme('midnight');
  await toVideo(videoUrl);
  await shot(page, '08-theme-midnight.png');

  if (errors.length) {
    console.error('\nошибки страницы:');
    for (const e of errors) console.error(' -', e);
    process.exitCode = 1;
  } else {
    console.log('\nошибок интерфейса нет');
  }
} finally {
  await browser.close();
}
