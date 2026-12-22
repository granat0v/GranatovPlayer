// Фоновое воспроизведение браузера (YouTube, RuTube и т.п. поверх игр).
// Две части:
//  1) Контроллер — данные из системных SMTC-сессий Windows (мост в
//     media-bridge.ps1) наполняют карточку «Сейчас играет»: название,
//     обложка, бегущая строка, кнопки play/pause/prev/next уходят в
//     системные медиа-клавиши — их слушает тот источник, что играет.
//  2) Зеркало — живая картинка окна браузера поверх игр (захват окна).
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
let mirror = { on: false, sources: [], index: -1, track: null };

function localActive() {
  return state.qIndex >= 0 && !media.paused;
}

function browserEnabled() {
  return get('browserMedia') !== false;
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
  if (mirror.on) {
    syncHooks();
    return;
  }
  const show = browserEnabled() && smtc.active && !localActive();
  if (show) {
    if (!smtcShown) {
      smtcShown = true;
      player.setMode('music');
    }
    const artist = [smtc.artist, smtc.album].filter(Boolean).join(' · ');
    showExternalNowPlaying(smtc.title || 'Сейчас играет', artist, smtc.thumbUrl);
    fileTitle.textContent = smtc.title || 'Браузер';
    // Показываем оверлей один раз — при старте воспроизведения, а не на каждом
    // тике (иначе окно нельзя скрыть, пока играет браузер).
    if (smtc.playing && !smtcWasPlaying) player.revealOverlay();
  } else if (smtcShown) {
    smtcShown = false;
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

async function toggleMirror() {
  if (mirror.on) {
    if (mirror.index + 1 < mirror.sources.length) {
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
  let wins = [];
  try {
    wins = await window.gp.desktop.windows();
  } catch (_) {
    wins = [];
  }
  const browsers = wins.filter((w) => w && w.name && BROWSER_RE.test(w.name));
  if (!browsers.length) {
    toast('Окно браузера не найдено — откройте YouTube в браузере');
    return;
  }
  mirror.sources = browsers;
  mirror.index = -1;
  await startMirror(browsers[0]);
}

async function startMirror(source) {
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
    mirror.index = mirror.sources.indexOf(source);
    mirror.track = stream.getVideoTracks()[0] || null;
    if (mirror.track) {
      mirror.track.addEventListener('ended', () => stopMirror());
    }
    mirrorVideo.srcObject = stream;
    mirrorVideo.hidden = false;
    card.dataset.mirror = '1';
    player.setMode('video');
    fileTitle.textContent = 'Зеркало: ' + source.name;
    player.revealOverlay();
    syncHooks();
    toast('Зеркало: ' + source.name);
    mirrorVideo.play().catch(() => {});
  } catch (err) {
    toast('Не удалось захватить окно браузера');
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
  clearMirrorTrack();
  mirrorVideo.srcObject = null;
  mirrorVideo.hidden = true;
  delete card.dataset.mirror;
  mirror.on = false;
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
    if (key === 'browserMedia') refresh();
  });
}

export { toggleMirror, isMirrorActive };
