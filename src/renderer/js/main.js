/* Точка входа интерфейса: связывает движок, состояние и страницы. */
(function () {
  const GS = (window.GS = window.GS || {});
  const { $, $$, esc, toast, renderKeys, sleep } = GS.ui;

  const views = GS.views;

  const mergeState = (snapshot) => {
    if (!snapshot) return;
    if (snapshot.settings) GS.state.settings = Object.assign({}, GS.defaults, snapshot.settings);
    if (snapshot.monitors) GS.state.monitors = snapshot.monitors;
    if (Array.isArray(snapshot.running)) GS.state.running = snapshot.running;
    if (snapshot.foreground) GS.state.foreground = snapshot.foreground;
    if (typeof snapshot.stretched === 'boolean') GS.state.stretched = snapshot.stretched;
    if (snapshot.version) GS.state.version = snapshot.version;
    if (snapshot.platform) GS.state.platform = snapshot.platform;
    if (snapshot.info) GS.state.info = snapshot.info;
    GS.state.lastError = snapshot.lastError || null;
  };

  const applyTheme = () => {
    const s = GS.state.settings;
    document.documentElement.dataset.theme = s.theme || 'nebula';
    document.body.classList.toggle('no-motion', s.animations === false);
  };

  const repaint = (snapshot) => {
    if (snapshot) mergeState(snapshot);
    applyTheme();
    views.renderAll();
  };

  /* ─────────── Действия ─────────── */
  const actions = (GS.actions = {
    async refresh() {
      const snapshot = await GS.api.state();
      repaint(snapshot);
      return snapshot;
    },

    async refreshRunning() {
      try {
        const running = await GS.api.runningGames();
        GS.state.running = running || [];
        views.renderProcs();
        $('#procBadge') && ($('#procBadge').textContent = GS.state.running.length ? `${GS.state.running.length} в работе` : 'процессы');
      } catch (error) {
        GS.state.running = [];
        views.renderProcs();
      }
    },

    async patchLocal(patch) {
      GS.state.settings = Object.assign({}, GS.state.settings, patch);
      applyTheme();
      views.renderAll();
      try {
        const snapshot = await GS.api.patch(patch);
        repaint(snapshot);
      } catch (error) {
        toast('Не удалось сохранить настройку: ' + error.message, 'err');
      }
    },

    setSetting(key, value) {
      return actions.patchLocal({ [key]: value });
    },

    setTheme(theme) {
      return actions.patchLocal({ theme });
    },

    setQuality(quality) {
      return actions.patchLocal({ quality });
    },

    setBaseRes(baseRes) {
      return actions.patchLocal({ baseRes });
    },

    setDisplay(displayId) {
      return actions.patchLocal({ displayId });
    },

    async selectGame(id) {
      const snapshot = await GS.api.selectGame(id);
      repaint(snapshot);
      const game = GS.helpers.game(id);
      if (game) toast(`Активная игра — ${game.name}`, 'ok', 1800);
    },

    async toggleGame(id, enabled) {
      const games = GS.state.settings.games.map((game) => (game.id === id ? Object.assign({}, game, { enabled }) : game));
      return actions.patchLocal({ games });
    },

    async toggleStretch(force) {
      const power = $('#powerBtn');
      const next = typeof force === 'boolean' ? force : !GS.state.stretched;
      GS.state.stretched = next;
      if (power) power.setAttribute('aria-pressed', next ? 'true' : 'false');
      views.renderEngine();
      views.renderHero();
      $('#preview')?.classList.add('is-sweeping');
      setTimeout(() => $('#preview')?.classList.remove('is-sweeping'), 780);
      try {
        const result = await GS.api.stretch(next);
        if (result && result.ok === false) {
          GS.state.stretched = !next;
          GS.state.lastError = result.error || 'Движок не смог переключить режим';
          repaint();
          toast(GS.state.lastError, 'err', 3800);
          return;
        }
        repaint(result);
      } catch (error) {
        GS.state.stretched = !next;
        repaint();
        toast('Ошибка движка: ' + error.message, 'err', 3800);
      }
    },

    async resetStretch() {
      try {
        const result = await GS.api.resetStretch();
        repaint(result);
        toast('Режим дисплея сброшен', 'ok');
      } catch (error) {
        toast('Не удалось сбросить: ' + error.message, 'err');
      }
    },

    async useProcess(proc) {
      const known = GS.state.settings.games.find((game) =>
        (game.exe || []).some((e) => e.toLowerCase() === String(proc.exe).toLowerCase())
      );
      if (known) {
        await actions.selectGame(known.id);
        if (!known.enabled) await actions.toggleGame(known.id, true);
        return;
      }
      await actions.addGame({
        id: 'custom-' + String(proc.exe).toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        name: proc.name || GS.ui.shortExe(proc.exe),
        exe: [proc.exe],
        letters: String(proc.name || proc.exe).slice(0, 2).toUpperCase(),
        accent: 'orange',
        base: GS.state.settings.baseRes,
        custom: true,
        path: proc.path || null
      });
    },

    async addGame(game) {
      const snapshot = await GS.api.addGame(game);
      repaint(snapshot);
      toast(`Игра «${game.name}» добавлена`, 'ok');
    },

    async pickGame() {
      try {
        const picked = await GS.api.pickExe();
        if (!picked) return;
        await actions.addGame(picked);
      } catch (error) {
        toast('Не удалось добавить игру: ' + error.message, 'err');
      }
    },

    async detectGames() {
      await actions.refreshRunning();
      const running = GS.state.running || [];
      if (!running.length) {
        toast('Запущенных игр не видно — стартуйте игру и попробуйте снова', 'warn', 3200);
        return;
      }
      toast(`Найдено процессов: ${running.length}`, 'ok', 2000);
    },

    async recordBind(gameId) {
      if (views.ui.recording) return;
      views.ui.recording = true;
      views.renderBinds();
      const isMain = !gameId;
      const hint = isMain ? 'Жду комбинацию для главного бинда…' : 'Жду комбинацию для игры…';
      toast(hint, 'info', 2200);

      GS.hotkey.capture({
        onPreview: (acc) => {
          const host = isMain ? $('#mainKeys') : null;
          if (host) renderKeys(host, acc);
        },
        onDone: async (acc) => {
          views.ui.recording = false;
          if (!acc) {
            views.renderBinds();
            toast('Запись бинда отменена', 'info', 1800);
            return;
          }
          const check = GS.hotkey.validate(acc);
          if (!check.ok) {
            views.renderBinds();
            toast(check.error, 'err', 3200);
            return;
          }
          try {
            const result = await GS.api.setHotkey(acc, gameId || null);
            if (result && result.ok === false) {
              views.renderBinds();
              toast(result.error || 'Клавиша занята другой программой', 'err', 3600);
              return;
            }
            if (isMain) {
              await actions.patchLocal({ hotkey: acc });
            } else {
              const games = GS.state.settings.games.map((game) =>
                game.id === gameId ? Object.assign({}, game, { hotkey: acc }) : game
              );
              await actions.patchLocal({ games });
            }
            toast(`Бинд сохранён: ${acc.replace('CommandOrControl', 'Ctrl')}`, 'ok');
          } catch (error) {
            views.renderBinds();
            toast('Не удалось назначить бинд: ' + error.message, 'err', 3400);
          }
        }
      });
    },

    removeGame(id) {
      const game = GS.helpers.game(id);
      if (!game) return;
      GS.ui.modal({
        title: 'Удалить игру?',
        body: `<p>«<strong>${GS.ui.esc(game.name)}</strong>» пропадёт из списка вместе со своим биндом. Остальные профили не изменятся.</p>`,
        actions: [
          { label: 'Отмена' },
          {
            label: 'Удалить',
            kind: 'danger',
            onClick: async () => {
              const snapshot = await GS.api.removeGame(id);
              repaint(snapshot);
              toast('Игра удалена', 'ok');
            }
          }
        ]
      });
    },

    recordGameBind(gameId) {
      return actions.recordBind(gameId);
    },

    async clearBind() {
      const games = GS.state.settings.games.map((game) => Object.assign({}, game, { hotkey: null }));
      await actions.patchLocal({ games, hotkey: 'F8' });
      toast('Бинды сброшены к F8', 'ok');
    },

    async openData() {
      await GS.api.openData();
      toast('Профили открыты в проводнике', 'ok');
    },

    async resetAll() {
      GS.ui.modal({
        title: 'Сбросить всё?',
        body: '<p>Настройки, профили игр и бинды вернутся к значениям по умолчанию. Режим дисплея будет восстановлен.</p>',
        actions: [
          { label: 'Отмена' },
          {
            label: 'Сбросить',
            kind: 'danger',
            onClick: async () => {
              const snapshot = await GS.api.resetAll();
              repaint(snapshot);
              toast('Всё сброшено', 'ok');
            }
          }
        ]
      });
    },

    async checkUpdate() {
      try {
        const result = await GS.api.checkUpdate();
        if (result && result.hasUpdate) toast(`Доступна версия ${result.latest}`, 'warn', 4000);
        else toast(`Установлена последняя версия ${GS.state.version}`, 'ok', 2600);
      } catch (error) {
        toast('Не удалось проверить обновления', 'warn', 2600);
      }
    }
  });

  /* ─────────── Привязка статических элементов ─────────── */
  const bindStatic = () => {
    $('#powerBtn').addEventListener('click', () => actions.toggleStretch());
    $('#heroBind').addEventListener('click', () => {
      views.setPage('binds');
      actions.recordBind(null);
    });
    $('#heroGame').addEventListener('click', () => views.setPage('games'));
    $('#btnOpenGames').addEventListener('click', () => views.setPage('games'));
    $('#btnTestStretch').addEventListener('click', async () => {
      if (GS.state.stretched) {
        toast('Растяг уже включён — выключите биндом, чтобы сравнить', 'info', 2600);
        return;
      }
      toast('Включаю растяг на 2 секунды…', 'info', 2000);
      await actions.toggleStretch(true);
      await GS.ui.sleep(2000);
      await actions.toggleStretch(false);
      toast('Если картинка на секунду растянулась — движок работает', 'ok', 3200);
    });
    $('#btnAddGame').addEventListener('click', () => actions.pickGame());
    $('#btnDetect').addEventListener('click', () => actions.detectGames());
    $('#btnRecordBind').addEventListener('click', () => actions.recordBind(null));
    $('#btnClearBind').addEventListener('click', () => actions.clearBind());
    $('#btnResetStretch').addEventListener('click', () => actions.resetStretch());
    $('#btnOpenData').addEventListener('click', () => actions.openData());
    $('#btnResetAll').addEventListener('click', () => actions.resetAll());
    $('#btnCheckUpdate').addEventListener('click', () => actions.checkUpdate());

    const linkRepo = $('#linkRepo');
    if (linkRepo) {
      linkRepo.addEventListener('click', async (event) => {
        if (!GS.api.hasBridge) return;
        event.preventDefault();
        try {
          await GS.api.call('app:open-external', linkRepo.href);
        } catch {
          /* внешний браузер не открылся — остаётся обычная ссылка */
        }
      });
    }

    $('#btnMin')?.addEventListener('click', () => GS.api.windowAction('minimize'));
    $('#btnClose')?.addEventListener('click', () => GS.api.windowAction('close'));

    // Горячие клавиши внутри окна
    window.addEventListener('keydown', (event) => {
      const tag = (event.target && event.target.tagName) || '';
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes(tag)) return;
      if (event.key === ' ' && !event.ctrlKey) {
        event.preventDefault();
        actions.toggleStretch();
      }
      if (event.ctrlKey && event.key.toLowerCase() === 'r') {
        event.preventDefault();
        actions.refreshRunning();
      }
    });
  };

  /* ─────────── События движка ─────────── */
  const bindEngineEvents = () => {
    GS.api.on('engine:state', (snapshot) => {
      repaint(snapshot);
    });
    GS.api.on('engine:toggle', (payload) => {
      if (typeof payload?.stretched === 'boolean') {
        GS.state.stretched = payload.stretched;
        repaint();
      }
    });
    GS.api.on('engine:error', (payload) => {
      GS.state.lastError = payload?.error || 'Ошибка движка';
      views.renderEngine();
      toast(GS.state.lastError, 'err', 4000);
    });
    GS.api.on('engine:foreground', (payload) => {
      GS.state.foreground = payload || {};
      views.renderHero();
    });
  };

  /* ─────────── Запуск ─────────── */
  const boot = async () => {
    views.init();
    bindStatic();
    bindEngineEvents();

    try {
      const [snapshot, info] = await Promise.all([GS.api.state(), GS.api.info().catch(() => null)]);
      mergeState(snapshot);
      if (info) GS.state.info = info;
      if (GS.state.version == null && info) GS.state.version = info.version;
    } catch (error) {
      toast('Движок не ответил: ' + error.message, 'err', 4000);
    }

    repaint();
    await sleep(30);
    views.moveGlider();
    actions.refreshRunning().catch(() => {});

    // Периодический опрос: запущенные процессы и состояние дисплеев
    setInterval(() => actions.refreshRunning().catch(() => {}), 6000);
    setInterval(async () => {
      try {
        const snapshot = await GS.api.state();
        if (snapshot && snapshot.stretched !== GS.state.stretched) repaint(snapshot);
      } catch {
        /* движок занят — не мешаем */
      }
    }, 4000);
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
