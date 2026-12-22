// Фоновое воспроизведение браузера (YouTube, RuTube и т.п. поверх игр).
// Две части:
//  1) Контроллер — данные из системных SMTC-сессий Windows (мост в
//     media-bridge.ps1) наполняют карточку «Сейчас играет»: название,
//     обложка, бегущая строка, кнопки play/pause/prev/next уходят в
//     системные медиа-клавиши — их слушает тот источник, что играет.
//  2) Зеркало — живая КАРТИНКА видео из окна браузера поверх игр
//     (захват окна). При включённом «авто-зеркале» оно включается само,
//     как только что-то играет, — оверлей становится PiP-видео.
// Приоритет: локальное воспроизведение всегда вытесняет браузерное состояние.
import * as player from './player.js';
import { get, state, onSettingsChanged } from './state.js';
import { showExternalNowPlaying } from './music.js';
import { icon } from './icons.js';
import { toast } from './toast.js';

const card = document.getElementById('card');
const media = document.getElementById('media');
const mirrorVideo = document.getElementById('mirror');
const fileTitle = document.getElementById('fileTitle');
const btnPlay = document.getElementById('btnPlay');
const btnPlayMusic = document.getElementById('btnPlayMusic');
const transportBtns = [
  document.getElementById('btnPrev'),
  document.getElementById('btnNext'),
  document.getElementById('btnPrevV'),
  document.getElementById('btnNextV')
];

let smtc = { active: false, playing: false, title: '', artist: '', album: '', thumbUrl: null };
let smtcShown = false; // np-карточка сейчас показывает браузер
let smtcWasPlaying = false; // предыдущий тик: для показа окна только по старту
let lastShownKey = ''; // дифф: не переписывать DOM без изменений
let mirror = { on: false, auto: false, attempted: false, sources: [], index: -1, track: null };

function localActive() {
  return state.qIndex >= 0 && !media.paused;
}

function browserEnabled() {
  return get('browserMedia') !== false;
}

function autoMirrorEnabled() {
  return get('autoMirror') !== false;
}

// ——— Состояния и приоритеты ———

function syncHooks() {
  // Кнопки плеера (воспроизвести/следующий/предыдущий) должны управлять
  // браузером, когда на дисплее браузерное воспроизведение.
  const browserOwns =
    mirror.on || (smtcShown && browserEnabled() && smtc.active && !localActive());
  player.hooks.browserControl = browserOwns
    ? (cmd) => {
        if (window.gp.smtc) window.gp.smtc.cmd(cmd);
      }
    : null;
  if (browserOwns) {
    // Локальная очередь пуста — updateTransport гасит prev/next, а
    // переключать в зеркале/карточке надо браузер.
    for (const b of transportBtns) b.setAttribute('aria-disabled', 'false');
    const playing = smtc.active && (smtcShown || mirror.on) && smtc.playing;
    const iconHtml = icon(playing ? 'pause' : 'play', 17);
    btnPlay.innerHTML = iconHtml;
    btnPlayMusic.innerHTML = iconHtml;
  }
}

function applySmtc(data) {
  if (!data) return;
  smtc = Object.assign({}, smtc, data);
  if (data.thumbUrl !== undefined) smtc.thumbUrl = data.thumbUrl;
  refresh();
}

function refresh() {
  const local = localActive();
  const autoOn = browserEnabled() && autoMirrorEnabled();

  // Выключили авто-зеркало в настройках — снимаем зеркало, если оно авто.
  if (mirror.on && mirror.auto && !autoOn) stopMirror();
  // Локальное воспроизведение всегда важнее зеркала.
  if (mirror.on && local) stopMirror();
  // Авто-зеркало: как только браузер играет — сама приходит картинка видео.
  if (
    autoOn &&
    smtc.active &&
    smtc.playing &&
    !local &&
    !mirror.on &&
    !mirror.attempted
  ) {
    mirror.attempted = true;
    mirror.auto = true;
    autoStartMirror();
  }
  // Сессия браузера кончилась — авто-зеркало убираем (ручное остаётся).
  if (mirror.on && mirror.auto && !smtc.active) stopMirror();
  if (!smtc.active && !mirror.on) mirror.attempted = false;

  if (mirror.on) {
    if (smtc.active && smtc.title && fileTitle.textContent !== smtc.title) {
      fileTitle.textContent = smtc.title;
    }
    syncHooks();
    return;
  }

  const show = browserEnabled() && smtc.active && !local;
  if (show) {
    if (!smtcShown) {
      smtcShown = true;
      player.setMode('music');
      lastShownKey = '';
    }
    const artist = [smtc.artist, smtc.album].filter(Boolean).join(' · ');
    // Дифф: DOM-записи только при реальных изменениях (иначе лаги от
    // перерисовок каждые 700–1000 мс поверх игры).
    const key = smtc.title + '\u0001' + artist + '\u0001' + (smtc.thumbUrl || '');
    if (key !== lastShownKey) {
      lastShownKey = key;
      showExternalNowPlaying(smtc.title || 'Сейчас играет', artist, smtc.thumbUrl);
      fileTitle.textContent = smtc.title || 'Браузер';
    }
    // Показываем оверлей один раз — при старте воспроизведения, а не на каждом
    // тике (иначе окно нельзя скрыть, пока играет браузер).
    if (smtc.playing && !smtcWasPlaying) player.revealOverlay();
  } else if (smtcShown) {
    smtcShown = false;
    lastShownKey = '';
    if (state.qIndex >= 0) {
      const item = player.getCurrentItem();
      if (item) {
        if (player.hooks.onNowPlaying) player.hooks.onNowPlaying(item);
        player.setMode(item.kind === 'audio' ? 'music' : 'video');
        fileTitle.textContent = item.title + (item.artist ? ' — ' + item.artist : '');
      }
    } else {
      if (player.hooks.onNowPlaying) player.hooks.onNowPlaying(null);
      player.setMode('empty');
      fileTitle.textContent = 'Нет файла';
    }
  }
  smtcWasPlaying = show && smtc.playing;
  syncHooks();
}

// ——— Зеркало окна браузера ———

const BROWSER_RE =
  /chrome|chromium|edge|firefox|opera|brave|vivaldi|yandex|youtube|рутуб|rutube|браузер|browser|видео|video/i;

async function listBrowserWindows() {
  let wins = [];
  try {
    wins = await window.gp.desktop.windows();
  } catch (_) {
    wins = [];
  }
  return wins.filter((w) => w && w.name && BROWSER_RE.test(w.name));
}

async function autoStartMirror() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) return;
  const browsers = await listBrowserWindows();
  if (!browsers.length) return; // молча: в авто-режиме тосты не нужны
  mirror.sources = browsers;
  mirror.index = -1;
  await startMirror(browsers[0], true);
}

async function toggleMirror() {
  if (mirror.on) {
    if (mirror.index + 1 < mirror.sources.length) {
      mirror.auto = false;
      await startMirror(mirror.sources[mirror.index + 1]);
      return;
    }
    stopMirror();
    return;
  }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
    toast('Захват окна недоступен в этой системе');
    return;
  }
  const browsers = await listBrowserWindows();
  if (!browsers.length) {
    toast('Окно браузера не найдено — откройте YouTube в браузере');
    return;
  }
  mirror.sources = browsers;
  mirror.index = -1;
  mirror.auto = false;
  await startMirror(browsers[0]);
}

async function startMirror(source, fromAuto) {
  try {
    // getDisplayMedia + обработчик в основном процессе: подставляется окно
    // браузера, камера не затрагивается, системный пикер не показывается.
    await window.gp.desktop.use(source.id);
    const stream = await navigator.mediaDevices.getDisplayMedia({
      audio: false,
      video: {
        width: { ideal: 1280 },
        height: { ideal: 720 },
        frameRate: { ideal: 30 }
      }
    });
    clearMirrorTrack();
    if (!media.paused) media.pause(); // локальное воспроизведение уступает зеркалу
    mirror.on = true;
    mirror.auto = !!fromAuto;
    mirror.index = mirror.sources.indexOf(source);
    mirror.track = stream.getVideoTracks()[0] || null;
    if (mirror.track) {
      mirror.track.addEventListener('ended', () => stopMirror());
    }
    mirrorVideo.srcObject = stream;
    mirrorVideo.hidden = false;
    card.dataset.mirror = '1';
    player.setMode('video');
    fileTitle.textContent = source.name;
    player.revealOverlay();
    syncHooks();
    if (!fromAuto) toast('Зеркало: ' + source.name);
    mirrorVideo.play().catch(() => {});
  } catch (err) {
    if (!fromAuto) toast('Не удалось захватить окно браузера');
    stopMirror();
  }
}

function clearMirrorTrack() {
  if (mirror.track) {
    try {
      mirror.track.stop();
    } catch (_) {}
    mirror.track = null;
  }
}

function stopMirror() {
  mirror.attempted = true; // ручной стоп/сбой — авто не включает повторно до конца сессии
  clearMirrorTrack();
  mirrorVideo.srcObject = null;
  mirrorVideo.hidden = true;
  delete card.dataset.mirror;
  mirror.on = false;
  mirror.auto = false;
  mirror.sources = [];
  mirror.index = -1;
  refresh();
}

function isMirrorActive() {
  return mirror.on;
}

// ——— Инициализация ———

export function init() {
  if (window.gp.smtc && window.gp.smtc.on) {
    let lastSmtcError = null;
    window.gp.smtc.on((data) => {
      if (data && data.error) {
        // Ошибку моста показываем один раз — иначе молчание не диагностируется.
        if (browserEnabled() && data.error !== lastSmtcError) {
          lastSmtcError = data.error;
          toast('Фон браузера: ' + data.error, 5000);
        }
        return;
      }
      lastSmtcError = null;
      applySmtc(data);
    });
  }
  // Локальное воспроизведение всегда вытесняет браузерное состояние.
  media.addEventListener('play', refresh);
  media.addEventListener('pause', refresh);
  onSettingsChanged((key) => {
    if (key === 'browserMedia' || key === 'autoMirror') refresh();
  });
}

export { toggleMirror, isMirrorActive };
