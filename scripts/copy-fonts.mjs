// Копирует нужные woff2 из @fontsource в src/renderer/assets/fonts
// и генерирует fonts.css с unicode-range (latin + cyrillic).
import { mkdirSync, copyFileSync, existsSync, writeFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'src', 'renderer', 'assets', 'fonts');
mkdirSync(outDir, { recursive: true });

const RANGES = {
  latin:
    'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD',
  cyrillic: 'U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116'
};

const FAMILIES = [
  { pkg: '@fontsource/golos-text', family: 'Golos Text', weights: [400, 500, 600] },
  { pkg: '@fontsource/jetbrains-mono', family: 'JetBrains Mono', weights: [400, 500] }
];
const SUBSETS = ['latin', 'cyrillic'];

let css = '// Сгенерировано scripts/copy-fonts.mjs — не редактировать вручную.\n';
let copied = 0;

for (const { pkg, family, weights } of FAMILIES) {
  const filesDir = path.join(root, 'node_modules', pkg, 'files');
  if (!existsSync(filesDir)) {
    console.warn(`[fonts] не найден ${pkg}, пропускаю`);
    continue;
  }
  for (const w of weights) {
    for (const sub of SUBSETS) {
      const name = `${pkg.split('/')[1]}-${sub}-${w}-normal.woff2`;
      const src = path.join(filesDir, name);
      if (!existsSync(src)) continue;
      copyFileSync(src, path.join(outDir, name));
      copied++;
      css +=
        `@font-face {\n` +
        `  font-family: '${family}';\n` +
        `  font-style: normal;\n` +
        `  font-weight: ${w};\n` +
        `  font-display: swap;\n` +
        `  src: url('./${name}') format('woff2');\n` +
        `  unicode-range: ${RANGES[sub]};\n` +
        `}\n`;
    }
  }
}

writeFileSync(path.join(outDir, 'fonts.css'), css);
console.log(`[fonts] скопировано файлов: ${copied}`);
