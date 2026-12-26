// Сверка контракта интерфейса: id и классы из HTML ↔ JS ↔ CSS.
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');

const html = read('src/renderer/index.html');
const css = [read('src/renderer/css/base.css'), read('src/renderer/css/pages.css')].join('\n');
const jsFiles = ['api', 'state', 'ui', 'hotkey', 'views', 'main'].map((name) => `src/renderer/js/${name}.js`);
const js = jsFiles.map(read).join('\n');

let failed = 0;
const fail = (message) => {
  failed++;
  console.error('FAIL ' + message);
};

/* 1. Все скрипты и стили подключены и существуют. */
for (const match of html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)) {
  const rel = path.posix.join('src/renderer', match[1]);
  if (!existsSync(path.join(root, rel))) fail(`файл не найден: ${rel}`);
}

/* 2. Все id, которые ищет JS, есть в разметке. */
const htmlIds = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]));
const usedIds = new Set();
for (const match of js.matchAll(/\$\('([A-Za-z0-9_-]+)'\)/g)) usedIds.add(match[1]);
for (const match of js.matchAll(/getElementById\('([A-Za-z0-9_-]+)'\)/g)) usedIds.add(match[1]);
for (const id of usedIds) {
  if (!htmlIds.has(id)) fail(`JS ищет #${id}, которого нет в index.html`);
}

/* 3. Классы из разметки описаны в CSS (кроме служебных состояний). */
const STATE_CLASSES = new Set([
  'is-active',
  'is-back',
  'is-on',
  'is-off',
  'is-selected',
  'is-ready',
  'is-out',
  'is-known',
  'is-added',
  'is-recording',
  'is-sweeping',
  'is-flip',
  'is-live',
  'is-good',
  'is-unknown',
  'theme-switching',
  'no-motion',
  'nav-collapsed'
]);
const htmlClasses = new Set();
for (const match of html.matchAll(/\bclass="([^"]+)"/g)) {
  match[1]
    .split(/\s+/)
    .filter(Boolean)
    .forEach((name) => htmlClasses.add(name));
}
const cssSelectorText = css.replace(/\s*>\s*/g, ' ').replace(/\s*\+\s*/g, ' ');
for (const name of htmlClasses) {
  if (STATE_CLASSES.has(name)) continue;
  const needle = new RegExp(`\\.${name.replace(/[-_]/g, (char) => '\\' + char)}(?![A-Za-z0-9_-])`);
  if (!needle.test(cssSelectorText)) fail(`класс .${name} есть в разметке, но не описан в CSS`);
}

/* 4. Навигация: у каждой кнопки data-page есть страница. */
const navPages = [...html.matchAll(/class="nav-item[^"]*"\s+data-page="([^"]+)"/g)].map((match) => match[1]);
const sections = new Set([...html.matchAll(/<section class="page[^"]*" data-page="([^"]+)"/g)].map((match) => match[1]));
for (const page of navPages) {
  if (!sections.has(page)) fail(`нет страницы для меню: ${page}`);
}

/* 5. Переключатели настроек: значения есть в defaults state.js. */
const stateFile = read('src/renderer/js/state.js');
for (const match of html.matchAll(/data-setting="([^"]+)"/g)) {
  const key = match[1];
  if (!new RegExp(`\\b${key}:`).test(stateFile)) fail(`data-setting="${key}" отсутствует в defaults`);
}

/* 6. Темы из разметки описаны в CSS. */
for (const match of html.matchAll(/data-theme="([^"]+)"/g)) {
  if (!css.includes(`[data-theme='${match[1]}']`)) fail(`тема ${match[1]} не описана в CSS`);
}

console.log(`контракт интерфейса: id ${usedIds.size}, классов ${htmlClasses.size}, страниц ${sections.size}, ошибок ${failed}`);
process.exit(failed ? 1 : 0);
