/* Мост «интерфейс ↔ движок». В Electron работает через preload-IPC,
   в браузере (скриншоты, отладка вёрстки) — на встроенной заглушке. */
(function () {
  const GS = (window.GS = window.GS || {});
  const hasBridge = typeof window !== 'undefined' && !!window.grtv;
  const listeners = new Map();

  const emitLocal = (channel, payload) => {
    (listeners.get(channel) || []).forEach((cb) => {
      try {
        cb(payload);
      } catch (e) {
        console.error('listener', channel, e);
      }
    });
  };

  /* ─────────── Заглушка для браузера ─────────── */
  const MOCK_MONITORS = [
    {
      id: 'mock-1',
      gdi: '\\\\.\\DISPLAY1',
      name: 'Odyssey G5 27"',
      width: 1920,
      height: 1080,
      refresh: 144,
      scaling: 'aspectratio',
      primary: true
    },
    {
      id: 'mock-2',
      gdi: '\\\\.\\DISPLAY2',
      name: 'DELL P2419H',
      width: 1920,
      height: 1080,
      refresh: 60,
      scaling: 'identity',
      primary: false
    }
  ];

  const mock = {
    stretched: false,
    monitors: MOCK_MONITORS.map((m) => ({ ...m })),
    foreground: { process: 'cs2.exe', title: 'Counter-Strike 2' },
    running: [
      { name: 'Counter-Strike 2', exe: 'cs2.exe', path: 'C:\\Games\\Counter-Strike 2\\cs2.exe' },
      { name: 'Dota 2', exe: 'dota2.exe', path: 'C:\\Games\\Dota 2\\dota2.exe' }
    ],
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
    applyScaling() {
      this.monitors = this.monitors.map((m) =>
        m.primary ? { ...m, scaling: this.stretched ? 'stretch' : 'aspectratio' } : m
      );
    },
    snapshot() {
      return {
        settings: this.settings(),
        monitors: this.monitors.map((m) => ({ ...m })),
        stretched: this.stretched,
        foreground: this.foreground,
        running: this.running,
        version: '1.0.0',
        platform: 'win32',
        engine: 'preview',
        packaged: false
      };
    }
  };

  const mockHandlers = {
    'app:state': () => mock.snapshot(),
    'settings:patch': (patch) => {
      const next = Object.assign(mock.settings(), patch || {});
      mock.persist(next);
      return mock.snapshot();
    },
    'games:select': (id) => {
      const s = mock.settings();
      s.activeGameId = id;
      mock.persist(s);
      return mock.snapshot();
    },
    'games:add': (game) => {
      const s = mock.settings();
      s.games = s.games.filter((g) => g.id !== game.id).concat([{ ...game, enabled: true, hotkey: null }]);
      s.activeGameId = game.id;
      mock.persist(s);
      return mock.snapshot();
    },
    'games:remove': (id) => {
      const s = mock.settings();
      s.games = s.games.filter((g) => g.id !== id);
      if (s.activeGameId === id) s.activeGameId = (s.games[0] || {}).id || null;
      mock.persist(s);
      return mock.snapshot();
    },
    'games:running': () => mock.running,
    'games:pick-exe': () => ({ name: 'Rust', exe: 'RustClient.exe', path: 'C:\\Games\\Rust\\RustClient.exe', id: 'custom-rust' }),
    'stretch:set': (on) => {
      mock.stretched = !!on;
      mock.applyScaling();
      setTimeout(() => emitLocal('engine:state', mock.snapshot()), 30);
      return { ok: true, stretched: mock.stretched, monitors: mock.monitors };
    },
    'stretch:toggle': () => mockHandlers['stretch:set'](!mock.stretched),
    'stretch:reset': () => mockHandlers['stretch:set'](false),
    'hotkey:set': ({ accelerator }) => ({ ok: true, accelerator }),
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
    'app:info': () => ({
      version: '1.0.0',
      electron: '45.8.2 (preview)',
      chrome: '158',
      platform: 'win32',
      osVersion: 'Windows 11 24H2',
      packaged: false,
      dataPath: '%APPDATA%\\grtvSprain'
    }),
    'app:check-update': () => ({ ok: true, latest: '1.0.0', hasUpdate: false }),
    'window:action': () => true
  };

  const call = async (channel, payload) => {
    if (hasBridge) return window.grtv.invoke(channel, payload);
    const fn = mockHandlers[channel];
    if (!fn) throw new Error('нет обработчика ' + channel);
    await new Promise((r) => setTimeout(r, 60));
    return fn(payload);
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
          (listeners.get(channel) || []).filter((f) => f !== cb)
        );
      };
    },
    state: () => call('app:state'),
    patch: (patch) => call('settings:patch', patch),
    selectGame: (id) => call('games:select', id),
    addGame: (game) => call('games:add', game),
    removeGame: (id) => call('games:remove', id),
    runningGames: () => call('games:running'),
    pickExe: () => call('games:pick-exe'),
    stretch: (on) => call('stretch:set', on),
    toggle: () => call('stretch:toggle'),
    resetStretch: () => call('stretch:reset'),
    listDisplays: () => call('display:list'),
    setHotkey: (accelerator, gameId) => call('hotkey:set', { accelerator, gameId: gameId || null }),
    openData: () => call('system:open-data'),
    resetAll: () => call('system:reset'),
    info: () => call('app:info'),
    checkUpdate: () => call('app:check-update'),
    windowAction: (action) => call('window:action', action),
    mock
  };
})();
