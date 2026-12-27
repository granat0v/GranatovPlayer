// Скриншоты настоящего интерфейса в Chromium (без дисплея).
// Запуск: npm run shots → screenshots/*.png по всем страницам.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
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
  const tar = zlib.brotliDecompressSync(readFileSync(path.join(root, 'node_modules/@sparticuz/chromium/bin/al2023.tar.br')));
  mkdirSync('/tmp/al2023', { recursive: true });
  const res = spawnSync('tar', ['-x', '-C', '/tmp/al2023'], { input: tar });
  if (res.status !== 0) throw new Error('не удалось распаковать библиотеки chromium');
}
process.env.LD_LIBRARY_PATH = ['/tmp/al2023/lib', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':');
process.env.FONTCONFIG_PATH = '/tmp/fonts';
process.env.HOME = process.env.HOME || '/tmp';

const { default: chromium } = await import('@sparticuz/chromium');
const puppeteer = require('puppeteer-core');

const errors = [];
const shot = async (page, name) => {
  await new Promise((r) => setTimeout(r, 420));
  await page.screenshot({ path: path.join(outDir, name) });
  console.log('  снимок:', name);
};

const openPage = async (page, key) => {
  await page.evaluate((k) => window.GS.app.setPage(k), key);
  await new Promise((r) => setTimeout(r, 620));
};

const browser = await puppeteer.launch({
  executablePath: await chromium.executablePath(),
  args: [...chromium.args, '--hide-scrollbars', '--force-color-profile=srgb'],
  headless: 'shell'
});

try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1366, height: 768, deviceScaleFactor: 2 });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push('console: ' + m.text());
  });

  await page.goto('file://' + path.join(root, 'src/renderer/index.html'), { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await new Promise((r) => setTimeout(r, 700));

  console.log('снимки:');
  await shot(page, '01-stretch-off.png');

  // Включаем растяг
  await page.evaluate(() => window.GS.app.toggleStretch());
  await new Promise((r) => setTimeout(r, 1100));
  await shot(page, '02-stretch-on.png');

  await openPage(page, 'games');
  await page.evaluate(() => window.GS.app.detectGames());
  await new Promise((r) => setTimeout(r, 900));
  await shot(page, '03-games.png');

  await openPage(page, 'binds');
  await shot(page, '04-binds.png');

  await openPage(page, 'quality');
  await shot(page, '05-quality.png');

  await openPage(page, 'settings');
  await shot(page, '06-settings.png');

  await openPage(page, 'about');
  await shot(page, '07-about.png');

  // Тема midnight на главной
  await page.evaluate(async () => {
    await window.GS.app.patch({ theme: 'midnight' });
    document.documentElement.dataset.theme = 'midnight';
    window.GS.app.setPage('stretch');
  });
  await new Promise((r) => setTimeout(r, 700));
  await shot(page, '08-theme-midnight.png');

  // Свёрнутое меню — режим для маленьких экранов
  await page.evaluate(() => {
    document.documentElement.dataset.theme = 'nebula';
    document.body.classList.add('nav-collapsed');
    window.GS.ui.moveGlider(document.querySelector('.nav-item.is-active'));
  });
  await new Promise((r) => setTimeout(r, 700));
  await shot(page, '09-nav-collapsed.png');

  // Цветокор на 160 %: превью показывает насыщенность сразу
  await page.evaluate(async () => {
    document.body.classList.remove('nav-collapsed');
    const settings = window.GS.state.settings;
    const games = settings.games.map((game) =>
      game.id === settings.activeGameId ? Object.assign({}, game, { saturation: 160 }) : game
    );
    await window.GS.app.patch({ games });
    window.GS.app.setPage('stretch');
  });
  await new Promise((r) => setTimeout(r, 800));
  await shot(page, '10-color.png');

  // Состояние движка рядом со снимками — читаем данные, а не «на глаз»
  const diag = await page.evaluate(() => ({
    page: document.querySelector('.page.is-active')?.dataset.page,
    stretched: window.GS.state.stretched,
    theme: document.documentElement.dataset.theme,
    games: document.querySelectorAll('#gamesGrid .game').length,
    chips: document.querySelectorAll('#runningList .chip, #detectedList .chip').length,
    keys: document.querySelector('#mainKeys')?.textContent?.trim(),
    previewOn: document.getElementById('preview')?.classList.contains('is-on'),
    pill: document.getElementById('engineText')?.textContent,
    collapsed: document.body.classList.contains('nav-collapsed'),
    glider: document.getElementById('navGlider')?.style.getPropertyValue('--y')
  }));
  console.log('диагностика:', JSON.stringify(diag));
  writeFileSync(path.join(root, 'screenshots/diag.json'), JSON.stringify(diag, null, 2));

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
