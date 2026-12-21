'use strict';
// Глобальные горячие клавиши (медиа-клавиши + переключатели оверлея).
const { globalShortcut } = require('electron');

class Hotkeys {
  constructor(settings, emit) {
    this.settings = settings;
    this.emit = emit; // (action: string) => void
  }

  registerAll() {
    try {
      globalShortcut.unregisterAll();
    } catch (_) {
      /* ignore */
    }
    const add = (accelerator, action) => {
      if (!accelerator) return;
      try {
        const ok = globalShortcut.register(accelerator, () => this.emit(action));
        if (!ok) console.warn('[hotkeys] не зарегистрирован:', accelerator);
      } catch (err) {
        console.warn('[hotkeys]', accelerator, err.message);
      }
    };

    if (this.settings.get('mediaHotkeys')) {
      add('MediaPlayPause', 'media-play-pause');
      add('MediaNextTrack', 'media-next');
      add('MediaPreviousTrack', 'media-prev');
      add('MediaStop', 'media-stop');
    }
    add(this.settings.get('hotkeyToggle'), 'toggle-visible');
    add(this.settings.get('hotkeyPassthrough'), 'toggle-passthrough');
  }

  // Проверка, свободна ли комбинация (для формы в настройках).
  test(accelerator) {
    if (!accelerator || typeof accelerator !== 'string') return false;
    const current = [
      this.settings.get('hotkeyToggle'),
      this.settings.get('hotkeyPassthrough'),
      this.settings.get('mediaHotkeys')
        ? ['MediaPlayPause', 'MediaNextTrack', 'MediaPreviousTrack', 'MediaStop']
        : []
    ].flat();
    if (current.includes(accelerator)) return true;
    try {
      globalShortcut.unregisterAll();
      const ok = globalShortcut.register(accelerator, () => {});
      if (ok) globalShortcut.unregister(accelerator);
      this.registerAll();
      return ok;
    } catch (_) {
      this.registerAll();
      return false;
    }
  }

  unregisterAll() {
    try {
      globalShortcut.unregisterAll();
    } catch (_) {
      /* ignore */
    }
  }
}

module.exports = { Hotkeys };
