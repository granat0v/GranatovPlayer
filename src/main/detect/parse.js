'use strict';
/* Чистые парсеры форматов Steam/Epic. Без обращения к системе — их проверяет тест. */

/** KeyValues (VDF/ACF): разбирает вложенные фигурные скобки в объект. */
function parseKeyValues(text) {
  const tokens = [];
  const source = String(text || '');
  let i = 0;

  while (i < source.length) {
    const char = source[i];
    if (char === '"') {
      let value = '';
      i++;
      while (i < source.length) {
        if (source[i] === '\\' && i + 1 < source.length) {
          value += source[i + 1];
          i += 2;
          continue;
        }
        if (source[i] === '"') break;
        value += source[i];
        i++;
      }
      i++;
      tokens.push({ type: 'string', value });
      continue;
    }
    if (char === '{' || char === '}') {
      tokens.push({ type: char });
      i++;
      continue;
    }
    if (char === '/' && source[i + 1] === '/') {
      while (i < source.length && source[i] !== '\n') i++;
      continue;
    }
    i++;
  }

  let index = 0;
  const parseBlock = () => {
    const object = {};
    while (index < tokens.length) {
      const token = tokens[index];
      if (token.type === '}') {
        index++;
        return object;
      }
      if (token.type !== 'string') {
        index++;
        continue;
      }
      const key = token.value;
      index++;
      const next = tokens[index];
      if (!next) break;
      if (next.type === '{') {
        index++;
        object[key] = parseBlock();
        continue;
      }
      if (next.type === 'string') {
        object[key] = next.value;
        index++;
        continue;
      }
      index++;
    }
    return object;
  };

  return parseBlock();
}

/** appmanifest_*.acf → { appid, name, installdir } */
function parseAcf(text) {
  const root = parseKeyValues(text);
  const appState = root.AppState || root.appstate || {};
  return {
    appid: String(appState.appid || appState.AppID || ''),
    name: String(appState.name || ''),
    installdir: String(appState.installdir || ''),
    size: Number(appState.SizeOnDisk || 0)
  };
}

/** libraryfolders.vdf → список путей библиотек Steam. */
function parseLibraryFolders(text) {
  const root = parseKeyValues(text);
  const container = root.libraryfolders || root.LibraryFolders || {};
  const paths = [];
  Object.keys(container).forEach((key) => {
    const value = container[key];
    if (value && typeof value === 'object' && typeof value.path === 'string') paths.push(value.path);
    else if (typeof value === 'string' && /^[a-z]:\\/i.test(value) && key !== 'contentstatsid') paths.push(value);
  });
  return paths;
}

/** Манифест Epic (*.item) → { name, installLocation } */
function parseEpicManifest(json) {
  try {
    const data = typeof json === 'string' ? JSON.parse(json) : json;
    return {
      name: String(data.DisplayName || data.AppName || ''),
      installLocation: String(data.InstallLocation || ''),
      appName: String(data.AppName || '')
    };
  } catch {
    return null;
  }
}

/** Вывод `reg query ... /s` → записи { key, values{} }. */
function parseRegQuery(text) {
  const entries = [];
  let current = null;
  String(text || '')
    .split(/\r?\n/)
    .forEach((line) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      if (/^HKEY_/i.test(trimmed)) {
        current = { key: trimmed, values: {} };
        entries.push(current);
        return;
      }
      const match = trimmed.match(/^(.+?)\s{2,}(REG_[A-Z_]+)\s{2,}(.*)$/);
      if (match && current) current.values[match[1].trim()] = match[3].trim();
    });
  return entries;
}

/** Похоже ли имя на игру, а не на системную программу. */
const NOT_GAMES = [
  'microsoft', 'visual studio', 'redistributable', 'runtime', 'driver', 'update for', 'hotfix',
  'python', 'node.js', 'git', 'java', 'odbc', 'sdk', 'workload', 'teams', 'office', 'onedrive',
  'google chrome', 'firefox', '7-zip', 'winrar', 'notepad', 'vcredist', 'directx', 'nvidia',
  'amd software', 'intel', 'razer', 'logitech', 'steam', 'epic games', 'battle.net', 'ubisoft connect'
];

function looksLikeGame(name) {
  const value = String(name || '').toLowerCase().trim();
  if (value.length < 3) return false;
  return !NOT_GAMES.some((word) => value.includes(word));
}

module.exports = { parseKeyValues, parseAcf, parseLibraryFolders, parseEpicManifest, parseRegQuery, looksLikeGame };
