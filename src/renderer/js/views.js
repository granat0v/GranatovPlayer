/* Отрисовка всех страниц. Никаких обработчиков здесь нет —
   клики ловит main.js через делегирование. */
(function () {
  const GS = (window.GS = window.GS || {});
  const $ = (id) => document.getElementById(id);
  const esc = (value) => GS.ui.escapeHTML(value);
  const helpers = () => GS.helpers;

  const QUALITY = {
    gpu: { name: 'GPU-скейлер', sub: 'растянуть' },
    pixel: { name: 'Пиксель-в-пиксель', sub: 'целая кратность' },
    aspect: { name: 'С полосами', sub: 'пропорции 4:3' }
  };

  const baseLabel = (res) => {
    const parsed = helpers().parseRes(res);
    return `${parsed.w}×${parsed.h}`;
  };

  const currentMonitor = () => helpers().monitorById(GS.state.settings.displayId);

  const renderTitle = () => {
    const stretched = GS.state.stretched;
    const busy = GS.state.busy;
    const error = GS.state.lastError;
    const pill = $('enginePill');
    const method = $('engineMethod');
    const text = $('engineText');
    if (!pill) return;
    const state = error ? 'error' : busy ? 'busy' : stretched ? 'on' : 'idle';
    pill.dataset.state = state;
    text.textContent = error ? 'Ошибка режима' : busy ? 'Переключаю…' : stretched ? 'Растяг включён' : 'Готов';
    const label = GS.state.method ? helpers().methodLabel(GS.state.method) : '';
    method.textContent = stretched && label ? label : '';
    method.hidden = !(stretched && label);

    const card = $('sideCard');
    const dotState = $('sideState');
    const hint = $('sideHint');
    card.classList.toggle('is-on', stretched);
    dotState.textContent = stretched ? 'Растяг включён' : 'Растяг выключен';
    const game = helpers().activeGame();
    const fg = helpers().foregroundGame();
    hint.textContent = stretched
      ? GS.state.method
        ? helpers().methodLabel(GS.state.method)
        : 'биндина активна'
      : fg
        ? `${fg.name} в фокусе`
        : game
          ? `Ждёт ${game.name}`
          : 'Ждёт бинда в игре';
  };

  const renderNav = () => {
    const games = GS.state.settings.games.length;
    const enabled = helpers().enabledGames().length;
    const count = $('gamesCount');
    if (count) {
      count.textContent = String(games);
      count.title = `${enabled} включено`;
    }
    const navHotkey = $('navHotkey');
    if (navHotkey) {
      const parts = GS.ui.splitAccelerator(GS.state.settings.hotkey).map((part) => GS.ui.labelFor(part));
      navHotkey.textContent = parts.length ? parts.join('+') : '—';
    }
    const active = document.querySelector('.nav-item.is-active');
    if (active) GS.ui.moveGlider(active);
  };

  const renderHero = () => {
    const settings = GS.state.settings;
    const game = helpers().activeGame();
    const btn = $('heroGame');
    if (btn) {
      $('heroGameBadge').textContent = game ? game.letters : '—';
      $('heroGameName').textContent = game ? game.name : 'Игра не выбрана';
      btn.dataset.accent = game ? game.accent || 'violet' : 'violet';
    }
    const head = $('headGameName');
    if (head) head.textContent = game ? game.name : 'не выбрана';

    const power = $('powerBtn');
    const stateText = $('powerState');
    const sub = $('powerSub');
    power.setAttribute('aria-pressed', String(!!GS.state.stretched));
    stateText.textContent = GS.state.stretched ? 'Включено' : 'Выключено';
    stateText.classList.toggle('is-on', !!GS.state.stretched);
    sub.textContent = GS.state.stretched
      ? helpers().methodLabel(GS.state.method)
      : helpers().foregroundGame()
        ? 'Игра в фокусе — жмите бинд'
        : 'Жду бинда';

    const desktop = !!settings.stretchDesktop;
    document.querySelectorAll('#stretchWhere button').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.v === (desktop ? 'desktop' : 'game'));
    });
    const whereHint = $('stretchWhereHint');
    if (whereHint) {
      whereHint.textContent = desktop
        ? 'Рабочий стол тоже станет 4:3 — верну при выключении.'
        : 'Рабочий стол не трогаю — растяг только в окне игры.';
    }

    const caps = document.querySelector('#heroBind .bind-pill__caps');
    if (caps) caps.innerHTML = GS.ui.keysHTML(settings.hotkey, 'sm');

    const monitor = currentMonitor();
    const fitting = helpers().fitting();
    const base = helpers().baseFor(game);
    const parsedBase = helpers().parseRes(base);
    const w = parsedBase.w;
    const hh = parsedBase.h;
    const native = monitor ? { w: monitor.width, h: monitor.height } : { w: 1920, h: 1080 };
    const scaleX = +(native.w / w).toFixed(2);
    const scaleY = +(native.h / hh).toFixed(2);

    $('statDisplay').textContent = monitor ? `${monitor.width}×${monitor.height}` : '—';
    $('statDisplaySub').textContent = monitor ? monitor.name : 'монитор не найден';
    const quality = QUALITY[settings.quality] || QUALITY.gpu;
    $('statMode').textContent = quality.name;
    $('statModeSub').textContent =
      GS.state.stretched && GS.state.method ? helpers().methodShort(GS.state.method) : quality.sub;
    $('statSharp').textContent = `×${scaleX}`;
    $('statSharpSub').textContent =
      scaleX >= 1 && Math.abs(scaleX - Math.round(scaleX)) < 0.01 && Math.abs(scaleY - Math.round(scaleY)) < 0.01
        ? `кратно ${Math.round(scaleX)}`
        : `×${scaleX} по ширине`;

    const preview = $('preview');
    preview.classList.toggle('is-on', !!GS.state.stretched);
    $('previewTag').textContent = '4:3';
    $('prevFrom').textContent = baseLabel(base);
    $('prevTo').textContent = monitor ? `${monitor.width}×${monitor.height}` : '1920×1080';
    $('prevRatio').textContent = `×${scaleX}`;
    $('prevCaption').textContent = GS.state.stretched
      ? `Растянуто без полос · ${helpers().methodLabel(GS.state.method)}`
      : 'Растяг выключен — по бокам чёрные полосы';

    $('fitText').innerHTML = fitting && fitting.available
      ? `Подогнано под <b>${esc(fitting.nativeRes)}</b> · 4:3 → <b>${esc(fitting.baseRes.replace('x', '×'))}</b>`
      : 'Подгонка недоступна: нет данных о дисплее';

    const hotkeyLabel = GS.ui.splitAccelerator(settings.hotkey).map((part) => GS.ui.labelFor(part)).join(' + ') || '—';

    /* Область растяга: одна игра или все. */
    const scope = settings.stretchScope === 'all' ? 'all' : 'selected';
    document.querySelectorAll('#stretchScope button').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.v === scope);
    });
    const scopeBadge = $('scopeBadge');
    if (scopeBadge) scopeBadge.textContent = scope === 'all' ? 'все игры' : 'только выбранная';
    const scopeHint = $('scopeHint');
    if (scopeHint) {
      scopeHint.textContent =
        scope === 'all'
          ? 'Растяг включается в любой игре из списка и на рабочем столе.'
          : `Только «${game ? game.name : 'выбранная игра'}». Другая игра растяг не включит.`;
    }
    const scopeGame = $('scopeGame');
    if (scopeGame) scopeGame.textContent = game ? game.name : '—';
    const scopeKey = $('scopeKey');
    if (scopeKey) scopeKey.textContent = hotkeyLabel;

    /* Цветокор: своя насыщенность у игры или одна на всех. */
    const perGame = settings.saturationScope === 'game';
    const sat = perGame
      ? (game && typeof game.saturation === 'number' ? game.saturation : 100)
      : (typeof settings.saturationAll === 'number' ? settings.saturationAll : 100);
    const satValue = $('satValue');
    if (satValue) satValue.textContent = `${sat}%`;
    const satRange = $('satRange');
    if (satRange && document.activeElement !== satRange) satRange.value = String(sat);
    if (satRange) satRange.style.setProperty('--fill', `${(sat / 200) * 100}%`);
    document.querySelectorAll('#satScope button').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.v === (perGame ? 'game' : 'all'));
    });
    const satBadge = $('satBadge');
    if (satBadge) {
      const changed = sat !== 100;
      satBadge.textContent = changed ? `${sat > 100 ? '+' : ''}${sat - 100}%` : 'как есть';
      satBadge.classList.toggle('tag--accent', changed);
    }
    {
      // Живое превью цветокора: та же логика, что и у гамма-таблицы, но в CSS.
      const value = sat < 100 ? 0.3 + 0.7 * (sat / 100) : sat > 100 ? 1 + 0.9 * ((sat - 100) / 100) : 1;
      preview.style.setProperty('--sat', sat === 100 ? 'none' : `saturate(${value.toFixed(2)})`);
    }
    const satHint = $('satHint');
    if (satHint) {
      satHint.textContent = GS.state.colorOk === false
        ? 'Драйвер не отдаёт гамма-таблицу дисплея. Растяг работает без цветокора.'
        : perGame
          ? 'У каждой игры своя насыщенность. Включается вместе с растягом и снимается при выходе.'
          : 'Одна насыщенность на все игры. Держится всегда, пока вы не вернёте 100 %.';
    }

    if (!document.body.classList.contains('is-rendering')) {
      GS.ui.flashNumber($('statSharp'));
    }
  };

  const renderProcList = () => {
    const host = $('procList');
    if (!host) return;
    const apps = GS.state.runningApps || [];
    if (!apps.length) {
      host.innerHTML = '<div class="run-empty">Окон с играми не видно. Запустите игру — она появится здесь.</div>';
      return;
    }
    host.innerHTML = apps
      .map((app, index) => {
        const known = app.known || app.id;
        const selected = app.id && app.id === GS.state.settings.activeGameId;
        const action = app.inList ? (selected ? 'выбрана' : 'выбрать') : 'добавить';
        return `<button class="run-item" data-running-exe="${esc(app.exe)}" data-running-id="${esc(app.id || '')}" data-running-name="${esc(app.name)}" data-in-list="${app.inList ? '1' : '0'}" style="--i:${index}">
          <span class="run-item__dot${known ? '' : ' is-unknown'}"></span>
          <span class="run-item__name">${esc(app.name)}</span>
          <span class="run-item__exe">${esc(app.exe || '')}</span>
          <span class="run-item__action">${action}</span>
        </button>`;
      })
      .join('');
  };

  const renderGamesPage = () => {
    const settings = GS.state.settings;
    const apps = GS.state.runningApps || [];
    const running = $('runningList');
    const badge = $('runningBadge');
    if (badge) badge.textContent = apps.length ? `${apps.length} процессов` : 'пусто';
    if (running) {
      running.innerHTML = apps.length
        ? apps
            .map((app, index) => {
              const known = app.known || app.id;
              return `<button class="chip${known ? ' is-known' : ''}" data-running-exe="${esc(app.exe)}" data-running-id="${esc(app.id || '')}" data-running-name="${esc(app.name)}" data-in-list="${app.inList ? '1' : '0'}" style="--i:${index}">
                <span class="chip__badge${known ? '' : ' chip__badge--orange'}">${esc((app.name || '?').slice(0, 2).toUpperCase())}</span>
                ${esc(app.name)}
                <span class="chip__src">${esc(app.exe || '')}</span>
              </button>`;
            })
            .join('')
        : '<span class="chips__empty">Ничего не запущено — откройте игру, список обновится сам.</span>';
    }

    const detected = GS.state.detected;
    const wrap = $('detectedWrap');
    if (wrap) {
      const found = (detected && detected.found) || [];
      wrap.hidden = !found.length;
      if (found.length) {
        $('detectedBadge').textContent = `${found.length} игр`;
        const have = new Set(settings.games.map((game) => game.id));
        $('detectedList').innerHTML = found
          .slice(0, 18)
          .map((item, index) => {
            const inList = have.has(item.id);
            const letters = item.letters || (item.name || '?').slice(0, 2).toUpperCase();
            return `<button class="chip${inList ? ' is-added' : ''}" data-detected-id="${esc(item.id)}" data-detected-name="${esc(item.name)}" data-detected-path="${esc(item.path || '')}" data-detected-exe="${esc((item.exe && item.exe[0]) || '')}" data-detected-base="${esc(item.base || '')}" data-in-list="${inList ? '1' : '0'}" style="--i:${index}">
              <span class="chip__badge${item.accent === 'orange' ? ' chip__badge--orange' : ''}">${esc(letters)}</span>
              ${esc(item.name)}
              <span class="chip__src">${esc(item.source || '')}</span>
            </button>`;
          })
          .join('');
        const stats = detected.stats || {};
        $('detectedHint').textContent = `Steam: ${stats.steam || 0} · Epic: ${stats.epic || 0} · установленные: ${stats.registry || 0}. Нажмите на игру, чтобы добавить её в список.`;
      }
    }

    const grid = $('gamesGrid');
    const empty = $('gamesEmpty');
    if (!grid || !empty) return;
    const query = GS.state.query || '';
    const filter = GS.state.filter || 'all';
    const list = settings.games
      .filter((game) => {
        if (filter === 'on' && !game.enabled) return false;
        if (filter === 'custom' && !game.custom) return false;
        if (!query) return true;
        const haystack = `${game.name} ${(game.exe || []).join(' ')}`.toLowerCase();
        return haystack.includes(query);
      })
      .sort((a, b) => Number(b.enabled) - Number(a.enabled) || a.name.localeCompare(b.name, 'ru'));

    grid.innerHTML = list
      .map((game, index) => {
        const hk = game.hotkey || settings.hotkey;
        return `<div class="game${game.id === settings.activeGameId ? ' is-selected' : ''}${game.enabled ? '' : ' is-off'}" role="button" tabindex="0" data-game="${esc(game.id)}" style="--i:${index}">
          <span class="game__badge" data-accent="${esc(game.accent || 'violet')}">${esc(game.letters || '?')}</span>
          <div class="game__main">
            <span class="game__name">${esc(game.name)}</span>
            <span class="game__exe">${esc((game.exe && game.exe[0]) || '—')}</span>
          </div>
          <div class="game__side">
            <span class="game__hk">${esc(GS.ui.keysHTML(hk, 'sm').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim())}</span>
            <label class="switch">
              <input type="checkbox" data-game-toggle="${esc(game.id)}" ${game.enabled ? 'checked' : ''} />
              <i></i>
            </label>
          </div>
          ${game.custom ? `<button class="game__del" data-game-del="${esc(game.id)}" title="Убрать из списка">×</button>` : ''}
        </div>`;
      })
      .join('');

    const hide = list.length === 0;
    grid.hidden = hide;
    empty.hidden = !hide;
  };

  const renderBinds = () => {
    const settings = GS.state.settings;
    const main = $('mainKeys');
    if (main) main.innerHTML = GS.ui.keysHTML(settings.hotkey);
    const hint = $('mainBindHint');
    if (hint) {
      hint.textContent = GS.state.recording
        ? 'Слушаю клавиатуру — нажмите комбинацию'
        : `Сейчас: ${GS.ui.labelFor(GS.ui.normalizeAccelerator(settings.hotkey))}. Запись — кнопка слева.`;
    }
    const list = $('bindList');
    if (!list) return;
    const games = helpers().enabledGames();
    list.innerHTML = games.length
      ? games
          .map(
            (game) => `<div class="bind-row">
              <span class="bind-row__name">${esc(game.name)}</span>
              <span class="keycaps">${GS.ui.keysHTML(game.hotkey || settings.hotkey, 'sm')}</span>
              <button class="bind-row__set" data-bind-game="${esc(game.id)}">${game.hotkey ? 'изменить' : 'свой бинд'}</button>
            </div>`
          )
          .join('')
      : '<div class="run-empty">Включите игры на странице «Игры», чтобы задать им бинды.</div>';
  };

  const renderQuality = () => {
    const settings = GS.state.settings;
    const game = helpers().activeGame();
    const fitting = helpers().fitting();
    const monitor = currentMonitor();
    const base = helpers().baseFor(game);
    const parsedBase = helpers().parseRes(base);
    const w = parsedBase.w;
    const hh = parsedBase.h;
    const native = monitor ? { w: monitor.width, h: monitor.height } : { w: 1920, h: 1080 };
    const kx = native.w / w;

    document.querySelectorAll('#qualityCards .qcard').forEach((card) => {
      card.classList.toggle('is-active', card.dataset.quality === settings.quality);
    });

    $('fitNative').textContent = fitting && fitting.available ? `${monitor.width} × ${monitor.height}` : '—';
    $('fitAspect').textContent = fitting && fitting.available ? `${fitting.aspect} → 4:3` : '—';
    $('fitPanel').textContent = fitting && fitting.available ? (fitting.panel ? 'встроенная, макс. 4:3' : 'внешний монитор') : '—';
    $('fitBase').textContent = `${w} × ${hh}`;
    $('fitNote').textContent = fitting && fitting.note ? fitting.note : 'Запустите «Проверить режимы», чтобы узнать, что поддерживает панель.';
    $('fitTag').textContent = fitting && fitting.integer ? 'кратно' : 'авто';
    const fitKey = $('fitKey');
    if (fitKey) fitKey.textContent = GS.state.settings.hotkey || 'F8';

    const method = GS.state.method;
    $('methodTag').textContent = method ? helpers().methodLabel(method) : 'не применено';
    const apply = GS.state.lastApply;
    const rows = [];
    rows.push(['Метод', method ? helpers().methodLabel(method) : 'ожидание']);
    rows.push(['GPU-скейлер', apply && String(apply.detail || '').includes('gpu=ok') ? 'принят' : method === 'gpu' || method === 'gpu-temp' ? 'принят' : 'нет']);
    rows.push(['Панельный режим', method === 'panel' || method === 'panel-default' ? 'принят' : 'резерв']);
    rows.push(['Смена разрешения', method === 'mode' ? 'принята' : 'резерв']);
    if (apply) rows.push(['Последний ответ', `код ${apply.code || 0}${apply.ok ? ' · ok' : ' · отказ'}`]);
    rows.push(['Дисплеев', String((GS.state.monitors || []).length)]);
    $('diagBox').innerHTML = rows
      .map(
        ([key, value]) => `<div class="diag__row"><span>${esc(key)}</span><b class="${/принят|принята|ok|ожидание/.test(String(value)) ? 'diag__ok' : ''}">${esc(value)}</b></div>`
      )
      .join('');

    const integer = Math.abs(kx - Math.round(kx)) < 0.002 && kx >= 1;
    const note = $('pixelNote');
    note.classList.toggle('is-good', integer || settings.quality === 'pixel');
    note.innerHTML = integer
      ? `Ваш экран даёт целую кратность <b>×${Math.round(kx)}</b> для ${w}×${hh}. Пиксель станет ровным блоком ${Math.round(kx)}×${Math.round(native.h / hh)} — мыла не будет совсем.`
      : `Кратность <b>×${kx.toFixed(2)}</b> — не целая. Для полного отсутствия мыла выберите разрешение вида 960×540 или 640×480.`;

    const select = $('baseRes');
    if (select) {
      if (select.value !== base) select.value = base;
      if (!select.value) select.value = '1280x960';
    }
    $('pixelBadge').textContent = `×${kx.toFixed(2).replace('.00', '')}`;
  };

  const renderSettings = () => {
    const settings = GS.state.settings;
    document.querySelectorAll('[data-setting]').forEach((input) => {
      const key = input.dataset.setting;
      if (key in settings) input.checked = !!settings[key];
    });
    document.querySelectorAll('#themePicker .theme').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.theme === settings.theme);
    });

    const select = $('displaySelect');
    const monitors = GS.state.monitors || [];
    if (select) {
      const options = ['<option value="auto">Автоматически (основной)</option>']
        .concat(
          monitors.map(
            (monitor, index) =>
              `<option value="${esc(monitor.id)}">${esc(monitor.name || `Дисплей ${index + 1}`)} · ${monitor.width}×${monitor.height}</option>`
          )
        )
        .join('');
      if (select.innerHTML !== options) select.innerHTML = options;
      select.value = settings.displayId || 'auto';
    }

    const list = $('monitorList');
    if (list) {
      list.innerHTML = monitors.length
        ? monitors
            .map(
              (monitor) => `<div class="monitor">
                <span class="monitor__name">${esc(monitor.name || 'Дисплей')}${monitor.primary ? ' · основной' : ''}</span>
                <span class="monitor__scaling" data-v="${esc(monitor.scaling || '')}">${esc(
                  { stretch: 'растянуть', aspectratio: 'с полосами', identity: '1:1', centered: 'центр' }[monitor.scaling] || monitor.scaling || '—'
                )}</span>
                <span class="monitor__res">${monitor.width}×${monitor.height}</span>
              </div>`
            )
            .join('')
        : '<div class="run-empty">Мониторы ещё не прочитаны.</div>';
    }

    const path = $('dataPath');
    if (path) path.textContent = (GS.state.info && GS.state.info.dataPath) || '%APPDATA%\\grtvSprain';
  };

  const renderAbout = () => {
    const info = GS.state.info || {};
    $('aboutVer').textContent = info.version || GS.state.version || '1.1.3';
    $('factElectron').textContent = String(info.electron || (GS.api.versions && GS.api.versions.electron) || '—').replace(' (preview)', '');
    $('factOs').textContent = info.osVersion || (GS.api.platform === 'win32' ? 'Windows' : GS.api.platform);
  };

  const render = () => {
    renderTitle();
    renderNav();
    renderHero();
    renderProcList();
    renderGamesPage();
    renderBinds();
    renderQuality();
    renderSettings();
    renderAbout();
  };

  GS.views = {
    render,
    renderTitle,
    renderNav,
    renderHero,
    renderProcList,
    renderGamesPage,
    renderBinds,
    renderQuality,
    renderSettings,
    renderAbout
  };
})();
