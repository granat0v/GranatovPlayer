// Интерактивный тест интерфейса: клики по настоящим элементам в Chromium.
// Запуск: npm run test:ui (нужен Chromium из @sparticuz — Linux, как в CI-контейнере).
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

if (!existsSync('/tmp/al2023/lib')) {
  const tar = zlib.brotliDecompressSync(readFileSync(path.join(root, 'node_modules/@sparticuz/chromium/bin/al2023.tar.br')));
  mkdirSync('/tmp/al2023', { recursive: true });
  const res = spawnSync('tar', ['-x', '-C', '/tmp/al2023'], { input: tar });
  if (res.status !== 0) throw new Error('не удалось распаковать библиотеки chromium');
}
process.env.LD_LIBRARY_PATH = ['/tmp/al2023/lib', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':');
process.env.FONTCONFIG_PATH = '/tmp/fonts';

const { default: chromium } = await import('@sparticuz/chromium');
const puppeteer = require('puppeteer-core');

const failures = [];
const errors = [];
const check = (name, actual, expected) => {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) console.log(`  ok ${name}`);
  else {
    failures.push(name);
    console.error(`  FAIL ${name}: получено ${JSON.stringify(actual)}, ожидалось ${JSON.stringify(expected)}`);
  }
};
const truthy = (name, value) => check(name, !!value, true);

// Анимации перехода занимают 0.4 с — даём странице «доиграть», иначе клик
// по кнопке может уйти в пустоту из-за transform.
const settle = (page, ms = 460) => new Promise((resolve) => setTimeout(resolve, ms));

const wait = (page, fn, timeout = 4000) =>
  page.waitForFunction(fn, { timeout }).catch(() => {
    throw new Error('не дождался условия: ' + fn.toString().slice(0, 80));
  });

const browser = await puppeteer.launch({
  executablePath: await chromium.executablePath(),
  args: [...chromium.args, '--hide-scrollbars', '--force-color-profile=srgb'],
  headless: 'shell'
});

try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1366, height: 768, deviceScaleFactor: 1 });
  page.on('pageerror', (error) => {
    errors.push('pageerror: ' + error.message);
    console.error('PAGEERROR:', error.message);
  });
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push('console: ' + message.text().slice(0, 200));
  });

  await page.goto('file://' + path.join(root, 'src/renderer/index.html'), { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await wait(page, () => window.GS && GS.app && GS.app.booted);
  await new Promise((resolve) => setTimeout(resolve, 300));

  console.log('запуск:');
  check('страница по умолчанию', await page.evaluate(() => document.body.dataset.page), 'stretch');
  check('каталог игр', await page.evaluate(() => GS.state.settings.games.length), 21);
  truthy('процессы прочитаны', await page.evaluate(() => GS.state.runningApps.length > 0));
  truthy('маркер меню на месте', await page.evaluate(() => !!document.getElementById('navGlider').style.getPropertyValue('--y')));

  console.log('растяг:');
  await page.click('#powerBtn');
  await wait(page, () => GS.state.stretched === true);
  check('кнопка включена', await page.evaluate(() => document.getElementById('powerBtn').getAttribute('aria-pressed')), 'true');
  await wait(page, () => document.getElementById('engineText').textContent === 'Растяг включён');
  check('пилюля состояния', await page.evaluate(() => document.getElementById('engineText').textContent), 'Растяг включён');
  check('превью растянуто', await page.evaluate(() => document.getElementById('preview').classList.contains('is-on')), true);
  check('метод растяга', await page.evaluate(() => GS.state.method), 'mode-gpu');

  await page.click('#powerBtn');
  await wait(page, () => GS.state.stretched === false);
  check('кнопка выключена', await page.evaluate(() => document.getElementById('powerBtn').getAttribute('aria-pressed')), 'false');

  check('растяг рабочего стола по умолчанию', await page.evaluate(() => GS.state.settings.stretchDesktop), true);
  await page.click('#stretchWhere button[data-v="game"]');
  await wait(page, () => document.querySelector('#stretchWhere button.is-active')?.dataset.v === 'game');
  check('выбор «только игры»', await page.evaluate(() => GS.state.settings.stretchDesktop), false);
  await page.click('#stretchWhere button[data-v="desktop"]');
  await wait(page, () => document.querySelector('#stretchWhere button.is-active')?.dataset.v === 'desktop');
  check('выбор вернулся на рабочий стол', await page.evaluate(() => GS.state.settings.stretchDesktop), true);

  await page.click('#stretchScope button[data-v="all"]');
  await wait(page, () => document.querySelector('#stretchScope button.is-active')?.dataset.v === 'all');
  check('область растяга: все игры', await page.evaluate(() => GS.state.settings.stretchScope), 'all');
  check('бейдж области обновился', await page.evaluate(() => document.getElementById('scopeBadge').textContent), 'все игры');
  await page.click('#stretchScope button[data-v="selected"]');
  await wait(page, () => document.querySelector('#stretchScope button.is-active')?.dataset.v === 'selected');
  check('область растяга: выбранная игра', await page.evaluate(() => GS.state.settings.stretchScope), 'selected');

  await page.evaluate(() => {
    const range = document.getElementById('satRange');
    range.value = '160';
    range.dispatchEvent(new Event('input', { bubbles: true }));
    range.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await wait(page, () => GS.state.settings.saturationAll === 160);
  check('цветокор применён ко всем', await page.evaluate(() => GS.state.settings.saturationAll), 160);
  check('подпись ползунка', await page.evaluate(() => document.getElementById('satValue').textContent), '160%');
  check('бейдж цветокора', await page.evaluate(() => document.getElementById('satBadge').textContent), '+60%');

  await page.click('#satScope button[data-v="game"]');
  await wait(page, () => document.querySelector('#satScope button.is-active')?.dataset.v === 'game');
  check('цветокор: только игра', await page.evaluate(() => GS.state.settings.saturationScope), 'game');
  await page.evaluate(() => {
    const range = document.getElementById('satRange');
    range.value = '80';
    range.dispatchEvent(new Event('input', { bubbles: true }));
    range.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await wait(page, () => {
    const game = GS.state.settings.games.find((item) => item.id === GS.state.settings.activeGameId);
    return game && game.saturation === 80;
  });
  check('насыщенность игры сохранена', await page.evaluate(() => {
    const game = GS.state.settings.games.find((item) => item.id === GS.state.settings.activeGameId);
    return game.saturation;
  }), 80);
  await page.click('#satScope button[data-v="all"]');
  await wait(page, () => document.querySelector('#satScope button.is-active')?.dataset.v === 'all');

  console.log('меню:');
  await page.click('.nav-item[data-page="games"]');
  await wait(page, () => document.body.dataset.page === 'games');
  await settle(page);
  check('страница игр активна', await page.evaluate(() => document.querySelector('.page[data-page="games"]').classList.contains('is-active')), true);
  check('подсветка меню', await page.evaluate(() => document.querySelector('.nav-item[data-page="games"]').classList.contains('is-active')), true);

  await page.click('#btnDetect');
  await wait(page, () => document.querySelectorAll('#detectedList .chip').length > 0);
  await settle(page, 150);
  check('найдено 4 игры', await page.evaluate(() => document.querySelectorAll('#detectedList .chip').length), 4);
  await page.click('#detectedList .chip:not(.is-added)');
  await wait(page, () => GS.state.settings.games.length === 22);
  check('игра добавлена', await page.evaluate(() => GS.state.settings.games.length), 22);

  await page.type('#gameSearch', 'robrun');
  await new Promise((resolve) => setTimeout(resolve, 200));
  check('поиск фильтрует', await page.evaluate(() => document.querySelectorAll('#gamesGrid .game').length), 1);
  await page.click('#gameSearch', { clickCount: 3 });
  await page.keyboard.press('Backspace');
  await new Promise((resolve) => setTimeout(resolve, 200));

  console.log('бинды:');
  await page.click('.nav-item[data-page="binds"]');
  await wait(page, () => document.body.dataset.page === 'binds');
  await settle(page);
  await page.click('#btnRecordBind');
  await wait(page, () => GS.state.recording === true);
  await page.keyboard.down('Control');
  await page.keyboard.press('k');
  await page.keyboard.up('Control');
  await wait(page, () => GS.state.settings.hotkey === 'CommandOrControl+K');
  check('биндов записан', await page.evaluate(() => GS.state.settings.hotkey), 'CommandOrControl+K');
  check('бейдж меню обновился', await page.evaluate(() => document.getElementById('navHotkey').textContent), 'Ctrl+K');
  check('кейкапы нарисованы', await page.evaluate(() => document.querySelectorAll('#mainKeys .keycap').length), 2);

  console.log('оформление и сворачивание:');
  await page.click('.nav-item[data-page="settings"]');
  await wait(page, () => document.body.dataset.page === 'settings');
  await settle(page);
  await page.click('.theme[data-theme="ember"]');
  check('тема применилась', await page.evaluate(() => document.documentElement.dataset.theme), 'ember');
  await page.click('#btnCollapse');
  await new Promise((resolve) => setTimeout(resolve, 420));
  check('меню свернулось', await page.evaluate(() => document.body.classList.contains('nav-collapsed')), true);
  check(
    'текст состояния скрыт',
    await page.evaluate(() => getComputedStyle(document.querySelector('.state-card__text')).display),
    'none'
  );
  check('шестерёнка в настройках отмечена', await page.evaluate(() => document.querySelector('[data-setting="animations"]').checked), true);

  console.log('проверка растяга:');
  await page.evaluate(() => GS.app.setPage('stretch'));
  await settle(page);
  await page.click('#btnTestStretch');
  await new Promise((resolve) => setTimeout(resolve, 1200));
  check('после проверки растяг выключен', await page.evaluate(() => GS.state.stretched), false);
  truthy('тост появился', await page.evaluate(() => document.querySelectorAll('#toasts .toast').length > 0));

  if (errors.length) {
    console.error('\nошибки страницы:');
    for (const error of errors) console.error(' -', error);
    failures.push('ошибки страницы');
  }
  console.log(failures.length ? `\nпровалено: ${failures.join(', ')}` : '\nинтерфейс работает: все проверки прошли');
  process.exitCode = failures.length ? 1 : 0;
} finally {
  await browser.close();
}
