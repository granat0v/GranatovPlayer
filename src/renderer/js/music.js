// Музыкальный режим: карточка «сейчас играет», локальные файлы, поиск.
import * as player from './player.js';
import { get } from './state.js';
import { toast } from './toast.js';
import { icon } from './icons.js';
import { updateMarquee } from './marquee.js';
import { openPalette } from './palette.js';

const npArt = document.getElementById('npArt');
const npTitleWrap = document.getElementById('npTitleWrap');
const npTitle = document.getElementById('npTitle');
const npArtist = document.getElementById('npArtist');

const PLACEHOLDER_ART =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64">' +
      '<rect width="64" height="64" rx="10" fill="#1a1e23"/>' +
      '<path d="M27 44V22l14-3.4V39" fill="none" stroke="#6c757d" stroke-width="3" stroke-linecap="round"/>' +
      '<circle cx="23.5" cy="44" r="4.6" fill="#6c757d"/>' +
      '<circle cx="37.5" cy="39.4" r="4.6" fill="#6c757d"/></svg>'
  );

function updateNowPlaying(item) {
  if (!item || item.kind !== 'audio') {
    npTitle.textContent = 'Ничего не играет';
    npArtist.textContent = '';
    npArt.src = PLACEHOLDER_ART;
    return;
  }
  npTitle.textContent = item.title;
  npArtist.textContent = [item.artist, item.album].filter(Boolean).join(' · ');
  npArt.src = item.art || PLACEHOLDER_ART;
  requestAnimationFrame(() => updateMarquee(npTitleWrap));
}

// Карточка из браузерного воспроизведения (SMTC): тот же DOM, что и у локальной музыки.
export function showExternalNowPlaying(title, artist, art) {
  npTitle.textContent = title || 'Сейчас играет';
  npArtist.textContent = artist || '';
  npArt.src = art || PLACEHOLDER_ART;
  requestAnimationFrame(() => updateMarquee(npTitleWrap));
}

export async function openAudioFiles() {
  const paths = await window.gp.dialog.open('audio');
  if (paths.length) await addAudioPaths(paths);
}

export async function addAudioPaths(paths) {
  const items = [];
  for (const p of paths) {
    let tags = {};
    try {
      tags = await window.gp.music.tags(p, { enrich: get('enrichLocal') });
    } catch (_) {
      tags = {};
    }
    items.push({
      src: player.toFileUrl(p),
      path: p,
      kind: 'audio',
      title: (tags && tags.title) || player.fileName(p),
      artist: (tags && tags.artist) || '',
      album: (tags && tags.album) || '',
      art: (tags && tags.art) || null
    });
  }
  if (items.length) player.addAndPlay(items);
}

// Воспроизведение результата поиска (30-секундное превью из API).
export function playSearchResult(result) {
  if (!result.preview) {
    toast('У трека нет превью');
    return;
  }
  player.addAndPlay([
    {
      src: result.preview,
      kind: 'audio',
      title: result.title,
      artist: result.artist,
      album: result.album || '',
      art: result.art || null,
      id: result.id,
      preview: true
    }
  ]);
}

export function init() {
  document.getElementById('btnSearch').innerHTML = icon('search');
  document.getElementById('btnOpenMusic').innerHTML = icon('folder');

  document.getElementById('btnSearch').addEventListener('click', () => openPalette());
  document.getElementById('btnOpenMusic').addEventListener('click', () => openAudioFiles());

  // Карточка «сейчас играет» заполняется плеером.
  player.hooks.onNowPlaying = updateNowPlaying;
  npArt.src = PLACEHOLDER_ART;

  window.addEventListener('resize', () => updateMarquee(npTitleWrap));
}
