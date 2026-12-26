// Копируем нужные начертания шрифтов из @fontsource в рендерер, чтобы приложение
// не зависело от сети и одинаково выглядело на любой Windows.
import { copyFileSync, mkdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dest = path.join(root, 'src/renderer/assets/fonts');
mkdirSync(dest, { recursive: true });

const files = [
  ['@fontsource/golos-text/files/golos-text-cyrillic-400-normal.woff2', 'golos-text-cyrillic-400.woff2'],
  ['@fontsource/golos-text/files/golos-text-cyrillic-500-normal.woff2', 'golos-text-cyrillic-500.woff2'],
  ['@fontsource/golos-text/files/golos-text-cyrillic-600-normal.woff2', 'golos-text-cyrillic-600.woff2'],
  ['@fontsource/golos-text/files/golos-text-cyrillic-700-normal.woff2', 'golos-text-cyrillic-700.woff2'],
  ['@fontsource/golos-text/files/golos-text-latin-400-normal.woff2', 'golos-text-latin-400.woff2'],
  ['@fontsource/golos-text/files/golos-text-latin-500-normal.woff2', 'golos-text-latin-500.woff2'],
  ['@fontsource/golos-text/files/golos-text-latin-600-normal.woff2', 'golos-text-latin-600.woff2'],
  ['@fontsource/golos-text/files/golos-text-latin-700-normal.woff2', 'golos-text-latin-700.woff2'],
  ['@fontsource/jetbrains-mono/files/jetbrains-mono-cyrillic-500-normal.woff2', 'jetbrains-mono-cyrillic-500.woff2'],
  ['@fontsource/jetbrains-mono/files/jetbrains-mono-latin-500-normal.woff2', 'jetbrains-mono-latin-500.woff2']
];

let ok = 0;
for (const [from, to] of files) {
  const src = path.join(root, 'node_modules', from);
  if (!existsSync(src)) {
    console.warn('нет файла:', from);
    continue;
  }
  copyFileSync(src, path.join(dest, to));
  ok++;
}
console.log(`шрифтов скопировано: ${ok}/${files.length}`);
