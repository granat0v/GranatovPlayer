/* Справочники: встроенный каталог игр и значения по умолчанию. */
(function () {
  const GS = (window.GS = window.GS || {});

  // Каталог игр приходит из src/shared/games.js (общий файл с движком).
  if (!GS.catalog) GS.catalog = [];
  const catalog = GS.catalog;

  GS.defaults = {
    version: 1,
    theme: 'nebula',
    animations: true,
    hotkey: 'F8',
    foregroundOnly: true,
    autoOnFocus: false,
    restoreOnLeave: true,
    overlayToast: true,
    quality: 'gpu',
    baseRes: '1280x960',
    switchMode: false,
    modeOnToggle: true,
    displayId: 'auto',
    autostart: false,
    trayOnClose: true,
    restoreOnExit: true,
    activeGameId: 'cs2',
    games: GS.catalog.map((g) => ({
      id: g.id,
      name: g.name,
      exe: g.exe,
      letters: g.letters,
      accent: g.accent,
      base: g.base,
      custom: false,
      enabled: ['cs2', 'valorant', 'dota2', 'apex', 'pubg', 'fortnite'].includes(g.id),
      hotkey: null
    }))
  };

  GS.state = {
    settings: GS.defaults,
    monitors: [],
    monitor: null,
    stretched: false,
    foreground: { process: null, title: null },
    running: [],
    version: '1.0.0',
    platform: 'win32',
    engine: 'unknown',
    lastError: null
  };

  GS.helpers = {
    game(id) {
      return GS.state.settings.games.find((g) => g.id === id) || null;
    },
    activeGame() {
      return GS.helpers.game(GS.state.settings.activeGameId);
    },
    enabledGames() {
      return GS.state.settings.games.filter((g) => g.enabled);
    },
    /** Игра, чей процесс сейчас в фокусе (по exe). */
    foregroundGame() {
      const proc = (GS.state.foreground?.process || '').toLowerCase();
      if (!proc) return null;
      return GS.state.settings.games.find((g) => (g.exe || []).some((e) => e.toLowerCase() === proc)) || null;
    },
    monitorById(id) {
      if (!id || id === 'auto') return GS.state.monitors.find((m) => m.primary) || GS.state.monitors[0] || null;
      return GS.state.monitors.find((m) => m.id === id) || null;
    },
    /** Кратность масштабирования: сколько пикселей экрана на пиксель игры. */
    pixelScale(monitor, baseRes) {
      if (!monitor) return 1;
      const [bw, bh] = String(baseRes || '1280x960').split('x').map(Number);
      if (!bw || !bh) return 1;
      return Math.min(monitor.width / bw, monitor.height / bh);
    },
    parseRes(res) {
      const [w, h] = String(res).split('x').map(Number);
      return { w, h };
    },
    /** Кратность по осям: во сколько раз экран больше картинки игры. */
    scaleAxes(monitor, baseRes) {
      if (!monitor) return { kx: 1, ky: 1, k: 1, integer: true };
      const { w, h } = GS.helpers.parseRes(baseRes);
      const kx = monitor.width / (w || 1);
      const ky = monitor.height / (h || 1);
      const near = (v) => Math.abs(v - Math.round(v)) < 0.002;
      return { kx, ky, k: Math.min(kx, ky), integer: near(kx) && near(ky) && kx >= 1 };
    },
    /** Разрешения, кратные экрану — для честного «пиксель-в-пиксель». */
    integerSuggestions(monitor) {
      if (!monitor) return [];
      const out = [];
      for (const k of [2, 3, 4]) {
        const w = monitor.width / k;
        const h = monitor.height / k;
        if (Number.isInteger(w) && Number.isInteger(h)) out.push({ w, h, k });
      }
      return out.slice(0, 2);
    }
  };
})();
