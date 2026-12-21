// Точка входа рендерера.
import { loadSettings, get, set, onSettingsChanged, state } from './state.js';
import { initRegions, schedule } from './regions.js';
import { initChrome } from './chrome.js';
import * as player from './player.js';
import * as music from './music.js';
import * as browser from './browser-media.js';
import { showMenu, hideMenu, isMenuOpen } from './menu.js';
import { initSettingsPanel, openSettings, isSettingsOpen, closeSettings } from './settings-panel.js';
import { initPalette, closePalette, isPaletteOpen, openPalette } from './palette.js';
import { initKeys } from './keys.js';
import { initDnd } from './dnd.js';
import { toast } from './toast.js';

// Ошибки интерфейса — в лог основного процесса (не молча).
window.addEventListener('error', (e) => {
  try {
    window.gp.log.write('error: ' + e.message + ' @ ' + (e.filename || '') + ':' + (e.lineno || ''));
  } catch (_) {
    /* нет моста — нечего писать */
  }
});
window.addEventListener('unhandledrejection', (e) => {
  try {
    const reason = e.reason && e.reason.stack ? e.reason.stack : String(e.reason);
    window.gp.log.write('unhandledrejection: ' + reason);
  } catch (_) {
    /* ignore */
  }
});

function hotkeyLabel(accel) {
  return String(accel || '')
    .replace('CommandOrControl', 'Ctrl')
    .replace('MediaPlayPause', 'Play/Pause')
    .replace('MediaNextTrack', 'Next')
    .replace('MediaPreviousTrack', 'Prev');
}

function wireContextMenu() {
  const card = document.getElementById('card');
  card.addEventListener('contextmenu', (e) => {
    if (e.target.closest('input, textarea')) return;
    e.preventDefault();
    if (isPaletteOpen()) return;

    const playing = state.qIndex >= 0 && !document.getElementById('media').paused;
    const themeNames = { glass: 'Стекло', graphite: 'Графит', midnight: 'Ночь', paper: 'Бумага' };
    const clickNames = { auto: 'Авто', interactive: 'Интерактивно', passthrough: 'Сквозь' };

    showMenu(
      [
        {
          label: playing ? 'Пауза' : 'Воспроизвести',
          kbd: 'Space',
          onClick: () => player.togglePlay()
        },
        { label: 'Открыть видео…', kbd: 'O', onClick: () => player.openVideoFiles() },
        { label: 'Открыть музыку…', onClick: () => music.openAudioFiles() },
        { label: 'Субтитры…', onClick: () => player.openSubtitlesDialog() },
        {
          label: 'Зеркало браузера',
          checked: browser.isMirrorActive(),
          onClick: () => browser.toggleMirror()
        },
        { sep: true },
        {
          label: 'Закруглённые углы',
          checked: Number(get('radius')) > 0,
          onClick: () => set('radius', Number(get('radius')) > 0 ? 0 : 16)
        },
        {
          label: 'Всегда поверх',
          checked: !!get('alwaysOnTop'),
          onClick: () => set('alwaysOnTop', !get('alwaysOnTop'))
        },
        {
          label: 'Режим нажатий',
          submenu: Object.entries(clickNames).map(([v, label]) => ({
            label,
            checked: get('clickMode') === v,
            onClick: () => set('clickMode', v)
          }))
        },
        {
          label: 'Режим игры',
          checked: !!get('gameMode'),
          onClick: () => set('gameMode', !get('gameMode'))
        },
        {
          label: 'Тема',
          submenu: Object.entries(themeNames).map(([v, label]) => ({
            label,
            checked: get('theme') === v,
            onClick: () => set('theme', v)
          }))
        },
        { sep: true },
        { label: 'Настройки…', onClick: () => openSettings() },
        { label: 'Поиск музыки…', kbd: 'Ctrl+K', onClick: () => openPalette() },
        { label: 'Скрыть окно', kbd: hotkeyLabel(get('hotkeyToggle')), onClick: () => window.gp.window.hide() },
        { label: 'Выход', quiet: true, onClick: () => window.gp.window.quit() }
      ],
      { x: e.clientX, y: e.clientY }
    );
  });
}

function wireHotkeys() {
  window.gp.hotkeys.onAction(({ action }) => {
    if (action === 'media-play-pause') player.togglePlay();
    else if (action === 'media-next') player.next();
    else if (action === 'media-prev') player.prev();
    else if (action === 'media-stop') player.stop();
  });
}

async function boot() {
  window.gp.log.write('boot: начало');
  await loadSettings();
  window.gp.log.write('boot: настройки загружены');

  initRegions();
  initChrome();
  player.init();
  music.init();
  browser.init();
  initSettingsPanel();
  initPalette();
  initKeys();
  initDnd();
  wireContextMenu();
  wireHotkeys();

  onSettingsChanged((key) => {
    if (key === 'margin') schedule();
  });

  // Пользователь изменил размер — запомнить для текущего режима.
  window.gp.window.onResized(() => {
    window.gp.overlay.saveModeSize(state.mode);
    schedule();
  });

  // Ctrl+K — поиск музыки.
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.code === 'KeyK') {
      e.preventDefault();
      if (isPaletteOpen()) closePalette();
      else openPalette();
    }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.code === 'Comma') {
      e.preventDefault();
      if (isSettingsOpen()) closeSettings();
      else openSettings();
    }
  });

  // Автообновление: сообщаем, что скачанная версия применится при выходе.
  if (window.gp.update && typeof window.gp.update.onEvent === 'function') {
    window.gp.update.onEvent((e) => {
      if (e && e.type === 'downloaded') {
        toast('Обновление ' + e.version + ' установится при выходе из приложения', 5000);
      }
    });
  }

  // Первоначальная подсказка: где меню и как вернуть окно.
  if (!get('hintShown')) {
    set('hintShown', true);
    setTimeout(() => toast('ПКМ — меню · Ctrl+Shift+Space — показать или скрыть', 6000), 700);
  }

  window.gp.log.write('boot: интерфейс готов');
  window.gp.log.ready();
}

boot().catch((err) => {
  try {
    window.gp.log.write('boot упал: ' + (err && err.stack ? err.stack : err));
  } catch (_) {
    /* ignore */
  }
});
