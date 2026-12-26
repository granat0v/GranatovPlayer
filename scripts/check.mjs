// Синтаксическая проверка всех JS-файлов проекта (без запуска приложения).
import { execFileSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP = new Set(['node_modules', 'dist', '.git', 'assets', 'screenshots']);

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const full = path.join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) yield* walk(full);
    else if (/\.(js|mjs)$/.test(name)) yield full;
  }
}

let failed = 0;
let total = 0;
for (const file of walk(root)) {
  total++;
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  } catch (err) {
    failed++;
    console.error(`FAIL ${path.relative(root, file)}`);
    console.error(String(err.stderr || err.message));
  }
}
console.log(`проверено ${total} файлов, ошибок: ${failed}`);
process.exit(failed ? 1 : 0);
