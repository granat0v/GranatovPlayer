/* Отрисовка страниц: всё, что видно в окне. */
(function () {
  const GS = (window.GS = window.GS || {});
  const { $, $$, el, esc, renderKeys, resLabel, shortExe } = GS.ui;

  const ui = (GS.uiState = { search: '', filter: 'all', recording: false });

  const settings = () => GS.state.settings;
  const QUALITY = {
    gpu: { name: 'GPU-стретч', sub: 'растянуть' },
    pixel: { name: 'Пиксель-в-пиксель', sub: 'целая кратность' },
    aspect: { name: 'С полосами', sub: 'пропорции 4:3' }
  };

  /* ─────────── Движок: плашка и боковая карточка ─────────── */
  const renderEngine = () => {
    const pill = $('#enginePill');
    const text = $('#engineText');
    const on = GS.state.stretched;
    const err = GS.state.lastError;
    if (pill) pill.dataset.state = err ? 'error' : on ? 'on' : 'idle';
    if (text) {
      text.textContent = err ? err : on ? 'Растяг активен' : 'Движок готов';
    }
    const card = $('#sideCard');
    if (card) card.classList.toggle('is-on', !!on);
    const sideState = $('#sideState');
    if (sideState) sideState.textContent = on ? 'Растяг включён' : 'Растяг выключен';
    const sideHint = $('#sideHint');
    if (sideHint) {
      sideHint.textContent = on
        ? 'Бинд или альт-таб вернут обычный режим.'
        : 'Нажмите бинд в игре — изображение растянется на весь экран.';
    }
    const bar = $('#sideBar');
    if (bar) bar.style.width = on ? '100%' : '12%';
  };

  /* ─────────── Главная ─────────── */
  const renderHero = () => {
    const s = settings();
    const game = GS.helpers.activeGame();
    const monitor = GS.helpers.monitorById(s.displayId);
    const on = !!GS.state.stretched;
    const quality = QUALITY[s.quality] || QUALITY.gpu;
    const base = (game && game.base) || s.baseRes;
    const axes = GS.helpers.scaleAxes(monitor, base);
    const scale = axes.k;
    const integerScale = axes.integer;

    if (game) {
      const badge = $('#heroGameBadge');
      if (badge) badge.textContent = game.letters || game.name.slice(0, 2).toUpperCase();
      const name = $('#heroGameName');
      if (name) name.textContent = game.name;
      const chip = $('#heroGame');
      if (chip) chip.dataset.accent = game.accent || 'violet';
      const step = $('#stepGame');
      if (step) step.textContent = game.name;
      const prevFrom = $('#prevFrom');
      const baseRes = GS.helpers.parseRes(base);
      if (prevFrom) prevFrom.textContent = resLabel(baseRes.w || 1280, baseRes.h || 960);
    }

    const power = $('#powerBtn');
    if (power) power.setAttribute('aria-pressed', on ? 'true' : 'false');
    const powerState = $('#powerState');
    if (powerState) powerState.textContent = on ? 'Включено' : 'Выключено';
    const powerSub = $('#powerSub');
    if (powerSub) {
      powerSub.textContent = on
        ? `Растянуто на ${monitor ? monitor.width + '×' + monitor.height : 'весь экран'}`
        : 'Растяг ждёт бинда';
    }

    const preview = $('#preview');
    if (preview) preview.classList.toggle('is-on', on);
    const tag = $('#previewTag');
    if (tag) tag.textContent = on ? '16:9' : '4:3';
    const prevTo = $('#prevTo');
    if (prevTo) prevTo.textContent = monitor ? `${monitor.width}×${monitor.height}` : '1920×1080';
    const caption = $('#prevCaption');
    if (caption) {
      caption.textContent = on
        ? 'Растянуто на весь экран — без полос и без мыла'
        : 'Растяг выключен — по бокам чёрные полосы';
    }

    renderKeys($('#heroBind .bind-chip__keys'), s.hotkey);
    const navHotkey = $('#navHotkey');
    if (navHotkey) navHotkey.textContent = (s.hotkey || '—').replace('CommandOrControl', 'Ctrl');

    const statDisplay = $('#statDisplay');
    if (statDisplay) statDisplay.textContent = monitor ? monitor.name : 'Не найден';
    const statDisplaySub = $('#statDisplaySub');
    if (statDisplaySub) {
      statDisplaySub.textContent = monitor ? `${monitor.width}×${monitor.height} · ${monitor.refresh} Гц` : 'подключите монитор';
    }
    const statMode = $('#statMode');
    if (statMode) statMode.textContent = quality.name;
    const statModeSub = $('#statModeSub');
    if (statModeSub) statModeSub.textContent = quality.sub;
    const statSharp = $('#statSharp');
    if (statSharp) statSharp.textContent = scale ? '×' + (integerScale ? scale.toFixed(0) : scale.toFixed(2)) : '×1';
    const statSharpSub = $('#statSharpSub');
    if (statSharpSub) {
      statSharpSub.textContent = s.quality === 'aspect' ? 'пропорции 4:3' : integerScale ? 'пиксель-в-пиксель' : 'одна интерполяция';
    }

    const stepKey = $('#stepKey');
    if (stepKey) stepKey.textContent = (s.hotkey || '—').replace('CommandOrControl', 'Ctrl');
    const bindMode = $('#bindModeBadge');
    if (bindMode) bindMode.textContent = s.foregroundOnly ? 'только в игре' : 'работает всегда';

    renderProcs();
  };

  const renderProcs = () => {
    const host = $('#procList');
    if (!host) return;
    const running = GS.state.running || [];
    const badge = $('#procBadge');
    if (badge) badge.textContent = running.length ? `${running.length} в работе` : 'процессы';
    host.innerHTML = '';
    if (!running.length) {
      host.appendChild(el('div', 'proc is-empty', 'Запущенных игр не видно — запустите игру и обновите'));
      return;
    }
    running.slice(0, 4).forEach((proc) => {
      const known = settings().games.some((g) => (g.exe || []).some((e) => e.toLowerCase() === String(proc.exe).toLowerCase()));
      const row = el(
        'button',
        'proc',
        `<span class="proc__dot"></span>
         <span class="proc__name">${esc(proc.name || shortExe(proc.exe))}</span>
         <span class="proc__exe">${esc(proc.exe || '')}</span>
         <span class="proc__use">${known ? 'выбрать' : 'добавить'}</span>`
      );
      row.addEventListener('click', () => GS.actions.useProcess(proc));
      host.appendChild(row);
    });
  };

  /* ─────────── Игры ─────────── */
  const renderGames = () => {
    const host = $('#gamesGrid');
    if (!host) return;
    const s = settings();
    const query = ui.search.trim().toLowerCase();
    const games = s.games.filter((game) => {
      if (ui.filter === 'on' && !game.enabled) return false;
      if (ui.filter === 'custom' && !game.custom) return false;
      if (!query) return true;
      return (
        game.name.toLowerCase().includes(query) ||
        (game.exe || []).some((e) => e.toLowerCase().includes(query))
      );
    });

    host.innerHTML = '';
    $('#gamesEmpty').hidden = games.length > 0;

    games.forEach((game, i) => {
      const selected = game.id === s.activeGameId;
      const node = el('div', `game${selected ? ' is-selected' : ''}${game.enabled ? '' : ' is-off'}`, '');
      node.style.setProperty('--i', i);
      node.dataset.id = game.id;
      node.innerHTML = `
        <span class="game__badge" data-accent="${esc(game.accent || 'violet')}">${esc(game.letters || game.name.slice(0, 2).toUpperCase())}</span>
        <span class="game__main">
          <span class="game__name">${esc(game.name)}</span>
          <span class="game__exe">${esc((game.exe || [])[0] || '—')}</span>
        </span>
        <span class="game__side">
          <span class="game__hk${game.hotkey ? '' : ' game__hk--none'}">${esc((game.hotkey || s.hotkey || '—').replace('CommandOrControl', 'Ctrl'))}</span>
          <span class="switch" role="switch" data-switch="${esc(game.id)}">
            <input type="checkbox" ${game.enabled ? 'checked' : ''} tabindex="-1" />
            <i></i>
          </span>
        </span>
      `;
      node.addEventListener('click', (event) => {
        if (event.target.closest('[data-switch]')) return;
        GS.actions.selectGame(game.id);
      });
      if (game.custom) {
        const del = el('button', 'game__del', '×');
        del.title = 'Удалить игру';
        del.addEventListener('click', (event) => {
          event.stopPropagation();
          GS.actions.removeGame(game.id);
        });
        node.appendChild(del);
      }
      const sw = node.querySelector('[data-switch] input');
      sw.addEventListener('change', (event) => {
        event.stopPropagation();
        GS.actions.toggleGame(game.id, sw.checked);
      });
      host.appendChild(node);
    });
  };

  /* ─────────── Бинды ─────────── */
  const renderBinds = () => {
    const s = settings();
    renderKeys($('#mainKeys'), ui.recording ? '…' : s.hotkey);
    const mainKeys = $('#mainKeys');
    if (mainKeys) mainKeys.classList.toggle('is-live', !!ui.recording);

    const host = $('#bindList');
    if (!host) return;
    host.innerHTML = '';
    s.games
      .filter((game) => game.enabled)
      .slice(0, 7)
      .forEach((game) => {
        const row = el('div', 'bind-row', '');
        row.dataset.id = game.id;
        row.innerHTML = `
          <span class="game__badge" data-accent="${esc(game.accent || 'violet')}" style="width:26px;height:26px;border-radius:8px;font-size:9.5px">${esc(game.letters || '?')}</span>
          <span class="bind-row__name">${esc(game.name)}</span>
          <span class="bind-row__hk">${game.hotkey ? '<span class="keycap keycap--small">' + esc(game.hotkey.replace('CommandOrControl', 'Ctrl')) + '</span>' : '<span class="keycap keycap--small" style="opacity:.45">главный</span>'}</span>
          <span class="bind-row__set">записать</span>
        `;
        row.addEventListener('click', () => GS.actions.recordGameBind(game.id));
        host.appendChild(row);
      });

    const badge = $('#bindModeBadge');
    if (badge) badge.textContent = s.foregroundOnly ? 'только в игре' : 'всегда';
    const hint = $('#mainBindHint');
    if (hint) {
      hint.textContent = ui.recording
        ? 'Слушаю клавиатуру… Esc — отмена'
        : 'Нажмите «Записать», затем нужную комбинацию';
    }
    const recBtn = $('#btnRecordBind');
    if (recBtn) recBtn.classList.toggle('is-recording', !!ui.recording);
  };

  /* ─────────── Качество ─────────── */
  const renderQuality = () => {
    const s = settings();
    $$('#qualityCards .qcard').forEach((card) => {
      card.classList.toggle('is-active', card.dataset.quality === s.quality);
    });
    const game = GS.helpers.activeGame();
    const monitor = GS.helpers.monitorById(s.displayId);
    const base = (game && game.base) || s.baseRes;
    const axes = GS.helpers.scaleAxes(monitor, base);
    const integer = axes.integer;
    const suggest = GS.helpers.integerSuggestions(monitor);

    const badge = $('#pixelBadge');
    if (badge) badge.textContent = integer ? '×' + axes.k.toFixed(0) : '×' + axes.k.toFixed(2);

    const note = $('#pixelNote');
    if (note) {
      note.classList.toggle('is-good', integer);
      note.innerHTML = integer
        ? `Кратность <b>×${axes.k.toFixed(0)}</b> по обеим осям — целая. Пиксель игры становится ровным блоком ${axes.k.toFixed(0)}×${axes.k.toFixed(0)}, интерполяции нет вообще.`
        : `Кратность <b>×${axes.kx.toFixed(2)}</b> по ширине и <b>×${axes.ky.toFixed(2)}</b> по высоте — дробная, поэтому одна интерполяция неизбежна (её делает GPU, а не композитор Windows: без двойного размытия).${
            suggest.length
              ? ` Идеальная чёткость на этом экране — <b>${suggest[0].w}×${suggest[0].h}</b> (×${suggest[0].k})${
                  suggest[1] ? ` или <b>${suggest[1].w}×${suggest[1].h}</b> (×${suggest[1].k})` : ''
                }: поставьте такое разрешение в настройках игры.`
              : ''
          }`;
    }

    const baseSelect = $('#baseRes');
    if (baseSelect && document.activeElement !== baseSelect) baseSelect.value = base;

    const status = $('#qualityStatus');
    if (status) {
      const mine = GS.state.monitors.find((m) => m.primary) || GS.state.monitors[0];
      const scaling = mine ? mine.scaling : 'aspectratio';
      const scalingName =
        { stretch: 'растянуть', aspectratio: 'сохранять пропорции', centered: 'по центру', identity: 'без масштабирования' }[scaling] ||
        scaling;
      const modeName = (QUALITY[s.quality] || QUALITY.gpu).name;
      status.innerHTML = `<span class="dot"></span><span>Сейчас на дисплее: <b>${esc(scalingName)}</b> · режим grtvSprain: <b>${esc(modeName)}</b></span>`;
    }
  };

  /* ─────────── Настройки ─────────── */
  const renderSettings = () => {
    const s = settings();
    $$('[data-setting]').forEach((node) => {
      const key = node.dataset.setting;
      const input = node.querySelector('input');
      if (input) input.checked = !!s[key];
    });
    $$('#themePicker .theme').forEach((node) => {
      node.classList.toggle('is-active', node.dataset.theme === s.theme);
    });

    const select = $('#displaySelect');
    if (select) {
      select.innerHTML = '';
      const auto = el('option', '', 'Авто (основной)');
      auto.value = 'auto';
      select.appendChild(auto);
      (GS.state.monitors || []).forEach((monitor) => {
        const opt = el('option', '', `${monitor.name} — ${monitor.width}×${monitor.height}`);
        opt.value = monitor.id;
        select.appendChild(opt);
      });
      select.value = s.displayId || 'auto';
    }

    const host = $('#monitorList');
    if (host) {
      host.innerHTML = '';
      (GS.state.monitors || []).forEach((monitor) => {
        const scaling = monitor.scaling || 'aspectratio';
        const label =
          { stretch: 'растянуть', aspectratio: 'пропорции', centered: 'по центру', identity: 'оригинал' }[scaling] || scaling;
        host.appendChild(
          el(
            'div',
            'monitor',
            `<span class="monitor__name">${esc(monitor.name)}${monitor.primary ? ' · основной' : ''}</span>
             <span class="monitor__scaling" data-v="${esc(scaling)}">${esc(label)}</span>
             <span class="monitor__res">${monitor.width}×${monitor.height}@${monitor.refresh}</span>`
          )
        );
      });
      if (!(GS.state.monitors || []).length) {
        host.appendChild(el('div', 'monitor', '<span class="monitor__name">Дисплеи не найдены</span>'));
      }
    }

    const dataPath = $('#dataPath');
    if (dataPath && GS.state.info && GS.state.info.dataPath) dataPath.textContent = GS.state.info.dataPath;
  };

  /* ─────────── О программе ─────────── */
  const renderAbout = () => {
    const s = settings();
    const info = GS.state.info || {};
    const ver = GS.state.version || '1.0.0';
    const map = [
      ['#verText', ver],
      ['#aboutVer', ver],
      ['#factElectron', info.electron || '—'],
      ['#factOs', info.osVersion || (GS.state.platform === 'win32' ? 'Windows' : GS.state.platform)],
      ['#themeName', s.theme]
    ];
    map.forEach(([sel, value]) => {
      const node = $(sel);
      if (node) node.textContent = value;
    });
  };

  const renderAll = () => {
    GS.state.settings = Object.assign({}, GS.defaults, GS.state.settings || {});
    renderEngine();
    renderHero();
    renderGames();
    renderBinds();
    renderQuality();
    renderSettings();
    renderAbout();
  };

  /* ─────────── Навигация ─────────── */
  const setPage = (page) => {
    $$('.page').forEach((node) => node.classList.toggle('is-active', node.dataset.page === page));
    $$('.nav-item').forEach((node) => node.classList.toggle('is-active', node.dataset.page === page));
    moveGlider();
    const content = $('#content');
    if (content) content.scrollTop = 0;
  };

  const moveGlider = () => {
    const active = $('.nav-item.is-active');
    const glider = $('#navGlider');
    if (!active || !glider) return;
    const parent = active.parentElement.getBoundingClientRect();
    const rect = active.getBoundingClientRect();
    glider.style.setProperty('--glider-y', `${rect.top - parent.top}px`);
    glider.style.height = `${rect.height}px`;
  };

  /* ─────────── Обработчики внутри страниц ─────────── */
  const init = () => {
    $$('.nav-item').forEach((node) => node.addEventListener('click', () => setPage(node.dataset.page)));

    const search = $('#gameSearch');
    if (search) {
      search.addEventListener('input', () => {
        ui.search = search.value;
        renderGames();
      });
    }
    $$('#gameFilter button').forEach((node) => {
      node.addEventListener('click', () => {
        ui.filter = node.dataset.v;
        $$('#gameFilter button').forEach((b) => b.classList.toggle('is-active', b === node));
        renderGames();
      });
    });

    $$('#qualityCards .qcard').forEach((card) => {
      card.addEventListener('click', () => GS.actions.setQuality(card.dataset.quality));
    });

    $$('#themePicker .theme').forEach((node) => {
      node.addEventListener('click', () => GS.actions.setTheme(node.dataset.theme));
    });

    $$('[data-setting]').forEach((node) => {
      const input = node.querySelector('input');
      if (!input) return;
      input.addEventListener('change', () => GS.actions.setSetting(node.dataset.setting, input.checked));
    });

    const baseRes = $('#baseRes');
    if (baseRes) baseRes.addEventListener('change', () => GS.actions.setBaseRes(baseRes.value));

    const displaySelect = $('#displaySelect');
    if (displaySelect) displaySelect.addEventListener('change', () => GS.actions.setDisplay(displaySelect.value));

    window.addEventListener('resize', () => moveGlider());
    setPage('stretch');
    moveGlider();
  };

  GS.views = { init, renderAll, renderHero, renderEngine, renderGames, renderBinds, renderQuality, renderSettings, renderAbout, setPage, moveGlider, ui };
})();
