/* Мост «интерфейс ↔ движок». В Electron — через preload-IPC,
   в браузере (скриншоты, отладка вёрстки) — на встроенной заглушке. */
(function () {
  const GS = (window.GS = window.GS || {});
  const hasBridge = typeof window !== 'undefined' && !!window.grtv;
  const listeners = new Map();

  const emitLocal = (channel, payload) => {
    (listeners.get(channel) || []).forEach((cb) => {
      try {
        cb(payload);
      } catch (error) {
        console.error('listener', channel, error);
      }
    });
  };

  /* ─────────── Заглушка для браузера ─────────── */
  const MOCK_MONITORS = [
    {
      id: 'mock-1',
      gdi: '\\\\.\\DISPLAY1',
      name: 'BOE NV156FHM (встроенная)',
      width: 1920,
      height: 1080,
      refresh: 144,
      scaling: 'aspectratio',
      primary: true,
      internalPanel: true,
      nativeWidth: 1920,
      nativeHeight: 1080,
      fixedOutput: 0
    }
  ];

  const mock = {
    stretched: false,
    method: null,
    monitors: MOCK_MONITORS.map((monitor) => ({ ...monitor })),
    foreground: { process: 'cs2.exe', title: 'Counter-Strike 2' },
    runningApps: [
      { name: 'Counter-Strike 2', windowTitle: 'Counter-Strike 2', exe: 'cs2.exe', path: 'C:\\Games\\CS2\\cs2.exe', pid: 4210, id: 'cs2', known: true, inList: true },
      { name: 'RobRun', windowTitle: 'RobRun', exe: 'RobRun.exe', path: 'C:\\Games\\RobRun\\RobRun.exe', pid: 5120, id: 'robrun', known: true, inList: true },
      { name: 'Discord', windowTitle: 'Discord', exe: 'Discord.exe', path: null, pid: 3310, id: null, known: false, inList: false },
      { name: 'Steam', windowTitle: 'Steam', exe: 'steam.exe', path: null, pid: 1204, id: null, known: false, inList: false }
    ],
    fitting() {
      const monitor = this.monitors[0];
      return {
        available: true,
        monitorId: monitor.id,
        monitorName: monitor.name,
        panel: true,
        aspect: '16:9',
        native: { width: 1920, height: 1080 },
        nativeRes: '1920×1080',
        base: { width: 1440, height: 1080 },
        baseRes: '1440x1080',
        scaleX: 1.3333333,
        scaleY: 1,
        exactHeight: true,
        integer: false,
        note: '4:3 ложится ровно по высоте (1440×1080) — по вертикали нет интерполяции'
      };
    },
    settings() {
      let saved = null;
      try {
        saved = JSON.parse(localStorage.getItem('grtv.mock') || 'null');
      } catch {
        saved = null;
      }
      return Object.assign(JSON.parse(JSON.stringify(GS.defaults)), saved || {});
    },
    persist(settings) {
      try {
        localStorage.setItem('grtv.mock', JSON.stringify(settings));
      } catch {
        /* приватный режим — не критично */
      }
    },
    snapshot() {
      return {
        settings: this.settings(),
        monitors: this.monitors.map((monitor) => ({ ...monitor })),
        stretched: this.stretched,
        method: this.method,
        lastApply: { ok: this.stretched, method: this.method || 'panel', code: 0, detail: 'gpu=87;panel=ok', at: Date.now() },
        fitting: this.fitting(),
        saturation: (() => {
          const settings = this.settings();
          if (settings.saturationScope !== 'game') return settings.saturationAll;
          const game = settings.games.find((item) => item.id === settings.activeGameId);
          return game && typeof game.saturation === 'number' ? game.saturation : 100;
        })(),
        colorOk: true,
        runningApps: this.runningApps,
        foreground: this.foreground,
        version: '1.1.3',
        platform: 'win32',
        info: {
          version: '1.1.3',
          electron: '45.8.2 (preview)',
          osVersion: 'Windows 11 24H2',
          packaged: false,
          dataPath: '%APPDATA%\\grtvSprain'
        }
      };
    }
  };

  const mockHandlers = {
    'app:state': () => mock.snapshot(),
    'settings:patch': (patch) => {
      mock.persist(Object.assign(mock.settings(), patch || {}));
      return mock.snapshot();
    },
    'games:select': (id) => {
      const settings = mock.settings();
      settings.activeGameId = id;
      mock.persist(settings);
      return mock.snapshot();
    },
    'games:add': (game) => {
      const settings = mock.settings();
      settings.games = settings.games.filter((item) => item.id !== game.id).concat([{ ...game, enabled: true, hotkey: null }]);
      settings.activeGameId = game.id;
      mock.persist(settings);
      return mock.snapshot();
    },
    'games:remove': (id) => {
      const settings = mock.settings();
      settings.games = settings.games.filter((item) => item.id !== id);
      if (settings.activeGameId === id) settings.activeGameId = (settings.games[0] || {}).id || null;
      mock.persist(settings);
      return mock.snapshot();
    },
    'games:running': () => mock.runningApps.filter((app) => app.known),
    'games:running-apps': () => mock.runningApps,
    'games:detect': () => ({
      found: [
        { id: 'cs2', name: 'Counter-Strike 2', exe: ['cs2.exe'], path: 'D:\\Steam\\steamapps\\common\\Counter-Strike Global Offensive\\game\\bin\\win64\\cs2.exe', known: true, source: 'steam', letters: 'CS', accent: 'violet', base: '1280x960' },
        { id: 'robrun', name: 'RobRun', exe: ['RobRun.exe'], path: 'C:\\Games\\RobRun\\RobRun.exe', known: true, source: 'registry', letters: 'RR', accent: 'orange', base: '1280x960' },
        { id: 'dota2', name: 'Dota 2', exe: ['dota2.exe'], path: 'D:\\Steam\\steamapps\\common\\dota 2 beta\\game\\bin\\win64\\dota2.exe', known: true, source: 'steam', letters: 'D2', accent: 'violet', base: '1280x960' },
        { id: 'found-valorant', name: 'VALORANT', exe: ['VALORANT-Win64-Shipping.exe'], path: 'C:\\Riot Games\\VALORANT\\live\\ShooterGame\\Binaries\\Win64\\VALORANT-Win64-Shipping.exe', known: false, source: 'registry', letters: 'VA', accent: 'orange', base: null }
      ],
      stats: { steam: 2, epic: 0, registry: 2, total: 4, platform: 'win32' }
    }),
    'games:pick-exe': () => ({ name: 'RobRun', exe: 'RobRun.exe', path: 'C:\\Games\\RobRun\\RobRun.exe', id: 'custom-robrun', letters: 'RR', accent: 'orange', base: '1280x960', custom: true }),
    'stretch:set': (on) => {
      mock.stretched = !!on;
      const desktop = mock.settings().stretchDesktop !== false;
      mock.method = on ? (desktop ? 'mode-gpu' : 'panel') : null;
      mock.monitors = mock.monitors.map((monitor) => ({ ...monitor, scaling: on ? 'stretch' : 'aspectratio' }));
      setTimeout(() => emitLocal('engine:state', mock.snapshot()), 30);
      return { ok: true, stretched: mock.stretched, monitors: mock.monitors, method: mock.method };
    },
    'stretch:toggle': () => mockHandlers['stretch:set'](!mock.stretched),
    'stretch:preview': async () => {
      await mockHandlers['stretch:set'](true);
      await new Promise((resolve) => setTimeout(resolve, 400));
      await mockHandlers['stretch:set'](false);
      return { ok: true, stretched: false, method: 'panel' };
    },
    'stretch:reset': () => mockHandlers['stretch:set'](false),
    'hotkey:set': ({ accelerator, gameId }) => {
      const settings = mock.settings();
      if (gameId) {
        settings.games = settings.games.map((game) => (game.id === gameId ? { ...game, hotkey: accelerator } : game));
      } else {
        settings.hotkey = accelerator;
      }
      mock.persist(settings);
      setTimeout(() => emitLocal('engine:state', mock.snapshot()), 10);
      return { ok: true, accelerator };
    },
    'display:list': () => mock.monitors,
    'system:open-data': () => true,
    'system:reset': () => {
      try {
        localStorage.removeItem('grtv.mock');
      } catch {
        /* пусто */
      }
      mock.stretched = false;
      return mock.snapshot();
    },
    'app:info': () => mock.snapshot().info,
    'app:check-update': () => ({ ok: true, latest: '1.1.3', hasUpdate: false }),
    'app:open-external': () => true,
    'window:action': () => true
  };

  const call = async (channel, payload) => {
    if (hasBridge) return window.grtv.invoke(channel, payload);
    const handler = mockHandlers[channel];
    if (!handler) throw new Error('нет обработчика ' + channel);
    await new Promise((resolve) => setTimeout(resolve, 50));
    return handler(payload);
  };

  GS.api = {
    hasBridge,
    call,
    platform: hasBridge ? window.grtv.platform : 'browser',
    versions: hasBridge ? window.grtv.versions : {},
    on(channel, cb) {
      if (hasBridge) return window.grtv.on(channel, cb);
      if (!listeners.has(channel)) listeners.set(channel, []);
      listeners.get(channel).push(cb);
      return () => {
        listeners.set(
          channel,
          (listeners.get(channel) || []).filter((fn) => fn !== cb)
        );
      };
    },
    state: () => call('app:state'),
    patch: (patch) => call('settings:patch', patch),
    selectGame: (id) => call('games:select', id),
    addGame: (game) => call('games:add', game),
    removeGame: (id) => call('games:remove', id),
    runningGames: () => call('games:running'),
    runningApps: (fresh) => call('games:running-apps', { fresh: !!fresh }),
    detectGames: () => call('games:detect'),
    pickExe: () => call('games:pick-exe'),
    stretch: (on) => call('stretch:set', on),
    toggle: () => call('stretch:toggle'),
    preview: () => call('stretch:preview'),
    resetStretch: () => call('stretch:reset'),
    listDisplays: () => call('display:list'),
    setHotkey: (accelerator, gameId) => call('hotkey:set', { accelerator, gameId: gameId || null }),
    openData: () => call('system:open-data'),
    resetAll: () => call('system:reset'),
    info: () => call('app:info'),
    checkUpdate: () => call('app:check-update'),
    openExternal: (url) => call('app:open-external', url),
    windowAction: (action) => call('window:action', action),
    mock
  };
})();
