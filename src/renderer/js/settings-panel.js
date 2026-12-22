// Боковая панель настроек: внешний вид, оверлей, воспроизведение, музыка, производительность.
import { get, set, state, preview, onSettingsChanged } from './state.js';
import { icon } from './icons.js';
import { toast } from './toast.js';
import { schedule } from './regions.js';

const card = document.getElementById('card');
const sheet = document.getElementById('sheet');

const THEME_OPTIONS = [
  { v: 'glass', label: 'Стекло' },
  { v: 'graphite', label: 'Графит' },
  { v: 'midnight', label: 'Ночь' },
  { v: 'paper', label: 'Бумага' }
];
const MOTION_OPTIONS = [
  { v: 'full', label: 'Полное' },
  { v: 'reduced', label: 'Сдержанное' },
  { v: 'off', label: 'Выкл' }
];
const CLICK_OPTIONS = [
  { v: 'auto', label: 'Авто' },
  { v: 'interactive', label: 'Интерактивно' },
  { v: 'passthrough', label: 'Сквозь' }
];
const SEEK_OPTIONS = [3, 5, 10, 15].map((v) => ({ v, label: v + ' с' }));
const SUBSIZE_OPTIONS = [0.85, 1, 1.25, 1.5].map((v) => ({ v, label: Math.round(v * 100) + '%' }));
const API_OPTIONS = [
  { v: 'both', label: 'Оба' },
  { v: 'itunes', label: 'iTunes' },
  { v: 'deezer', label: 'Deezer' }
];

function row(label, controlHtml, hint) {
  // Строка с подсказкой — вертикальная (label+hint сверху, контрол снизу):
  // в горизонтальной строке hint сжимается в узкую колонку.
  const cls = hint ? 'row stack' : 'row';
  return (
    '<div class="' + cls + '"><span class="row-label">' +
    label +
    (hint ? '<span class="row-hint">' + hint + '</span>' : '') +
    '</span>' +
    controlHtml +
    '</div>'
  );
}

function segHtml(name, options) {
  return (
    '<div class="segmented" data-seg="' +
    name +
    '">' +
    options.map((o) => '<button type="button" data-v="' + String(o.v) + '">' + o.label + '</button>').join('') +
    '</div>'
  );
}

function switchHtml(name) {
  return '<button type="button" class="switch" role="switch" data-switch="' + name + '"></button>';
}

function rangeHtml(name, min, max, step) {
  return (
    '<span class="range-wrap"><input type="range" min="' +
    min +
    '" max="' +
    max +
    '" step="' +
    step +
    '" data-range="' +
    name +
    '"><span class="range-value mono" data-rangeval="' +
    name +
    '"></span></span>'
  );
}

function buildSheet() {
  sheet.innerHTML =
    '<div class="sheet-head"><h2>Настройки</h2>' +
    '<button type="button" class="ibtn" id="sheetClose">' +
    icon('close') +
    '</button></div>' +
    '<div class="sheet-body">' +
    '<h3>Внешний вид</h3>' +
    row('Тема', segHtml('theme', THEME_OPTIONS)) +
    row('Закругление', rangeHtml('radius', 0, 24, 1)) +
    row('Непрозрачность', rangeHtml('opacity', 60, 100, 1)) +
    row('Размытие', rangeHtml('blur', 0, 40, 1)) +
    row('Движение', segHtml('motion', MOTION_OPTIONS)) +
    '<h3>Оверлей</h3>' +
    row('Всегда поверх', switchHtml('alwaysOnTop')) +
    row('Режим нажатий', segHtml('clickMode', CLICK_OPTIONS), 'Авто — курсор вне карточки передаёт клики игре') +
    row(
      'Режим игры',
      switchHtml('gameMode'),
      'Окно не перехватывает фокус. Если игра в эксклюзивном fullscreen — переведите её в окно или безрамочный режим, чтобы оверлей был сверху'
    ) +
    row('Показать или скрыть', '<button type="button" class="hotkey" data-hk="hotkeyToggle"></button>') +
    row('Клавиша режима нажатий', '<button type="button" class="hotkey" data-hk="hotkeyPassthrough"></button>') +
    row('Медиа-клавиши', switchHtml('mediaHotkeys')) +
    '<h3>Воспроизведение</h3>' +
    row('Шаг перемотки', segHtml('seekStep', SEEK_OPTIONS)) +
    row('Субтитры по умолчанию', switchHtml('subOn')) +
    row('Размер субтитров', segHtml('subSize', SUBSIZE_OPTIONS)) +
    row('Запоминать позицию', switchHtml('resume')) +
    '<h3>Музыка</h3>' +
    row('Поиск в сети', switchHtml('apiEnabled')) +
    row('Источники', segHtml('apiSource', API_OPTIONS)) +
    row(
      'Управление браузером',
      switchHtml('browserMedia'),
      'Название, обложка и кнопки, когда играет YouTube, RuTube и т.п.'
    ) +
    row(
      'Видеокартинка в оверлее',
      switchHtml('autoMirror'),
      'Окно браузера с видео приходит в оверлей само, как только что-то играет'
    ) +
    row('Обложки для локальных файлов', switchHtml('enrichLocal')) +
    row('Кэш поиска', '<button type="button" class="btn ghost" id="clearCache" style="height:28px;padding:0 12px">Очистить</button>') +
    '<h3>Производительность</h3>' +
    row(
      'Аппаратное ускорение',
      switchHtml('hwAccel') + '<button type="button" class="btn ghost" id="relaunchBtn" hidden style="height:28px;padding:0 12px;margin-left:8px">Перезапустить</button>',
      'Изменение применяется после перезапуска'
    ) +
    '<h3>О приложении</h3>' +
    '<div class="row"><span class="row-label">Версия<span class="row-hint mono" id="appInfo">—</span></span></div>' +
    '</div>';
}

// ——— привязки ———

function bindSeg(el, key, options, after) {
  const render = () => {
    const cur = get(key);
    for (const b of el.querySelectorAll('button')) {
      const opt = options.find((o) => String(o.v) === b.dataset.v);
      b.classList.toggle('active', !!opt && opt.v === cur);
    }
  };
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const opt = options.find((o) => String(o.v) === b.dataset.v);
    if (!opt) return;
    const r = await set(key, opt.v);
    if (r.ok) {
      render();
      if (after) after(opt.v);
    } else if (r.error) {
      toast(r.error);
    }
  });
  render();
  return render;
}

function bindSwitch(el, key) {
  const render = () => el.setAttribute('aria-checked', String(!!get(key)));
  el.addEventListener('click', async () => {
    const r = await set(key, !get(key));
    if (r.ok) render();
    else if (r.error) toast(r.error);
  });
  render();
  return render;
}

function bindRange(el, key, { scale = 1, suffix = '' }) {
  const val = sheet.querySelector('[data-rangeval="' + key + '"]');
  const render = () => {
    const raw = get(key);
    el.value = String(Math.round(raw * scale));
    if (val) val.textContent = Math.round(raw * scale) + suffix;
  };
  el.addEventListener('input', () => {
    const v = Number(el.value) / scale;
    if (val) val.textContent = Math.round(v * scale) + suffix;
    // локальный предпросмотр без IPC
    preview(key, v);
  });
  el.addEventListener('change', async () => {
    const v = Number(el.value) / scale;
    await set(key, v);
    render();
  });
  render();
  return render;
}

// ——— захват горячей клавиши ———

function accelFromEvent(e) {
  const mods = [];
  if (e.ctrlKey || e.metaKey) mods.push('CommandOrControl');
  if (e.altKey) mods.push('Alt');
  if (e.shiftKey) mods.push('Shift');
  let key = null;
  if (/^Key[A-Z]$/.test(e.code)) key = e.code.slice(3);
  else if (/^Digit[0-9]$/.test(e.code)) key = e.code.slice(5);
  else if (/^F([1-9]|1[0-9]|2[0-4])$/.test(e.code)) key = e.code;
  else if (e.code === 'Space') key = 'Space';
  else if (e.code === 'Escape') key = 'Escape';
  else if (e.code.startsWith('Arrow')) key = e.code.replace('Arrow', '');
  if (!key) return null;
  if (!mods.length) return null; // модификатор обязателен
  return mods.concat(key).join('+');
}

function bindHotkey(btn, key) {
  let listening = false;

  const render = () => {
    if (listening) return;
    const raw = get(key) || '';
    btn.textContent = raw
      .replace('CommandOrControl', 'Ctrl')
      .replace(/([A-Za-z0-9])$/, (m) => (m.length === 1 ? m.toUpperCase() : m));
  };

  btn.addEventListener('click', () => {
    listening = true;
    btn.classList.add('listening');
    btn.textContent = 'Нажмите…';
  });

  window.addEventListener(
    'keydown',
    async (e) => {
      if (!listening) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        listening = false;
        btn.classList.remove('listening');
        render();
        return;
      }
      const accel = accelFromEvent(e);
      if (!accel) {
        btn.textContent = 'Нужен модификатор';
        return;
      }
      const ok = await window.gp.hotkeys.test(accel);
      if (ok) {
        const r = await set(key, accel);
        if (r.ok) {
          listening = false;
          btn.classList.remove('listening');
          render();
          toast('Клавиша сохранена');
          return;
        }
      }
      btn.textContent = 'Занята';
      setTimeout(() => {
        if (listening) btn.textContent = 'Нажмите…';
      }, 1200);
    },
    true
  );

  render();
  return render;
}

// ——— открытие / закрытие ———

let built = false;
const renderers = [];

export function isSettingsOpen() {
  return sheet.classList.contains('open');
}

export function closeSettings() {
  if (!isSettingsOpen()) return;
  sheet.classList.remove('open');
  setTimeout(() => {
    if (!sheet.classList.contains('open')) sheet.hidden = true;
  }, 260);
}

export function openSettings() {
  if (!built) initPanel();
  sheet.hidden = false;
  requestAnimationFrame(() => sheet.classList.add('open'));
  refreshInfo();
  for (const r of renderers) r();
}

function refreshInfo() {
  const el = document.getElementById('appInfo');
  if (!el || el.dataset.loaded) return;
  window.gp.app.info().then((info) => {
    el.dataset.loaded = '1';
    el.textContent =
      'GranatovPlayer ' +
      (info.version || '') +
      ' · Electron ' +
      info.versions.electron +
      ' · Chromium ' +
      info.versions.chrome +
      (info.isPackaged ? '' : ' · разработка');
  });
}

function initPanel() {
  built = true;
  buildSheet();

  const rerender = () => {
    for (const r of renderers) r();
  };

  // Сегменты
  for (const el of sheet.querySelectorAll('[data-seg]')) {
    const name = el.dataset.seg;
    const map = {
      theme: THEME_OPTIONS,
      motion: MOTION_OPTIONS,
      clickMode: CLICK_OPTIONS,
      seekStep: SEEK_OPTIONS,
      subSize: SUBSIZE_OPTIONS,
      apiSource: API_OPTIONS
    }[name];
    if (map) renderers.push(bindSeg(el, name, map));
  }

  // Переключатели
  for (const el of sheet.querySelectorAll('[data-switch]')) {
    renderers.push(bindSwitch(el, el.dataset.switch));
  }

  // Ползунки
  const radiusEl = sheet.querySelector('[data-range="radius"]');
  if (radiusEl) renderers.push(bindRange(radiusEl, 'radius', { suffix: ' px' }));
  const opacityEl = sheet.querySelector('[data-range="opacity"]');
  if (opacityEl) renderers.push(bindRange(opacityEl, 'opacity', { scale: 100, suffix: '%' }));
  const blurEl = sheet.querySelector('[data-range="blur"]');
  if (blurEl) renderers.push(bindRange(blurEl, 'blur', { suffix: ' px' }));

  // Горячие клавиши
  for (const el of sheet.querySelectorAll('[data-hk]')) {
    renderers.push(bindHotkey(el, el.dataset.hk));
  }

  document.getElementById('sheetClose').addEventListener('click', closeSettings);

  document.getElementById('clearCache').addEventListener('click', async () => {
    await window.gp.music.clearCache();
    toast('Кэш очищен');
  });

  // Аппаратное ускорение: показать кнопку перезапуска при расхождении со стартом.
  const hwSwitch = sheet.querySelector('[data-switch="hwAccel"]');
  const relaunch = document.getElementById('relaunchBtn');
  hwSwitch.addEventListener('click', () => {
    setTimeout(() => {
      relaunch.hidden = get('hwAccel') === state.bootHwAccel;
    }, 50);
  });
  relaunch.addEventListener('click', () => window.gp.app.relaunch());

  // Смена любой настройки — обновить контролы.
  onSettingsChanged(() => rerender());
}

export function initSettingsPanel() {
  document.addEventListener('gp:open-settings', openSettings);
  // Панель строится лениво при первом открытии.
}
