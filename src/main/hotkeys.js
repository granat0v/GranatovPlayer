'use strict';
/* Глобальные бинды: главный + переопределения для игр. */

const { globalShortcut } = require('electron');

const pretty = (accelerator) => String(accelerator || '').replace('CommandOrControl', 'Ctrl');

class HotkeyManager {
  constructor({ store, log, emit }) {
    this.store = store;
    this.log = log || (() => {});
    this.emit = emit || (() => {});
    this.failed = [];
    this.registered = [];
    this.handler = null;
  }

  setHandler(handler) {
    this.handler = handler;
  }

  registerAll() {
    globalShortcut.unregisterAll();
    this.failed = [];
    this.registered = [];
    const settings = this.store.settings;

    const add = (accelerator, gameId) => {
      if (!accelerator) return;
      const normalized = accelerator === 'Ctrl' ? 'Control' : accelerator;
      try {
        const ok = globalShortcut.register(normalized, () => {
          if (this.handler) this.handler({ gameId, accelerator });
        });
        if (ok) {
          this.registered.push({ accelerator, gameId });
        } else {
          this.failed.push(accelerator);
          this.log('бинды: клавиша занята — ' + accelerator);
        }
      } catch (error) {
        this.failed.push(accelerator);
        this.log('бинды: не смог зарегистрировать ' + accelerator + ': ' + error.message);
      }
    };

    add(settings.hotkey, null);
    for (const game of settings.games) {
      if (!game.enabled || !game.hotkey) continue;
      if (game.hotkey === settings.hotkey) continue;
      add(game.hotkey, game.id);
    }

    this.emit('engine:hotkeys', { registered: this.registered, failed: this.failed });
    return { registered: this.registered, failed: this.failed };
  }

  /** Проверка одной комбинации без изменения настроек. */
  test(accelerator) {
    if (!accelerator) return { ok: false, error: 'Пустая комбинация' };
    try {
      if (globalShortcut.isRegistered(accelerator)) return { ok: true };
      const ok = globalShortcut.register(accelerator, () => {});
      if (ok) {
        globalShortcut.unregister(accelerator);
        return { ok: true };
      }
      return { ok: false, error: `Клавиша ${pretty(accelerator)} занята другой программой` };
    } catch (error) {
      return { ok: false, error: 'Windows не принял такую комбинацию' };
    }
  }

  dispose() {
    globalShortcut.unregisterAll();
  }
}

module.exports = { HotkeyManager, pretty };
