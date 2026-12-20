'use strict';
// Поиск музыки: iTunes Search (без ключа) + Deezer (без ключа).
// Оба источника вызываются из основного процесса, поэтому CORS не помеха.
// Результаты кэшируются, запросы не чаще одного в 300 мс (лимит Apple ~20/мин).

const TTL = 5 * 60 * 1000;
const MAX_CACHE = 120;
const cache = new Map();
let lastCallAt = 0;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchJson(url) {
  const wait = 300 - (Date.now() - lastCallAt);
  if (wait > 0) await sleep(wait);
  lastCallAt = Date.now();
  const res = await fetch(url, {
    headers: { 'User-Agent': 'GranatovPlayer/1.0', Accept: 'application/json' }
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

// iTunes отдаёт обложку 100×100 — увеличиваем до 600×600 (давняя, но рабочая приёмка CDN).
function upsizeArtwork(url) {
  return String(url)
    .replace(/^http:/, 'https:')
    .replace(/100x100bb/, '600x600bb')
    .replace(/100x100-75/, '600x600-75');
}

async function searchItunes(term, limit) {
  const url =
    'https://itunes.apple.com/search?media=music&entity=song&limit=' +
    limit +
    '&term=' +
    encodeURIComponent(term);
  const data = await fetchJson(url);
  return (data.results || [])
    .filter((r) => r.trackName)
    .map((r) => ({
      id: 'it-' + r.trackId,
      source: 'iTunes',
      title: r.trackName,
      artist: r.artistName || '',
      album: r.collectionName || '',
      art: r.artworkUrl100 ? upsizeArtwork(r.artworkUrl100) : null,
      preview: r.previewUrl ? String(r.previewUrl).replace(/^http:/, 'https:') : null,
      durationMs: r.trackTimeMillis || null
    }));
}

async function searchDeezer(term, limit) {
  const url = 'https://api.deezer.com/search?limit=' + limit + '&q=' + encodeURIComponent(term);
  const data = await fetchJson(url);
  return (data.data || []).map((r) => ({
    id: 'dz-' + r.id,
    source: 'Deezer',
    title: r.title || '',
    artist: (r.artist && r.artist.name) || '',
    album: (r.album && r.album.title) || '',
    art: (r.album && (r.album.cover_big || r.album.cover_medium)) || null,
    preview: r.preview || null,
    durationMs: r.duration ? r.duration * 1000 : null
  }));
}

function dedupe(list) {
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const key = (item.title + '|' + item.artist).toLowerCase().replace(/\s+/g, ' ').trim();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

async function search(term, opts) {
  const limit = Math.min(25, Math.max(1, (opts && opts.limit) || 12));
  const source = (opts && opts.source) || 'both';
  if (opts && opts.enabled === false) {
    return { results: [], error: 'disabled' };
  }
  const key = term.trim().toLowerCase() + '|' + source + '|' + limit;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return { results: hit.results };

  const jobs = [];
  if (source !== 'deezer') jobs.push(searchItunes(term, limit));
  if (source !== 'itunes') jobs.push(searchDeezer(term, limit));
  if (!jobs.length) return { results: [], error: 'source' };

  const settled = await Promise.allSettled(jobs);
  const ok = settled.filter((s) => s.status === 'fulfilled');
  if (!ok.length) return { results: [], error: 'network' };

  const results = dedupe(ok.flatMap((s) => s.value)).slice(0, limit);
  cache.set(key, { at: Date.now(), results });
  if (cache.size > MAX_CACHE) {
    const oldest = cache.keys().next().value;
    cache.delete(oldest);
  }
  return { results };
}

// Обложка для локального трека без тегов — подбор по названию и исполнителю.
async function enrichArt(title, artist) {
  const term = [artist, title].filter(Boolean).join(' ').trim();
  if (!term) return null;
  try {
    const { results } = await search(term, { limit: 1, source: 'itunes', enabled: true });
    return results[0] ? results[0].art : null;
  } catch (_) {
    return null;
  }
}

function clearCache() {
  cache.clear();
}

module.exports = { search, enrichArt, clearCache };
