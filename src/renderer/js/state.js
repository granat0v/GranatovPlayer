/* Состояние интерфейса, значения по умолчанию и справочные расчёты. */
(function () {
  const GS = (window.GS = window.GS || {});

  // Каталог игр приходит из src/shared/games.js (общий файл с движком).
  if (!GS.catalog) GS.catalog = [];
  const catalog = GS.catalog;

  const ENABLED_BY_DEFAULT = ['cs2', 'valorant', 'dota2', 'robrun', 'apex', 'pubg', 'fortnite'];

  GS.defaults = {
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
    switchMode: false,
    modeOnToggle: true,
    displayId: 'auto',
    autostart: false,
    trayOnClose: true,
    restoreOnExit: true,
    activeGameId: 'cs2',
    games: catalog.map((game) => ({
      id: game.id,
      name: game.name,
      exe: game.exe.slice(),
      letters: game.letters,
      accent: game.accent,
      base: game.base,
      custom: false,
      enabled: ENABLED_BY_DEFAULT.includes(game.id),
      hotkey: null
    }))
  };

  GS.state = {
    settings: GS.defaults,
    monitors: [],
    stretched: false,
    method: null,
    lastApply: null,
    fitting: null,
    foreground: { process: null, title: null },
    runningApps: [],
    detected: null,
    version: '1.1.5',
    platform: 'win32',
    info: null,
    lastError: null
  };

  GS.helpers = {
    game(id) {
      return GS.state.settings.games.find((game) => game.id === id) || null;
    },
    activeGame() {
      return GS.helpers.game(GS.state.settings.activeGameId);
    },
    enabledGames() {
      return GS.state.settings.games.filter((game) => game.enabled);
    },
    foregroundGame() {
      const process = (GS.state.foreground?.process || '').toLowerCase();
      if (!process) return null;
      return GS.state.settings.games.find((game) => (game.exe || []).some((exe) => exe.toLowerCase() === process)) || null;
    },
    monitorById(id) {
      if (!id || id === 'auto') return GS.state.monitors.find((monitor) => monitor.primary) || GS.state.monitors[0] || null;
      return GS.state.monitors.find((monitor) => monitor.id === id) || null;
    },
    parseRes(res) {
      const [w, h] = String(res || '').split('x').map(Number);
      return { w: w || 1280, h: h || 960 };
    },
    /** Кратность по осям: во сколько раз экран больше картинки игры. */
    scaleAxes(monitor, baseRes) {
      if (!monitor) return { kx: 1, ky: 1, k: 1, integer: true };
      const { w, h } = GS.helpers.parseRes(baseRes);
      const kx = (monitor.width || 1920) / (w || 1);
      const ky = (monitor.height || 1080) / (h || 1);
      const near = (v) => Math.abs(v - Math.round(v)) < 0.002;
      return { kx, ky, k: Math.min(kx, ky), integer: near(kx) && near(ky) && kx >= 1 };
    },
    /** Разрешения, кратные экрану — для честного «пиксель-в-пиксель». */
    integerSuggestions(monitor) {
      if (!monitor) return [];
      const out = [];
      [2, 3, 4].forEach((k) => {
        const w = (monitor.width || 1920) / k;
        const h = (monitor.height || 1080) / k;
        if (Number.isInteger(w) && Number.isInteger(h)) out.push({ w, h, k });
      });
      return out.slice(0, 2);
    },
    /** Разрешение картинки: ручной выбор важнее автоподгонки. */
    baseFor(game) {
      const settings = GS.state.settings;
      if (settings.baseMode === 'manual') return settings.baseRes;
      const fitting = GS.helpers.fitting();
      if (fitting && fitting.available) return fitting.baseRes;
      return (game && game.base) || settings.baseRes;
    },
    fitting() {
      if (GS.state.fitting && GS.state.fitting.available !== false) return GS.state.fitting;
      const monitor = GS.helpers.monitorById(GS.state.settings.displayId);
      if (!monitor) return null;
      const aspect = (() => {
        const ratio = monitor.width / monitor.height;
        const known = [
          [16 / 9, '16:9'],
          [16 / 10, '16:10'],
          [21 / 9, '21:9'],
          [4 / 3, '4:3']
        ];
        const hit = known.find(([value]) => Math.abs(ratio - value) < 0.02);
        return hit ? hit[1] : `${monitor.width}:${monitor.height}`;
      })();
      return {
        available: true,
        monitorName: monitor.name,
        panel: !!monitor.internalPanel,
        aspect,
        nativeRes: `${monitor.width}×${monitor.height}`,
        baseRes: GS.state.settings.baseRes,
        note: ''
      };
    },
    methodShort(method) {
      return (
        {
          gpu: 'GPU-скейлер',
          'gpu-temp': 'GPU без базы',
          panel: 'панель',
          'panel-default': 'панель',
          mode: 'режим 4:3',
          'mode-gpu': '4:3 + GPU',
          none: '—'
        }[method] || '—'
      );
    },
    methodLabel(method) {
      return (
        {
          gpu: 'GPU-скейлер видеокарты',
          'gpu-temp': 'GPU-скейлер (без записи в базу)',
          panel: 'фиксированный вывод панели',
          'panel-default': 'фиксированный вывод панели',
          mode: 'смена разрешения с растягом',
          'mode-gpu': 'режим 4:3 + GPU-сглаживание',
          none: 'не применено'
        }[method] || '—'
      );
    }
  };
})();
