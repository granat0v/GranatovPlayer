// Плеер: единый медиа-элемент, очередь, транспорт, субтитры, HUD.
import { state, get, set } from './state.js';
import { toast } from './toast.js';
import { icon } from './icons.js';
import { schedule } from './regions.js';

const card = document.getElementById('card');
const media = document.getElementById('media');
const stage = document.getElementById('stage');
const fileTitle = document.getElementById('fileTitle');
const seekEl = document.getElementById('seek');
const seekFill = document.getElementById('seekFill');
const seekThumb = document.getElementById('seekThumb');
const seekTip = document.getElementById('seekTip');
const tCur = document.getElementById('tCur');
const tDur = document.getElementById('tDur');
const edgeFill = document.getElementById('edgeFill');
const hud = document.getElementById('hud');
const btnPlay = document.getElementById('btnPlay');
const btnPlayMusic = document.getElementById('btnPlayMusic');
const btnPrev = document.getElementById('btnPrev');
const btnNext = document.getElementById('btnNext');
const btnPrevV = document.getElementById('btnPrevV');
const btnNextV = document.getElementById('btnNextV');
const btnMute = document.getElementById('btnMute');
const volFill = document.getElementById('volFill');
const volTrack = document.querySelector('.vol-track');
const btnSubs = document.getElementById('btnSubs');
const btnSpeed = document.getElementById('btnSpeed');
const speedLabel = document.getElementById('speedLabel');
const btnPip = document.getElementById('btnPip');
const btnFull = document.getElementById('btnFull');
const btnMore = document.getElementById('btnMore');

export const hooks = {
  onNowPlaying: null, // (item) => void — заполняет карточку «сейчас играет»
  browserControl: null // (cmd) => void — браузерное воспроизведение: playpause|next|prev|stop
};

let subTrack = null;
let subUrl = null;
let hideTimer = null;
let pendingSeek = 0;
let lastPosSave = 0;

const subStyle = document.createElement('style');
document.head.appendChild(subStyle);

// ——— утилиты ———

export function toFileUrl(p) {
  const norm = String(p).replace(/\\/g, '/');
  const parts = norm.split('/').map((seg, i) => (i === 0 && /^[A-Za-z]:$/.test(seg) ? seg : encodeURIComponent(seg)));
  return 'file:///' + parts.join('/');
}

export function fileName(p) {
  const base = String(p).replace(/\\/g, '/').split('/').pop() || '';
  return decodeURIComponent(base.replace(/\.[^.]+$/, ''));
}

export function fmtTime(sec) {
  if (!isFinite(sec) || sec < 0) sec = 0;
  const s = Math.floor(sec % 60);
  const m = Math.floor((sec / 60) % 60);
  const h = Math.floor(sec / 3600);
  const mm = h ? String(m).padStart(2, '0') : String(m);
  return (h ? h + ':' : '') + mm + ':' + String(s).padStart(2, '0');
}

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

function hasDuration() {
  return isFinite(media.duration) && media.duration > 0;
}

// ——— HUD ———

function showHud(content, asText) {
  hud.innerHTML = asText
    ? '<span class="hud-text mono">' + content + '</span>'
    : icon(content, 42);
  hud.classList.remove('show');
  void hud.offsetWidth;
  hud.classList.add('show');
}

// ——— режимы ———

export function setMode(mode) {
  if (state.mode === mode) return;
  state.mode = mode;
  card.dataset.mode = mode;
  window.gp.overlay.setMode(mode);
  schedule();
}

// ——— очередь ———

function updateTransport() {
  const has = state.queue.length > 0;
  const atStart = state.qIndex <= 0;
  const atEnd = state.qIndex >= state.queue.length - 1;
  for (const b of [btnPrev, btnPrevV]) b.setAttribute('aria-disabled', String(!has || atStart));
  for (const b of [btnNext, btnNextV]) b.setAttribute('aria-disabled', String(!has || atEnd));
}

function loadIndex(i, autoplay) {
  const item = state.queue[i];
  if (!item) return;
  state.qIndex = i;

  media.src = item.src;
  media.load();
  setMode(item.kind === 'audio' ? 'music' : 'video');
  fileTitle.textContent = item.title + (item.artist ? ' — ' + item.artist : '');
  pendingSeek = 0;
  if (item.path && get('resume')) {
    const pos = (get('positions') || {})[item.path];
    if (pos && pos.t > 15) pendingSeek = pos.t;
  }
  if (hooks.onNowPlaying) hooks.onNowPlaying(item);
  updateTransport();
  if (autoplay) {
    media.play().catch(() => {
      poke(true);
    });
  }
}

// Показать оверлей, если он скрыт: воспроизведение должно быть видно
// (поведение «картинка в картинке» — видео/музыка всплывают при старте).
export function revealOverlay() {
  try {
    if (window.gp && window.gp.window && typeof window.gp.window.show === 'function') {
      window.gp.window.show();
    }
  } catch (_) {
    /* ignore */
  }
}

export function addAndPlay(items) {
  if (!items || !items.length) return;
  revealOverlay();
  if (state.qIndex >= 0 && state.queue.length) {
    const at = state.qIndex + 1;
    state.queue.splice(at, 0, ...items);
    loadIndex(at, true);
  } else {
    state.queue = items.slice();
    loadIndex(0, true);
  }
  updateTransport();
}

export function getCurrentItem() {
  return state.qIndex >= 0 ? state.queue[state.qIndex] : null;
}

export function next() {
  if (hooks.browserControl) {
    hooks.browserControl('next');
    return;
  }
  if (state.qIndex < state.queue.length - 1) loadIndex(state.qIndex + 1, true);
}

export function prev() {
  if (hooks.browserControl) {
    hooks.browserControl('prev');
    return;
  }
  if (media.currentTime > 3) {
    media.currentTime = 0;
    return;
  }
  if (state.qIndex > 0) loadIndex(state.qIndex - 1, true);
}

export function stop() {
  media.pause();
  media.currentTime = 0;
}

// ——— воспроизведение ———

export function togglePlay() {
  if (hooks.browserControl) {
    hooks.browserControl('playpause');
    return;
  }
  if (state.qIndex < 0) return;
  if (media.paused) {
    revealOverlay();
    media.play().catch(() => {});
  } else media.pause();
}

export function seekBy(delta) {
  if (!hasDuration()) return;
  media.currentTime = clamp(media.currentTime + delta, 0, media.duration - 0.05);
  flashTime();
}

function flashTime() {
  showHud(fmtTime(media.currentTime), true);
}

export function bumpVolume(delta) {
  media.muted = false;
  media.volume = clamp(media.volume + delta, 0, 1);
  volFill.style.width = Math.round(media.volume * 100) + '%';
  showHud(Math.round(media.volume * 100) + '%', true);
  clearTimeout(bumpVolume._t);
  bumpVolume._t = setTimeout(() => set('volume', media.volume), 600);
}

export function toggleMute() {
  media.muted = !media.muted;
  updateVolumeUi();
  showHud(media.muted ? 'Без звука' : Math.round(media.volume * 100) + '%', true);
}

function updateVolumeUi() {
  const off = media.muted || media.volume === 0;
  btnMute.innerHTML = icon(off ? 'volumeOff' : 'volume');
  btnMute.setAttribute('aria-pressed', String(media.muted));
  volFill.style.width = (off ? 0 : media.volume * 100) + '%';
}

// ——— показ и скрытие панели ———

export function poke(permanent) {
  card.classList.add('controls-on', 'handles-on');
  clearTimeout(hideTimer);
  const autoHide = get('autoHideControls');
  if (!permanent && autoHide && !media.paused && state.mode === 'video') {
    hideTimer = setTimeout(() => {
      card.classList.remove('controls-on', 'handles-on');
    }, 2200);
  }
}

function pokeIfIdle() {
  const visible = card.classList.contains('controls-on');
  if (!visible || !media.paused) poke(media.paused);
}

// ——— субтитры ———

function srtToVtt(srt) {
  return (
    'WEBVTT\n\n' +
    String(srt)
      .replace(/\r/g, '')
      .replace(/^\d+\s*$/gm, '')
      .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2')
  );
}

function applySubState() {
  const tracks = media.textTracks;
  for (let i = 0; i < tracks.length; i++) {
    tracks[i].mode = subTrack && get('subOn') ? 'showing' : 'disabled';
  }
  btnSubs.setAttribute('aria-pressed', String(!!(subTrack && get('subOn'))));
}

function applySubSize() {
  const n = Number(get('subSize')) || 1;
  subStyle.textContent = '#media::cue{font-size:' + Math.round(n * 100) + '%}';
}

export async function loadSubtitlesFile(path) {
  await loadSubtitles(path);
}

async function loadSubtitles(path) {
  try {
    const text = await window.gp.file.readText(path);
    const vtt = /\.vtt$/i.test(path) ? text : srtToVtt(text);
    if (subUrl) URL.revokeObjectURL(subUrl);
    subUrl = URL.createObjectURL(new Blob([vtt], { type: 'text/vtt' }));
    if (subTrack) subTrack.remove();
    subTrack = document.createElement('track');
    subTrack.kind = 'subtitles';
    subTrack.label = 'Субтитры';
    subTrack.src = subUrl;
    media.appendChild(subTrack);
    subTrack.addEventListener('load', () => applySubState(), { once: true });
    setTimeout(applySubState, 120);
    toast('Субтитры подключены');
  } catch (err) {
    toast('Не удалось прочитать субтитры');
  }
}

export async function openSubtitlesDialog() {
  const paths = await window.gp.dialog.open('subtitles');
  if (paths[0]) await loadSubtitles(paths[0]);
}

export function toggleSubs() {
  if (!subTrack) {
    openSubtitlesDialog();
    return;
  }
  set('subOn', !get('subOn'));
}

// ——— открытые файлы ———

export async function openVideoFiles() {
  const paths = await window.gp.dialog.open('video');
  if (paths.length) addVideoPaths(paths);
}

export function addVideoPaths(paths) {
  const items = paths.map((p) => ({
    src: toFileUrl(p),
    path: p,
    kind: 'video',
    title: fileName(p),
    artist: ''
  }));
  addAndPlay(items);
}

// ——— перемотка ———

function seekRatio(ratio) {
  if (!hasDuration()) return;
  media.currentTime = clamp(ratio * media.duration, 0, media.duration - 0.05);
}

function updateProgress() {
  const dur = media.duration || 0;
  const cur = media.currentTime || 0;
  const pct = dur ? Math.min(100, (cur / dur) * 100) : 0;
  seekFill.style.width = pct + '%';
  seekThumb.style.left = pct + '%';
  edgeFill.style.width = pct + '%';
  tCur.textContent = fmtTime(cur);
  if (dur) tDur.textContent = fmtTime(dur);

  const item = getCurrentItem();
  if (item && item.path && get('resume') && Date.now() - lastPosSave > 5000) {
    lastPosSave = Date.now();
    const positions = Object.assign({}, get('positions') || {});
    positions[item.path] = { t: cur, at: Date.now() };
    const entries = Object.entries(positions).sort((a, b) => b[1].at - a[1].at);
    const trimmed = Object.fromEntries(entries.slice(0, 60));
    set('positions', trimmed);
  }
}

// ——— инициализация ———

export function init() {
  // Иконки кнопок транспорта.
  btnPlay.innerHTML = icon('play', 17);
  btnPlayMusic.innerHTML = icon('play', 17);
  btnPrev.innerHTML = icon('prev');
  btnNext.innerHTML = icon('next');
  btnPrevV.innerHTML = icon('prev');
  btnNextV.innerHTML = icon('next');
  btnSubs.innerHTML = icon('subtitles');
  btnPip.innerHTML = icon('pip');
  btnFull.innerHTML = icon('expand');
  btnMore.innerHTML = icon('more');
  updateVolumeUi();

  media.volume = typeof get('volume') === 'number' ? get('volume') : 0.8;
  applySubSize();

  // Кнопки пустого состояния.
  document.getElementById('btnOpenVideo').addEventListener('click', () => openVideoFiles());
  document
    .getElementById('btnOpenAudio')
    .addEventListener('click', () => import('./music.js').then((m) => m.openAudioFiles()));

  if (!document.pictureInPictureEnabled) btnPip.hidden = true;

  // Кнопки.
  btnPlay.addEventListener('click', togglePlay);
  btnPlayMusic.addEventListener('click', togglePlay);
  for (const b of [btnPrev, btnPrevV]) b.addEventListener('click', prev);
  for (const b of [btnNext, btnNextV]) b.addEventListener('click', next);
  btnMute.addEventListener('click', toggleMute);
  btnSubs.addEventListener('click', () => {
    if (!subTrack) {
      openSubtitlesDialog();
      return;
    }
    import('./menu.js').then(({ showMenu }) => {
      const r = btnSubs.getBoundingClientRect();
      const cr = card.getBoundingClientRect();
      showMenu(
        [
          {
            label: 'Показывать',
            checked: !!get('subOn'),
            onClick: () => set('subOn', !get('subOn'))
          },
          { label: 'Открыть файл…', onClick: openSubtitlesDialog },
          { sep: true },
          {
            label: 'Размер',
            submenu: [0.85, 1, 1.25, 1.5].map((v) => ({
              label: Math.round(v * 100) + '%',
              checked: Number(get('subSize')) === v,
              onClick: () => {
                set('subSize', v);
                applySubSize();
              }
            }))
          }
        ],
        { x: r.left - cr.left, y: r.top - cr.top - 8 }
      );
    });
  });

  btnSpeed.addEventListener('click', () => {
    import('./menu.js').then(({ showMenu }) => {
      const r = btnSpeed.getBoundingClientRect();
      const cr = card.getBoundingClientRect();
      showMenu(
        [0.5, 0.75, 1, 1.25, 1.5, 2].map((v) => ({
          label: v + '×',
          checked: media.playbackRate === v,
          onClick: () => {
            media.playbackRate = v;
            speedLabel.textContent = v + '×';
          }
        })),
        { x: r.left - cr.left - 40, y: r.top - cr.top - 8 }
      );
    });
  });

  btnPip.addEventListener('click', enterPip);
  btnFull.addEventListener('click', () => window.gp.window.fullscreenToggle());

  btnMore.addEventListener('click', () => {
    import('./menu.js').then(({ showMenu }) => {
      const r = btnMore.getBoundingClientRect();
      const cr = card.getBoundingClientRect();
      showMenu(
        [
          { label: 'Открыть видео…', onClick: openVideoFiles },
          {
            label: 'Открыть музыку…',
            onClick: () => import('./music.js').then((m) => m.openAudioFiles())
          },
          { label: 'Субтитры…', onClick: openSubtitlesDialog },
          { sep: true },
          {
            label: 'Повтор',
            checked: media.loop,
            onClick: () => {
              media.loop = !media.loop;
            }
          },
          {
            label: 'Картинка в картинке',
            onClick: enterPip
          },
          { label: 'Настройки…', onClick: () => document.dispatchEvent(new CustomEvent('gp:open-settings')) }
        ],
        { x: r.left - cr.left - 160, y: r.top - cr.top - 8 }
      );
    });
  });

  // События медиа.
  media.addEventListener('play', () => {
    btnPlay.innerHTML = icon('pause', 17);
    btnPlayMusic.innerHTML = icon('pause', 17);
    showHud('play');
    poke();
  });
  media.addEventListener('pause', () => {
    btnPlay.innerHTML = icon('play', 17);
    btnPlayMusic.innerHTML = icon('play', 17);
    showHud('pause');
    poke(true);
  });
  media.addEventListener('timeupdate', updateProgress);
  media.addEventListener('durationchange', updateProgress);
  media.addEventListener('loadedmetadata', () => {
    if (pendingSeek && hasDuration() && pendingSeek < media.duration - 10) {
      media.currentTime = pendingSeek;
    }
    pendingSeek = 0;
    updateProgress();
  });
  media.addEventListener('ended', () => {
    if (state.qIndex < state.queue.length - 1 && !media.loop) next();
  });
  media.addEventListener('error', () => {
    if (media.src) toast('Не удалось воспроизвести файл');
  });

  // Наведение на сцену показывает управление.
  card.addEventListener('pointermove', pokeIfIdle);
  card.addEventListener('pointerleave', () => {
    if (get('autoHideControls') && !media.paused) {
      card.classList.remove('controls-on', 'handles-on');
    }
  });

  // Клик по видео — пауза, двойной — во весь экран.
  stage.addEventListener('click', (e) => {
    if (state.mode !== 'video') return;
    if (e.target.closest('.controls, .menu, .sheet, .palette, button')) return;
    togglePlay();
    poke(true);
  });
  stage.addEventListener('dblclick', (e) => {
    if (state.mode !== 'video') return;
    if (e.target.closest('.controls, button')) return;
    window.gp.window.fullscreenToggle();
  });

  // Ползунок перемотки.
  let scrubbing = false;
  const trackRect = () => seekEl.querySelector('.seek-track').getBoundingClientRect();
  const applyScrub = (e) => {
    const r = trackRect();
    const ratio = clamp((e.clientX - r.left) / r.width, 0, 1);
    seekFill.style.width = ratio * 100 + '%';
    seekThumb.style.left = ratio * 100 + '%';
    seekTip.hidden = false;
    seekTip.textContent = fmtTime(ratio * (media.duration || 0));
    seekTip.style.left = clamp(e.clientX - r.left, 24, r.width - 24) + 'px';
    if (hasDuration()) media.currentTime = ratio * media.duration;
  };
  seekEl.addEventListener('pointerdown', (e) => {
    if (!hasDuration()) return;
    scrubbing = true;
    seekEl.classList.add('scrub');
    seekEl.setPointerCapture(e.pointerId);
    applyScrub(e);
  });
  seekEl.addEventListener('pointermove', (e) => {
    if (scrubbing) applyScrub(e);
  });
  seekEl.addEventListener('pointerup', (e) => {
    scrubbing = false;
    seekEl.classList.remove('scrub');
    seekTip.hidden = true;
    try {
      seekEl.releasePointerCapture(e.pointerId);
    } catch (_) {
      /* ignore */
    }
  });

  // Колесо: перемотка по видео, громкость — над регулятором.
  stage.addEventListener(
    'wheel',
    (e) => {
      if (e.target.closest('.vol')) {
        e.preventDefault();
        bumpVolume(e.deltaY < 0 ? 0.05 : -0.05);
        return;
      }
      if (state.mode !== 'video' || !hasDuration()) return;
      e.preventDefault();
      seekBy(e.deltaY > 0 ? -Number(get('seekStep') || 5) : Number(get('seekStep') || 5));
    },
    { passive: false }
  );

  // Громкость перетаскиванием.
  let volDrag = false;
  const applyVol = (e) => {
    const r = volTrack.getBoundingClientRect();
    media.muted = false;
    media.volume = clamp((e.clientX - r.left) / r.width, 0, 1);
    updateVolumeUi();
  };
  volTrack.addEventListener('pointerdown', (e) => {
    volDrag = true;
    volTrack.setPointerCapture(e.pointerId);
    applyVol(e);
  });
  volTrack.addEventListener('pointermove', (e) => volDrag && applyVol(e));
  volTrack.addEventListener('pointerup', (e) => {
    volDrag = false;
    set('volume', media.volume);
    try {
      volTrack.releasePointerCapture(e.pointerId);
    } catch (_) {
      /* ignore */
    }
  });

  // Сквозная линия: клик — перемотка (удобно в музыкальном режиме).
  const edge = document.getElementById('edge');
  edge.addEventListener('pointerdown', (e) => {
    if (!hasDuration()) return;
    const r = edge.getBoundingClientRect();
    seekRatio(clamp((e.clientX - r.left) / r.width, 0, 1));
  });

  // Настройки, влияющие на плеер.
  window.gp.settings.onChanged(({ key, value }) => {
    if (key === 'volume') {
      media.volume = value;
      updateVolumeUi();
    } else if (key === 'subOn') {
      applySubState();
    } else if (key === 'subSize') {
      applySubSize();
    } else if (key === 'seekStep') {
      /* читается на месте */
    }
  });
}

export async function enterPip() {
  if (!document.pictureInPictureEnabled || state.qIndex < 0) {
    toast('Режим «картинка в картинке» недоступен');
    return;
  }
  try {
    if (document.pictureInPictureElement) await document.exitPictureInPicture();
    else await media.requestPictureInPicture();
  } catch (_) {
    toast('Не удалось включить «картинка в картинке»');
  }
}
