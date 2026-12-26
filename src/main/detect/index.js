'use strict';
/* Поиск игр на компьютере: Steam, Epic, записи установленных программ.
   Всё локально, без сети; запускается по кнопке «Найти игры». */

const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { parseAcf, parseLibraryFolders, parseEpicManifest, parseRegQuery, looksLikeGame } = require('./parse');

const IS_WIN = process.platform === 'win32';
const EXE_BLOCKLIST = /(unins|setup|install|vcredist|dxsetup|dxwebsetup|crash|report|helper|updater|launcher_helper|eac|battleye|anticheat)/i;
const SKIP_DIRS = new Set(['redist', '_commonredist', 'redistributables', 'directx', 'support', 'docs', 'tools', 'engine', 'sdk', 'easyanticheat', 'battleye']);

const run = (file, args) =>
  new Promise((resolve) => {
    execFile(file, args, { windowsHide: true, maxBuffer: 8 * 1024 * 1024 }, (error, stdout) => {
      resolve(error ? '' : String(stdout || ''));
    });
  });

const readText = (file, limit = 2 * 1024 * 1024) => {
  try {
    const stat = fs.statSync(file);
    if (!stat.isFile() || stat.size > limit) return '';
    return fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
};

const list = (dir) => {
  try {
    return fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
};

/* ─────────── Steam ─────────── */
async function steamRoots() {
  const roots = [];
  if (!IS_WIN) return roots;
  const output = await run('reg', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath']);
  const match = output.match(/SteamPath\s+REG_SZ\s+(.+)/i);
  const steamPath = match ? match[1].trim().replace(/\//g, '\\') : null;
  if (steamPath) {
    roots.push(steamPath);
    const libraries = readText(path.join(steamPath, 'steamapps', 'libraryfolders.vdf'));
    parseLibraryFolders(libraries).forEach((folder) => {
      if (folder && !roots.includes(folder)) roots.push(folder);
    });
  }
  return roots;
}

async function steamApps(roots) {
  const apps = [];
  for (const root of roots) {
    const steamAppsDir = path.join(root, 'steamapps');
    for (const entry of list(steamAppsDir)) {
      if (!entry.isFile() || !/^appmanifest_.*\.acf$/i.test(entry.name)) continue;
      const info = parseAcf(readText(path.join(steamAppsDir, entry.name)));
      if (!info.installdir) continue;
      apps.push({
        name: info.name,
        dir: path.join(steamAppsDir, 'common', info.installdir),
        source: 'steam'
      });
    }
  }
  return apps;
}

/* ─────────── Epic ─────────── */
async function epicApps() {
  const roots = [
    'C:\\ProgramData\\Epic\\EpicGamesLauncher\\Data\\Manifests',
    path.join(process.env.PROGRAMDATA || 'C:\\ProgramData', 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests')
  ];
  const apps = [];
  for (const root of [...new Set(roots)]) {
    for (const entry of list(root)) {
      if (!entry.isFile() || !/\.item$/i.test(entry.name)) continue;
      const info = parseEpicManifest(readText(path.join(root, entry.name)));
      if (!info || !info.installLocation) continue;
      apps.push({ name: info.name, dir: info.installLocation, source: 'epic' });
    }
  }
  return apps;
}

/* ─────────── Установленные программы (реестр) ─────────── */
async function registryApps() {
  if (!IS_WIN) return [];
  const keys = [
    'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall',
    'HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall',
    'HKCU\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall'
  ];
  const apps = [];
  for (const key of keys) {
    const output = await run('reg', ['query', key, '/s']);
    parseRegQuery(output).forEach((entry) => {
      const name = entry.values.DisplayName;
      const location = entry.values.InstallLocation;
      if (!name || !location) return;
      if (!looksLikeGame(name)) return;
      apps.push({ name, dir: location.replace(/^"|"$/g, ''), source: 'registry' });
    });
  }
  return apps;
}

/* ─────────── Поиск .exe ─────────── */
function scanForExe(dir, wanted = [], depth = 3) {
  const wantedLower = wanted.map((exe) => String(exe).toLowerCase());
  const queue = [{ dir, level: 0 }];
  let best = null;

  while (queue.length) {
    const { dir: current, level } = queue.shift();
    for (const entry of list(current)) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        if (level < depth && !SKIP_DIRS.has(entry.name.toLowerCase())) queue.push({ dir: full, level: level + 1 });
        continue;
      }
      if (!/\.exe$/i.test(entry.name)) continue;
      const lower = entry.name.toLowerCase();
      if (wantedLower.includes(lower)) return full;
      if (EXE_BLOCKLIST.test(lower)) continue;
      let size = 0;
      try {
        size = fs.statSync(full).size;
      } catch {
        size = 0;
      }
      if (size > 8 * 1024 * 1024 && (!best || size > best.size)) best = { file: full, size };
    }
  }
  return best ? best.file : null;
}

const normalize = (value) =>
  String(value || '')
    .toLowerCase()
    .replace(/[™®]/g, '')
    .replace(/[^a-zа-я0-9]+/g, ' ')
    .trim();

/** Собираем игры: сначала совпадения с каталогом, потом остальные найденные. */
async function detectInstalled(catalog, { log } = {}) {
  const info = (message) => log && log('detect: ' + message);
  if (!IS_WIN) {
    return { found: [], stats: { steam: 0, epic: 0, registry: 0, total: 0, platform: process.platform } };
  }

  const roots = await steamRoots();
  const steam = await steamApps(roots);
  const epic = await epicApps();
  const registry = await registryApps();
  info(`steam: ${steam.length}, epic: ${epic.length}, реестр: ${registry.length}`);

  const candidates = [...steam, ...epic, ...registry];
  const found = [];
  const seen = new Set();

  for (const candidate of candidates) {
    if (!candidate.dir || !fs.existsSync(candidate.dir)) continue;
    const game = catalog.find((item) => {
      const name = normalize(item.name).split(' ')[0];
      const candidateName = normalize(candidate.name);
      return candidateName.includes(normalize(item.name)) || (name.length > 3 && candidateName.includes(name));
    });
    const exePath = scanForExe(candidate.dir, game ? game.exe : []);
    if (!exePath) continue;
    const exe = path.basename(exePath);
    const id = game ? game.id : 'found-' + normalize(candidate.name).replace(/\s+/g, '-').slice(0, 32);
    if (seen.has(id)) continue;
    seen.add(id);
    found.push({
      id,
      name: game ? game.name : candidate.name,
      exe: [exe],
      path: exePath,
      letters: (game ? game.letters : candidate.name.slice(0, 2)).toUpperCase(),
      accent: game ? game.accent : 'orange',
      base: game ? game.base : null,
      custom: !game,
      source: candidate.source,
      known: !!game
    });
    if (found.length >= 40) break;
  }

  found.sort((a, b) => Number(b.known) - Number(a.known) || a.name.localeCompare(b.name));
  return {
    found,
    stats: { steam: steam.length, epic: epic.length, registry: registry.length, total: found.length, platform: process.platform }
  };
}

module.exports = { detectInstalled, scanForExe, normalize };
