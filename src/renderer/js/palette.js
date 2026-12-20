// Палитра поиска музыки (iTunes + Deezer через основной процесс).
import * as music from './music.js';
import { get, state } from './state.js';
import { icon } from './icons.js';

const mask = document.getElementById('paletteMask');
const input = document.getElementById('paletteInput');
const list = document.getElementById('paletteList');
const status = document.getElementById('paletteStatus');

let results = [];
let selected = 0;
let searchTimer = null;
let open = false;
let requestSeq = 0;

const PLACEHOLDER =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32">' +
      '<rect width="32" height="32" rx="6" fill="#22272d"/>' +
      '<path d="M13 22V11l7-1.7V19" fill="none" stroke="#6c757d" stroke-width="1.6"/>' +
      '<circle cx="11.4" cy="22" r="2.4" fill="#6c757d"/>' +
      '<circle cx="18.4" cy="19.4" r="2.4" fill="#6c757d"/></svg>'
  );

function fmtDur(ms) {
  if (!ms) return '';
  const s = Math.round(ms / 1000);
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

function currentPreviewId() {
  const item = state.qIndex >= 0 ? state.queue[state.qIndex] : null;
  return item && item.preview ? item.id : null;
}

function renderRows() {
  list.innerHTML = '';
  if (results.length) selected = Math.min(Math.max(selected, 0), results.length - 1);
  else selected = -1;

  const openRow = document.createElement('div');
  openRow.className = 'pr';
  openRow.innerHTML =
    '<img class="pr-art" src="' +
    PLACEHOLDER +
    '" alt="">' +
    '<div class="pr-meta"><div class="pr-title">Открыть файл…</div>' +
    '<div class="pr-artist">локальная музыка</div></div>' +
    '<span class="pr-src">файл</span>';
  openRow.addEventListener('click', () => {
    close();
    music.openAudioFiles();
  });
  list.appendChild(openRow);

  if (!results.length) {
    const note = document.createElement('div');
    note.className = 'pr empty-note';
    note.textContent =
      status.textContent === 'Поиск…' ? 'Поиск…' : input.value.trim().length >= 2 ? 'Ничего не найдено' : 'Введите название трека или исполнителя';
    list.appendChild(note);
    return;
  }

  const playingId = currentPreviewId();
  results.forEach((r, i) => {
    const row = document.createElement('div');
    row.className = 'pr' + (i === selected ? ' sel' : '') + (r.id === playingId ? ' playing' : '');
    row.innerHTML =
      '<img class="pr-art" alt="">' +
      '<div class="pr-meta"><div class="pr-title"></div><div class="pr-artist"></div></div>' +
      '<span class="pr-src">' +
      r.source +
      '</span><span class="pr-dur mono">' +
      fmtDur(r.durationMs) +
      '</span>';
    const img = row.querySelector('img');
    img.addEventListener('error', () => {
      img.src = PLACEHOLDER;
    });
    img.src = r.art || PLACEHOLDER;
    row.querySelector('.pr-title').textContent = r.title;
    row.querySelector('.pr-artist').textContent = r.artist;
    row.addEventListener('click', () => activate(i));
    row.addEventListener('pointerenter', () => {
      selected = i;
      syncSelection();
    });
    list.appendChild(row);
  });
}

function syncSelection() {
  const rows = list.querySelectorAll('.pr');
  rows.forEach((row, i) => {
    if (row.classList.contains('empty-note')) return;
    row.classList.toggle('sel', i === 0 ? selected < 0 : i - 1 === selected);
  });
}

function activate(i) {
  if (i < 0 || i >= results.length) return;
  music.playSearchResult(results[i]);
  close();
}

async function runSearch() {
  const term = input.value.trim();
  if (term.length < 2) {
    results = [];
    status.textContent = 'Enter — воспроизвести · Esc — закрыть';
    renderRows();
    return;
  }
  if (!get('apiEnabled')) {
    results = [];
    status.textContent = 'Поиск в сети выключен в настройках';
    renderRows();
    return;
  }
  const seq = ++requestSeq;
  status.textContent = 'Поиск…';
  renderRows();
  try {
    const data = await window.gp.music.search(term, {
      source: get('apiSource'),
      enabled: get('apiEnabled'),
      limit: 14
    });
    if (seq !== requestSeq) return;
    results = (data && data.results) || [];
    status.textContent = results.length
      ? 'Enter — воспроизвести · Esc — закрыть'
      : data && data.error === 'network'
        ? 'Источники недоступны'
        : 'Enter — воспроизвести · Esc — закрыть';
    selected = 0;
    renderRows();
  } catch (_) {
    if (seq !== requestSeq) return;
    results = [];
    status.textContent = 'Ошибка поиска';
    renderRows();
  }
}

export function isPaletteOpen() {
  return open;
}

export function closePalette() {
  if (!open) return;
  open = false;
  mask.classList.remove('open');
  mask.hidden = true;
  requestSeq++;
}

export function openPalette() {
  if (open) return;
  open = true;
  results = [];
  selected = 0;
  input.value = '';
  status.textContent = 'Enter — воспроизвести · Esc — закрыть';
  mask.hidden = false;
  mask.classList.add('open');
  renderRows();
  requestAnimationFrame(() => input.focus());
}

export function initPalette() {
  const iconEl = document.getElementById('paletteIcon');
  if (iconEl) iconEl.innerHTML = icon('search');

  mask.addEventListener('pointerdown', (e) => {
    if (e.target === mask) closePalette();
  });

  input.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(runSearch, 350);
  });

  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      closePalette();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      selected = Math.min(results.length - 1, selected + 1);
      renderRows();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      selected = Math.max(-1, selected - 1);
      renderRows();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      activate(selected);
    }
  });
}
