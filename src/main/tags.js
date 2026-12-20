'use strict';
// Чтение ID3/тегов локальных аудиофайлов (music-metadata — чистый JS, ESM).
let mmPromise = null;

async function readTags(filePath) {
  try {
    if (!mmPromise) mmPromise = import('music-metadata');
    const mm = await mmPromise;
    const meta = await mm.parseFile(filePath, { duration: true });
    const common = meta.common;
    let art = null;
    const pic = common.picture && common.picture[0];
    if (pic && pic.data) {
      const buf = Buffer.from(pic.data);
      art = 'data:' + (pic.format || 'image/jpeg') + ';base64,' + buf.toString('base64');
    }
    return {
      title: common.title || null,
      artist: common.artist || null,
      album: common.album || null,
      art,
      durationMs: meta.format.duration ? Math.round(meta.format.duration * 1000) : null
    };
  } catch (err) {
    return { error: String((err && err.message) || err) };
  }
}

module.exports = { readTags };
