// Тесты парсеров Steam/Epic/реестра и расчётов движка. Без Windows и без сети.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const { parseKeyValues, parseAcf, parseLibraryFolders, parseEpicManifest, parseRegQuery, looksLikeGame } = require(
  path.join(root, 'src/main/detect/parse.js')
);
const { aspectLabel, LADDER_43 } = require(path.join(root, 'src/main/engine.js'));
const catalog = require(path.join(root, 'src/shared/games.js'));

let failed = 0;
const check = (name, actual, expected) => {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) {
    failed++;
    console.error(`FAIL ${name}\n  получено: ${JSON.stringify(actual)}\n  ожидалось: ${JSON.stringify(expected)}`);
  } else {
    console.log(`  ok ${name}`);
  }
};

console.log('парсеры:');

check(
  'вложенный VDF',
  parseKeyValues('"libraryfolders" { "0" { "path" "C:\\\\Steam" } "contentstatsid" "123" }').libraryfolders['0'].path,
  'C:\\Steam'
);

check(
  'библиотеки: старый и новый формат',
  parseLibraryFolders(
    '"LibraryFolders" { "TimeNextStatsReport" "1" "ContentStatsID" "9" "1" "D:\\\\Games\\\\Steam" }'
  ),
  ['D:\\Games\\Steam']
);

check(
  'appmanifest',
  parseAcf(
    '"AppState" { "appid" "730" "name" "Counter-Strike 2" "installdir" "Counter-Strike Global Offensive" "SizeOnDisk" "50000000" }'
  ),
  { appid: '730', name: 'Counter-Strike 2', installdir: 'Counter-Strike Global Offensive', size: 50000000 }
);

check(
  'манифест Epic',
  parseEpicManifest('{"DisplayName":"RobRun","InstallLocation":"C:\\\\Games\\\\RobRun","AppName":"RobRun"}'),
  { name: 'RobRun', installLocation: 'C:\\Games\\RobRun', appName: 'RobRun' }
);

const regSample = [
  'HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Steam App 730',
  '    DisplayName    REG_SZ    Counter-Strike 2',
  '    InstallLocation    REG_SZ    D:\\Steam\\steamapps\\common\\Counter-Strike Global Offensive',
  ''
].join('\r\n');
check(
  'вывод reg query',
  parseRegQuery(regSample)[0].values.InstallLocation,
  'D:\\Steam\\steamapps\\common\\Counter-Strike Global Offensive'
);

check('системные программы отсеиваются', [looksLikeGame('Microsoft Visual C++ Redistributable'), looksLikeGame('RobRun')], [false, true]);

console.log('расчёты движка:');
check('16:9', aspectLabel(1920, 1080), '16:9');
check('16:10', aspectLabel(1920, 1200), '16:10');
check('21:9', aspectLabel(3440, 1440), '21:9');
check('4:3', aspectLabel(1280, 960), '4:3');
check('лестница по убыванию', LADDER_43[0].w > LADDER_43[LADDER_43.length - 1].w, true);

console.log('каталог игр:');
const ids = catalog.map((game) => game.id);
check('идентификаторы уникальны', new Set(ids).size, ids.length);
check('RobRun есть в каталоге', ids.includes('robrun'), true);
check('у каждой игры есть exe', catalog.every((game) => Array.isArray(game.exe) && game.exe.length > 0), true);

if (failed) {
  console.error(`\nошибок: ${failed}`);
  process.exit(1);
}
console.log('\nвсе тесты прошли');
