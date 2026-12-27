/* Запуск интерфейса: подписки, навигация, биндинги, темы. */
(function () {
  const GS = (window.GS = window.GS || {});
  const $ = (id) => document.getElementById(id);
  const api = GS.api;

  const PAGES = ['stretch', 'games', 'binds', 'quality', 'settings', 'about'];
  let booted = false;

  const applySnapshot = (snap) => {
    if (!snap) return;
    const local = {
      query: GS.state.query,
      filter: GS.state.filter,
      detected: GS.state.detected,
      recording: GS.state.recording,
      busy: GS.state.busy
    };
    Object.assign(GS.state, snap, local);
    GS.state.settings = Object.assign({}, GS.defaults, snap.settings || {});
    if (snap.monitors) GS.state.monitors = snap.monitors;
    if (snap.runningApps) GS.state.runningApps = snap.runningApps;
    if (!GS.state.detected) GS.state.detected = null;
  };

  const refresh = () => GS.views.render();

  const applyMotion = () => {
    document.body.classList.toggle('no-motion', !GS.state.settings.animations);
  };

  const applyCollapsed = () => {
    document.body.classList.toggle('nav-collapsed', !!GS.state.settings.sidebarCollapsed);
    requestAnimationFrame(() => {
      const active = document.querySelector('.nav-item.is-active');
      if (active) GS.ui.moveGlider(active);
    });
  };

  const applyTheme = (theme) => {
    document.documentElement.dataset.theme = theme;
    GS.state.settings.theme = theme;
    document.body.classList.add('theme-switching');
    clearTimeout(applyTheme.timer);
    applyTheme.timer = setTimeout(() => document.body.classList.remove('theme-switching'), 480);
    document.querySelectorAll('#themePicker .theme').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.theme === theme);
    });
  };

  /* ─────────── Страницы ─────────── */
  const setPage = (name, silent) => {
    if (!PAGES.includes(name)) name = 'stretch';
    const current = document.body.dataset.page || 'stretch';
    const back = PAGES.indexOf(name) < PAGES.indexOf(current);
    document.querySelectorAll('.page').forEach((section) => {
      const isCurrent = section.dataset.page === name;
      section.classList.toggle('is-active', isCurrent);
      section.classList.toggle('is-back', isCurrent && back);
    });
    document.body.dataset.page = name;
    document.querySelectorAll('.nav-item').forEach((btn) => {
      const isCurrent = btn.dataset.page === name;
      btn.classList.toggle('is-active', isCurrent);
      if (isCurrent) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });
    const active = document.querySelector('.nav-item.is-active');
    if (active) GS.ui.moveGlider(active);
    $('content').scrollTop = 0;
    if (!silent) history.replaceState(null, '', `?page=${name}`);

    if (name === 'games') refreshRunning();
    if (name === 'about') refreshInfo();
  };

  const refreshInfo = async () => {
    try {
      const info = await api.info();
      if (info && info.version) {
        GS.state.info = info;
        GS.views.renderAbout();
      }
    } catch {
      /* оффлайн — не критично */
    }
  };

  /* ─────────── Данные ─────────── */
  const refreshRunning = async (quiet) => {
    try {
      const apps = await api.runningApps(!quiet);
      GS.state.runningApps = Array.isArray(apps) ? apps : [];
      GS.views.renderProcList();
      GS.views.renderGamesPage();
      if (!quiet) GS.ui.toast(`Запущено окон: ${GS.state.runningApps.length}`, 'info');
    } catch (error) {
      if (!quiet) GS.ui.toast(`Не удалось прочитать процессы: ${error.message}`, 'warn');
    }
  };

  const detectGames = async () => {
    const btn = $('btnDetect');
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Ищу…';
    }
    try {
      const result = await api.detectGames();
      GS.state.detected = result || { found: [], stats: {} };
      GS.views.renderGamesPage();
      const found = (GS.state.detected.found || []).length;
      GS.ui.toast(found ? `Нашёл ${found} игр — нажмите на чип, чтобы добавить` : 'Игры не найдены: проверьте папки Steam/Epic', found ? 'ok' : 'warn');
    } catch (error) {
      GS.ui.toast(`Поиск не удался: ${error.message}`, 'err');
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Найти игры';
      }
    }
  };

  /* Фоновый автопоиск: игры находятся сами, без нажатия «Найти игры». */
  const autoDetect = async () => {
    try {
      const result = await api.detectGames();
      if (result && Array.isArray(result.found) && result.found.length) {
        GS.state.detected = result;
        GS.views.renderGamesPage();
      }
    } catch {
      /* нет доступа к реестру — не беда, есть ручное добавление */
    }
  };

  const addFromExe = async ({ exe, name, path, id, base }) => {
    const game = {
      id: id || 'custom-' + String(exe || name).toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      name: name || String(exe || '').replace(/\.exe$/i, ''),
      exe: [exe],
      path: path || null,
      letters: (name || exe || '?').slice(0, 2).toUpperCase(),
      accent: 'orange',
      base: base || null,
      custom: true,
      enabled: true,
      hotkey: null
    };
    try {
      const snap = await api.addGame(game);
      applySnapshot(snap);
      refresh();
      GS.ui.toast(`«${game.name}» в списке игр`, 'ok');
    } catch (error) {
      GS.ui.toast(`Не удалось добавить: ${error.message}`, 'err');
    }
  };

  const selectGame = async (id) => {
    try {
      const snap = await api.selectGame(id);
      applySnapshot(snap);
      refresh();
      const game = GS.helpers.game(id);
      if (game) GS.ui.toast(`Активная игра: ${game.name}`, 'ok');
    } catch (error) {
      GS.ui.toast(`Не удалось выбрать игру: ${error.message}`, 'err');
    }
  };

  const toggleGame = async (id, enabled) => {
    const games = GS.state.settings.games.map((game) => (game.id === id ? Object.assign({}, game, { enabled }) : game));
    try {
      const snap = await api.patch({ games });
      applySnapshot(snap);
      refresh();
    } catch (error) {
      GS.ui.toast(`Не удалось сохранить: ${error.message}`, 'err');
    }
  };

  const removeGame = async (id) => {
    try {
      const snap = await api.removeGame(id);
      applySnapshot(snap);
      refresh();
      GS.ui.toast('Игра убрана из списка', 'info');
    } catch (error) {
      GS.ui.toast(`Не удалось убрать: ${error.message}`, 'err');
    }
  };

  const patch = async (payload) => {
    try {
      const snap = await api.patch(payload);
      applySnapshot(snap);
      applyMotion();
      applyCollapsed();
      refresh();
    } catch (error) {
      GS.ui.toast(`Настройка не сохранилась: ${error.message}`, 'err');
    }
  };

  /* ─────────── Растяг ─────────── */
  const pulse = () => {
    document.body.classList.remove('is-toggling');
    void document.body.offsetWidth;
    document.body.classList.add('is-toggling');
    clearTimeout(pulse.timer);
    pulse.timer = setTimeout(() => document.body.classList.remove('is-toggling'), 760);
  };

  const setSaturation = (raw) => {
    const value = Math.max(0, Math.min(200, Math.round(Number(raw) || 100)));
    const settings = GS.state.settings;
    if (settings.saturationScope === 'game') {
      const id = settings.activeGameId;
      const games = settings.games.map((game) => (game.id === id ? Object.assign({}, game, { saturation: value }) : game));
      patch({ games });
    } else {
      patch({ saturationAll: value });
    }
  };

  const toggleStretch = async () => {
    if (GS.state.busy) return;
    GS.state.busy = true;
    GS.views.renderTitle();
    try {
      const result = await api.toggle();
      if (result && result.error) throw new Error(result.error);
      GS.state.lastError = null;
      pulse();
      const snap = await api.state();
      applySnapshot(snap);
      refresh();
      const smooth = GS.state.method === 'mode' || GS.state.method === 'mode-gpu';
      GS.ui.toast(
        GS.state.stretched
          ? smooth
            ? 'Растяг включён: 4:3 растянуто на весь экран'
            : 'Растяг включён — сработает, когда игра выйдет в полноэкранном 4:3'
          : 'Растяг выключен, рабочий стол вернулся в обычный режим',
        GS.state.stretched ? 'ok' : 'info'
      );
    } catch (error) {
      GS.state.lastError = error.message;
      GS.ui.toast(error.message, 'err');
      GS.views.renderTitle();
    } finally {
      GS.state.busy = false;
      GS.views.renderTitle();
    }
  };

  const previewStretch = async () => {
    if (GS.state.busy) return;
    GS.state.busy = true;
    $('preview').classList.add('is-sweeping');
    GS.views.renderTitle();
    try {
      const result = await api.preview();
      if (result && result.error) throw new Error(result.error);
      const snap = await api.state();
      applySnapshot(snap);
      refresh();
      GS.ui.toast('Проверка прошла: экран растянулся и вернулся', 'ok');
    } catch (error) {
      GS.ui.toast(error.message, 'err');
    } finally {
      GS.state.busy = false;
      setTimeout(() => $('preview').classList.remove('is-sweeping'), 700);
      GS.views.renderTitle();
    }
  };

  /* ─────────── Запись бинда ─────────── */
  const recordBind = (gameId) => {
    if (GS.state.recording) return;
    GS.state.recording = true;
    const button = $('btnRecordBind');
    const label = gameId ? GS.helpers.game(gameId) : null;
    if (button) {
      button.classList.add('is-recording');
      button.innerHTML = '<span class="rec-dot"></span> Слушаю…';
    }
    GS.views.renderBinds();
    const stop = GS.hotkey.capture({
      onPreview(accelerator) {
        const keys = gameId ? document.querySelector(`[data-bind-game="${gameId}"]`) : $('mainKeys');
        if (keys && keys.previousElementSibling) keys.previousElementSibling.innerHTML = GS.ui.keysHTML(accelerator, 'sm');
        if (!gameId && $('mainKeys')) $('mainKeys').innerHTML = GS.ui.keysHTML(accelerator);
        if (button) button.textContent = GS.ui.labelFor(accelerator);
      },
      async onDone(accelerator) {
        GS.state.recording = false;
        if (button) {
          button.classList.remove('is-recording');
          button.innerHTML = '<span class="rec-dot"></span> Записать бинд';
        }
        if (!accelerator) {
          GS.ui.toast('Запись отменена', 'info');
          GS.views.renderBinds();
          return;
        }
        const check = GS.hotkey.validate(accelerator);
        if (!check.ok) {
          GS.ui.toast(check.error, 'warn');
          GS.views.renderBinds();
          return;
        }
        try {
          const result = await api.setHotkey(accelerator, gameId);
          if (result && result.ok === false) throw new Error(result.error || 'комбинация занята');
          const snap = await api.state();
          applySnapshot(snap);
          refresh();
          GS.ui.toast(
            gameId && label ? `${label.name}: ${GS.ui.labelFor(accelerator)}` : `Бинд сохранён: ${GS.ui.labelFor(accelerator)}`,
            'ok'
          );
        } catch (error) {
          GS.ui.toast(`Бинд не сохранён: ${error.message}`, 'err');
          GS.views.renderBinds();
        }
      }
    });
    // страховка: если запись прервалась кликом вне окна
    GS.state.stopRecording = stop;
  };

  /* ─────────── Действия ─────────── */
  const applyRecommended = async () => {
    const fitting = GS.helpers.fitting();
    if (!fitting || !fitting.available) {
      GS.ui.toast('Нет данных о дисплее — нажмите «Проверить режимы»', 'warn');
      return;
    }
    const games = GS.state.settings.games.map((game) =>
      fitting.baseRes ? Object.assign({}, game, { base: fitting.baseRes }) : game
    );
    await patch({ baseMode: 'auto', baseRes: fitting.baseRes, games });
    GS.ui.toast(`Разрешение игры: ${fitting.baseRes.replace('x', '×')}`, 'ok');
  };

  const scanModes = async () => {
    const btn = $('btnScanModes');
    if (btn) btn.disabled = true;
    try {
      const monitors = await api.listDisplays();
      GS.state.monitors = Array.isArray(monitors) ? monitors : [];
      const snap = await api.state();
      applySnapshot(snap);
      refresh();
      const panel = (GS.state.monitors || []).find((monitor) => monitor.internalPanel);
      GS.ui.toast(
        panel
          ? `Найдено ${GS.state.monitors.length} дисплеев · режим панели: ${panel.scaling || 'неизвестен'}`
          : `Найдено ${GS.state.monitors.length} дисплеев`,
        'ok'
      );
    } catch (error) {
      GS.ui.toast(`Не удалось прочитать режимы: ${error.message}`, 'err');
    } finally {
      if (btn) btn.disabled = false;
    }
  };

  const checkUpdate = async () => {
    try {
      const result = await api.checkUpdate();
      GS.ui.toast(result && result.hasUpdate ? `Есть версия ${result.latest}` : 'Установлена последняя версия', 'ok');
    } catch (error) {
      GS.ui.toast(`Проверка не удалась: ${error.message}`, 'warn');
    }
  };

  /* ─────────── Слушатели ─────────── */
  const bindStatic = () => {
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => setPage(btn.dataset.page));
    });

    $('btnCollapse').addEventListener('click', () => {
      const next = !document.body.classList.contains('nav-collapsed');
      document.body.classList.toggle('nav-collapsed', next);
      GS.state.settings.sidebarCollapsed = next;
      patch({ sidebarCollapsed: next });
    });

    $('btnMin').addEventListener('click', () => api.windowAction('minimize'));
    $('btnClose').addEventListener('click', () => api.windowAction('close'));

    $('heroGame').addEventListener('click', () => setPage('games'));
    $('btnOpenGames').addEventListener('click', () => setPage('games'));
    $('heroBind').addEventListener('click', () => {
      setPage('binds');
      setTimeout(() => recordBind(null), 260);
    });

    $('powerBtn').addEventListener('click', (event) => {
      const power = event.currentTarget;
      power.classList.remove('power--pulse');
      void power.offsetWidth;
      power.classList.add('power--pulse');
      toggleStretch();
    });

    $('stretchScope').addEventListener('click', (event) => {
      const btn = event.target.closest('button');
      if (!btn) return;
      patch({ stretchScope: btn.dataset.v });
      GS.ui.toast(btn.dataset.v === 'all' ? 'Растяг работает во всех играх' : 'Растяг только для выбранной игры', 'info');
    });

    $('satScope').addEventListener('click', (event) => {
      const btn = event.target.closest('button');
      if (!btn) return;
      patch({ saturationScope: btn.dataset.v });
    });

    $('satRange').addEventListener('input', (event) => {
      const value = Number(event.target.value);
      event.target.style.setProperty('--fill', `${(value / 200) * 100}%`);
      const label = $('satValue');
      if (label) label.textContent = `${value}%`;
      const badge = $('satBadge');
      if (badge) {
        badge.textContent = value === 100 ? 'как есть' : `${value > 100 ? '+' : ''}${value - 100}%`;
        badge.classList.toggle('tag--accent', value !== 100);
      }
    });
    $('satRange').addEventListener('change', (event) => setSaturation(event.target.value));

    $('stretchWhere').addEventListener('click', (event) => {
      const btn = event.target.closest('button');
      if (!btn) return;
      const desktop = btn.dataset.v === 'desktop';
      GS.state.settings.stretchDesktop = desktop;
      patch({ stretchDesktop: desktop });
      GS.ui.toast(desktop ? 'Растяг будет виден и на рабочем столе' : 'Растяг только внутри игр', 'info');
    });

    $('btnTestStretch').addEventListener('click', previewStretch);
    $('btnRefreshRunning').addEventListener('click', () => refreshRunning(false));
    $('btnDetect').addEventListener('click', detectGames);

    $('btnAddGame').addEventListener('click', async () => {
      try {
        const picked = await api.pickExe();
        if (!picked) return;
        const snap = await api.addGame(Object.assign({ enabled: true, hotkey: null, custom: true }, picked));
        applySnapshot(snap);
        refresh();
        GS.ui.toast(`«${picked.name}» в списке игр`, 'ok');
      } catch (error) {
        GS.ui.toast(`Не удалось добавить игру: ${error.message}`, 'err');
      }
    });

    $('btnRecordBind').addEventListener('click', () => recordBind(null));
    $('btnClearBind').addEventListener('click', async () => {
      try {
        const result = await api.setHotkey('F8', null);
        if (result && result.ok === false) throw new Error(result.error);
        const snap = await api.state();
        applySnapshot(snap);
        refresh();
        GS.ui.toast('Бинд сброшен на F8', 'info');
      } catch (error) {
        GS.ui.toast(`Не удалось сбросить: ${error.message}`, 'err');
      }
    });

    document.querySelectorAll('#qualityCards .qcard').forEach((card) => {
      card.addEventListener('click', () => {
        patch({ quality: card.dataset.quality });
        GS.ui.toast(
          { gpu: 'Резкий GPU-стретч включён', pixel: 'Пиксель-в-пиксель: подбирайте кратное разрешение', aspect: 'Растяг отключён, пропорции сохранены' }[
            card.dataset.quality
          ],
          'info'
        );
      });
    });

    $('btnApplyFit').addEventListener('click', applyRecommended);
    $('btnScanModes').addEventListener('click', scanModes);
    $('btnCheckUpdate').addEventListener('click', checkUpdate);

    $('baseRes').addEventListener('change', (event) => {
      patch({ baseMode: 'manual', baseRes: event.target.value });
    });

    document.querySelectorAll('[data-setting]').forEach((input) => {
      input.addEventListener('change', () => {
        const payload = { [input.dataset.setting]: input.checked };
        if (input.dataset.setting === 'animations') document.body.classList.toggle('no-motion', !input.checked);
        patch(payload);
      });
    });

    $('themePicker').addEventListener('click', (event) => {
      const btn = event.target.closest('.theme');
      if (!btn) return;
      applyTheme(btn.dataset.theme);
      patch({ theme: btn.dataset.theme });
    });

    $('displaySelect').addEventListener('change', (event) => {
      patch({ displayId: event.target.value });
    });

    $('gameSearch').addEventListener('input', (event) => {
      GS.state.query = event.target.value.trim().toLowerCase();
      GS.views.renderGamesPage();
    });

    $('gameFilter').addEventListener('click', (event) => {
      const btn = event.target.closest('button');
      if (!btn) return;
      GS.state.filter = btn.dataset.v;
      document.querySelectorAll('#gameFilter button').forEach((item) => item.classList.toggle('is-active', item === btn));
      GS.views.renderGamesPage();
    });

    $('gamesGrid').addEventListener('click', (event) => {
      if (event.target.closest('.switch')) return;
      const del = event.target.closest('[data-game-del]');
      if (del) {
        event.stopPropagation();
        GS.ui.modal({
          title: 'Убрать игру',
          body: `<p>Игра <strong>${escSafe(GS.helpers.game(del.dataset.gameDel)?.name || '')}</strong> исчезнет из списка, но останется на компьютере.</p>`,
          confirm: 'Убрать',
          danger: true,
          onConfirm: () => removeGame(del.dataset.gameDel)
        });
        return;
      }
      const card = event.target.closest('[data-game]');
      if (card) selectGame(card.dataset.game);
    });

    $('gamesGrid').addEventListener('change', (event) => {
      const input = event.target.closest('[data-game-toggle]');
      if (!input) return;
      event.stopPropagation();
      toggleGame(input.dataset.gameToggle, input.checked);
    });

    $('gamesGrid').addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      const card = event.target.closest('[data-game]');
      if (!card) return;
      event.preventDefault();
      selectGame(card.dataset.game);
    });

    const handleRunningClick = (event) => {
      const node = event.target.closest('[data-running-exe]');
      if (!node) return;
      const inList = node.dataset.inList === '1';
      const id = node.dataset.runningId;
      if (inList && id) {
        selectGame(id);
        setPage('stretch');
        return;
      }
      addFromExe({ exe: node.dataset.runningExe, name: node.dataset.runningName, id: id || null });
    };
    $('procList').addEventListener('click', handleRunningClick);
    $('runningList').addEventListener('click', handleRunningClick);

    $('detectedList').addEventListener('click', (event) => {
      const chip = event.target.closest('[data-detected-id]');
      if (!chip) return;
      const id = chip.dataset.detectedId;
      if (chip.dataset.inList === '1') {
        selectGame(id);
        setPage('stretch');
        return;
      }
      addFromExe({
        id,
        exe: chip.dataset.detectedExe,
        name: chip.dataset.detectedName,
        path: chip.dataset.detectedPath,
        base: chip.dataset.detectedBase || null
      });
    });

    $('bindList').addEventListener('click', (event) => {
      const btn = event.target.closest('[data-bind-game]');
      if (btn) recordBind(btn.dataset.bindGame);
    });

    $('btnResetStretch').addEventListener('click', async () => {
      try {
        const result = await api.resetStretch();
        if (result && result.error) throw new Error(result.error);
        const snap = await api.state();
        applySnapshot(snap);
        refresh();
        GS.ui.toast('Режим дисплея возвращён к обычному', 'info');
      } catch (error) {
        GS.ui.toast(`Не удалось сбросить: ${error.message}`, 'err');
      }
    });

    $('btnOpenData').addEventListener('click', () => api.openData());
    $('btnResetAll').addEventListener('click', () => {
      GS.ui.modal({
        title: 'Сбросить все настройки',
        body: '<p>Настройки, профили и бинды вернутся к значениям по умолчанию. Игры, добавленные вручную, тоже исчезнут.</p>',
        confirm: 'Сбросить',
        danger: true,
        onConfirm: async () => {
          try {
            const snap = await api.resetAll();
            applySnapshot(snap);
            applyTheme(GS.state.settings.theme);
            applyCollapsed();
            refresh();
            GS.ui.toast('Настройки сброшены', 'info');
          } catch (error) {
            GS.ui.toast(`Не удалось сбросить: ${error.message}`, 'err');
          }
        }
      });
    });

    $('linkRepo').addEventListener('click', (event) => {
      event.preventDefault();
      api.openExternal('https://github.com/granat0v/GranatovPlayer');
    });

    $('modal').addEventListener('click', (event) => {
      if (event.target.closest('[data-close]')) GS.ui.modal.close();
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !$('modal').hidden) GS.ui.modal.close();
      if ((event.ctrlKey || event.metaKey) && event.code === 'KeyB') {
        event.preventDefault();
        $('btnCollapse').click();
      }
      if ((event.ctrlKey || event.metaKey) && event.code === 'KeyR' && event.shiftKey) {
        event.preventDefault();
        api.windowAction('reload');
      }
    });

    window.addEventListener('resize', () => {
      const active = document.querySelector('.nav-item.is-active');
      if (active) GS.ui.moveGlider(active);
    });
  };

  const escSafe = (value) =>
    String(value == null ? '' : value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

  /* ─────────── Подписки движка ─────────── */
  const subscribe = () => {
    api.on('engine:state', (snap) => {
      applySnapshot(snap);
      refresh();
    });
    api.on('engine:toggle', (payload) => {
      pulse();
      if (payload && 'stretched' in payload) {
        GS.state.stretched = !!payload.stretched;
        if ('method' in payload) GS.state.method = payload.method;
      }
      refresh();
      if (GS.state.stretched) {
        GS.ui.toast('Растяг включён', 'ok');
        GS.ui.flashNumber($('statSharp'));
      }
    });
    api.on('engine:error', (payload) => {
      const message = (payload && payload.error) || 'Windows не дал переключить режим';
      GS.state.lastError = message;
      GS.ui.toast(message, 'err');
      GS.views.renderTitle();
      const diag = $('diagBox');
      if (diag) {
        const row = document.createElement('div');
        row.className = 'diag__row';
        row.innerHTML = `<span>Ошибка</span><b class="diag__bad">${escSafe(message)}</b>`;
        diag.prepend(row);
      }
    });
    api.on('engine:foreground', (payload) => {
      GS.state.foreground = payload || { process: '', title: '' };
      GS.views.renderHero();
      GS.views.renderTitle();
    });
    api.on('engine:hotkeys', (payload) => {
      if (payload && payload.failed && payload.failed.length) {
        GS.ui.toast(`Клавиша ${payload.failed[0]} занята другой программой`, 'warn');
      }
    });
  };

  const boot = async () => {
    if (booted) return;
    booted = true;
    bindStatic();
    subscribe();
    try {
      const snap = await api.state();
      applySnapshot(snap);
    } catch (error) {
      GS.ui.toast(`Движок не ответил: ${error.message}`, 'err');
    }
    applyTheme(GS.state.settings.theme || 'nebula');
    applyMotion();
    applyCollapsed();
    setPage(new URLSearchParams(location.search).get('page') || 'stretch', true);
    refresh();
    requestAnimationFrame(() => {
      document.body.classList.add('is-ready');
      const active = document.querySelector('.nav-item.is-active');
      if (active) GS.ui.moveGlider(active);
    });
    refreshRunning(true);
    refreshInfo();
    // Не мешаем первому кадру: поиск стартует, когда интерфейс уже готов.
    setTimeout(autoDetect, 1200);
  };

  // Точка входа для тестов и скриншотов (в приложении не используется).
  GS.app = {
    setPage,
    refresh,
    toggleStretch,
    previewStretch,
    patch,
    recordBind,
    detectGames,
    refreshRunning,
    get booted() {
      return booted;
    }
  };

  document.addEventListener('DOMContentLoaded', boot);
})();
