// Перетаскивание файлов в окно: видео, музыка, субтитры.
import { addVideoPaths, loadSubtitlesFile } from './player.js';
import { addAudioPaths } from './music.js';
import { toast } from './toast.js';

const AUDIO_EXT = ['mp3', 'flac', 'ogg', 'opus', 'm4a', 'wav', 'aac', 'wma'];
const VIDEO_EXT = ['mp4', 'mkv', 'webm', 'mov', 'avi', 'm4v', 'ts', 'flv'];
const SUB_EXT = ['srt', 'vtt', 'ass', 'ssa'];

function extOf(name) {
  const m = /\.([^.]+)$/.exec(name || '');
  return m ? m[1].toLowerCase() : '';
}

export function initDnd() {
  const card = document.getElementById('card');

  card.addEventListener('dragover', (e) => {
    e.preventDefault();
    card.classList.add('dropping');
  });
  card.addEventListener('dragleave', (e) => {
    if (!card.contains(e.relatedTarget)) card.classList.remove('dropping');
  });
  card.addEventListener('drop', async (e) => {
    e.preventDefault();
    card.classList.remove('dropping');
    const files = Array.from(e.dataTransfer.files || []);
    if (!files.length) return;

    const videos = [];
    const audios = [];
    let lastSub = null;
    for (const f of files) {
      const ext = extOf(f.name);
      if (VIDEO_EXT.includes(ext)) videos.push(f.path);
      else if (AUDIO_EXT.includes(ext)) audios.push(f.path);
      else if (SUB_EXT.includes(ext)) lastSub = f.path;
    }

    if (videos.length) addVideoPaths(videos);
    if (audios.length) await addAudioPaths(audios);
    if (lastSub) await loadSubtitlesFile(lastSub);
    if (!videos.length && !audios.length && !lastSub) toast('Формат не поддерживается');
  });
}
