'use strict';
/* Настройки и профили: один JSON-файл в %APPDATA%\grtvSprain. */

const fs = require('node:fs');
const path = require('node:path');
const catalog = require('../shared/games.js');

const ENABLED_BY_DEFAULT = ['cs2', 'valorant', 'dota2', 'apex', 'pubg', 'fortnite'];

const defaultGames = () =>
  catalog.map((game) => ({
    id: game.id,
    name: game.name,
    exe: game.exe.slice(),
    letters: game.letters,
    accent: game.accent,
    base: game.base,
    custom: false,
    enabled: ENABLED_BY_DEFAULT.includes(game.id),
    hotkey: null,
    saturation: 100
  }));

const DEFAULTS = {
  version: 1,
  theme: 'nebula',
  animations: true,
  sidebarCollapsed: false,
  hotkey: 'F8',
  foregroundOnly: true,
  autoOnFocus: false,
  restoreOnLeave: true,
  overlayToast: true,
  quality: 'gpu',
  baseRes: '1280x960',
  baseMode: 'auto',
  stretchDesktop: true,
  stretchScope: 'selected',
  switchMode: false,
  modeOnToggle: true,
  displayId: 'auto',
  autostart: false,
  trayOnClose: true,
  restoreOnExit: true,
  activeGameId: 'cs2',
  games: defaultGames()
};

class Store {
  constructor(dir) {
    this.dir = dir;
    this.file = path.join(dir, 'settings.json');
    this.data = this.load();
  }

  load() {
    try {
      fs.mkdirSync(this.dir, { recursive: true });
      if (!fs.existsSync(this.file)) {
        const fresh = JSON.parse(JSON.stringify(DEFAULTS));
        fs.writeFileSync(this.file, JSON.stringify(fresh, null, 2));
        return fresh;
      }
      const parsed = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      return this.migrate(parsed);
    } catch (error) {
      console.error('store: настройки не прочитаны, беру значения по умолчанию:', error.message);
      return JSON.parse(JSON.stringify(DEFAULTS));
    }
  }

  /** Дозаполняем поля у старых профилей, чтобы интерфейс не падал. */
  migrate(saved) {
    const data = Object.assign(JSON.parse(JSON.stringify(DEFAULTS)), saved || {});
    // Цветокор теперь живёт только в профилях игр — старые общие поля убираем.
    delete data.saturationAll;
    delete data.saturationScope;
    const byId = new Map(catalog.map((game) => [game.id, game]));
    data.games = (Array.isArray(data.games) && data.games.length ? data.games : defaultGames()).map((game) => {
      const meta = byId.get(game.id) || {};
      return {
        id: game.id,
        name: game.name || meta.name || 'Игра',
        exe: Array.isArray(game.exe) && game.exe.length ? game.exe : meta.exe || [],
        letters: game.letters || meta.letters || String(game.name || '??').slice(0, 2).toUpperCase(),
        accent: game.accent || meta.accent || 'violet',
        base: game.base || meta.base || data.baseRes,
        custom: !!game.custom,
        enabled: game.enabled !== false,
        hotkey: game.hotkey || null,
        saturation: typeof game.saturation === 'number' ? game.saturation : 100
      };
    });
    if (!data.games.some((game) => game.id === data.activeGameId)) {
      data.activeGameId = (data.games[0] || {}).id || null;
    }
    return data;
  }

  get settings() {
    return this.data;
  }

  get game() {
    return this.data.games.find((game) => game.id === this.data.activeGameId) || this.data.games[0] || null;
  }

  patch(patch) {
    this.data = Object.assign({}, this.data, patch || {});
    this.save();
    return this.data;
  }

  addGame(game) {
    const games = this.data.games.filter((item) => item.id !== game.id);
    games.unshift({
      id: game.id,
      name: game.name,
      exe: Array.isArray(game.exe) ? game.exe : [game.exe].filter(Boolean),
      letters: game.letters || String(game.name || '??').slice(0, 2).toUpperCase(),
      accent: game.accent || 'violet',
      base: game.base || this.data.baseRes,
      custom: true,
      enabled: true,
      hotkey: null
    });
    this.data.games = games;
    this.data.activeGameId = game.id;
    this.save();
    return this.data;
  }

  removeGame(id) {
    this.data.games = this.data.games.filter((game) => game.id !== id);
    if (this.data.activeGameId === id) this.data.activeGameId = (this.data.games[0] || {}).id || null;
    this.save();
    return this.data;
  }

  reset() {
    this.data = JSON.parse(JSON.stringify(DEFAULTS));
    this.save();
    return this.data;
  }

  save() {
    try {
      fs.mkdirSync(this.dir, { recursive: true });
      fs.writeFileSync(this.file, JSON.stringify(this.data, null, 2));
    } catch (error) {
      console.error('store: не удалось сохранить настройки:', error.message);
    }
  }
}

module.exports = { Store, DEFAULTS };
