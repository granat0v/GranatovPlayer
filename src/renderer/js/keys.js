// Клавиатура: транспорт и быстрые действия, когда окно интерактивно.
import * as player from './player.js';
import { get } from './state.js';
import { hideMenu, isMenuOpen } from './menu.js';
import { closePalette, isPaletteOpen } from './palette.js';
import { closeSettings, isSettingsOpen } from './settings-panel.js';

export function initKeys() {
  window.addEventListener('keydown', (e) => {
    const t = e.target;
    const typing =
      t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);

    if (e.key === 'Escape') {
      if (isMenuOpen()) {
        hideMenu();
        return;
      }
      if (isPaletteOpen()) {
        closePalette();
        return;
      }
      if (isSettingsOpen()) {
        closeSettings();
        return;
      }
      if (document.body.classList.contains('is-fullscreen')) {
        window.gp.window.fullscreenToggle();
        return;
      }
      return;
    }

    if (typing || e.ctrlKey || e.metaKey || e.altKey) return;

    switch (e.code) {
      case 'Space':
        e.preventDefault();
        player.togglePlay();
        break;
      case 'ArrowLeft':
        e.preventDefault();
        player.seekBy(-Number(get('seekStep') || 5));
        break;
      case 'ArrowRight':
        e.preventDefault();
        player.seekBy(Number(get('seekStep') || 5));
        break;
      case 'ArrowUp':
        e.preventDefault();
        player.bumpVolume(0.05);
        break;
      case 'ArrowDown':
        e.preventDefault();
        player.bumpVolume(-0.05);
        break;
      case 'KeyS':
        player.toggleSubs();
        break;
      case 'KeyF':
        window.gp.window.fullscreenToggle();
        break;
      case 'KeyP':
        player.enterPip();
        break;
      case 'KeyM':
        player.toggleMute();
        break;
      case 'KeyO':
        player.openVideoFiles();
        break;
      case 'KeyN':
        player.next();
        break;
      default:
        break;
    }
  });
}
