'use strict';
/* Наблюдение за активным окном: «только в игре», авто-растяг и возврат режима. */

const { pretty } = require('./hotkeys');

const POLL_MS = 900;

class Watcher {
  constructor({ bridge, store, engine, log, emit, actions }) {
    this.bridge = bridge;
    this.store = store;
    this.engine = engine;
    this.log = log || (() => {});
    this.emit = emit || (() => {});
    this.actions = actions;
    this.foreground = { process: '', title: '', pid: 0 };
    this.match = null;
    this.timer = null;
    this.busy = false;
    this.leaveTimer = null;
  }

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => this.tick(), POLL_MS);
    this.tick();
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    if (this.leaveTimer) clearTimeout(this.leaveTimer);
    this.timer = null;
    this.leaveTimer = null;
  }

  /** Игра, чей exe сейчас в фокусе. */
  matchGame(processName) {
    const proc = String(processName || '').toLowerCase();
    if (!proc) return null;
    return (
      this.store.settings.games.find((game) =>
        (game.exe || []).some((exe) => String(exe).toLowerCase() === proc)
      ) || null
    );
  }

  async tick() {
    if (this.busy) return;
    this.busy = true;
    try {
      const result = await this.bridge.call('foreground', {}, 3000);
      if (!result || !result.ok) return;
      const previous = this.foreground;
      const next = { process: result.process || '', title: result.title || '', pid: result.pid || 0 };
      if (previous.process !== next.process || previous.title !== next.title) {
        this.foreground = next;
        const game = this.matchGame(next.process);
        this.match = game;
        this.emit('engine:foreground', { process: next.process, title: next.title, gameId: game ? game.id : null });
        await this.onFocusChanged(game);
      }
    } catch (error) {
      /* мост может перезапускаться — просто ждём следующий тик */
    } finally {
      this.busy = false;
    }
  }

  async onFocusChanged(game) {
    const settings = this.store.settings;

    if (game) {
      if (this.leaveTimer) {
        clearTimeout(this.leaveTimer);
        this.leaveTimer = null;
      }
      if (settings.autoOnFocus && game.enabled && !this.engine.stretched) {
        const result = await this.actions.applyStretch({ gameId: game.id, reason: 'auto' });
        if (result.ok) {
          this.emit('engine:toggle', { stretched: true, auto: true, gameId: game.id });
          this.actions.showOverlay(true, settings.hotkey);
        }
      }
      return;
    }

    // Игра потеряла фокус: возвращаем режим, если растяг был автоматическим.
    const wasAuto = this.engine.current && this.engine.current.reason === 'auto';
    if (settings.restoreOnLeave && this.engine.stretched && wasAuto) {
      if (this.leaveTimer) clearTimeout(this.leaveTimer);
      this.leaveTimer = setTimeout(async () => {
        this.leaveTimer = null;
        const stillInGame = this.matchGame(this.foreground.process);
        if (stillInGame) return;
        await this.actions.releaseStretch({ silent: false });
        this.emit('engine:toggle', { stretched: false, auto: true });
        this.actions.showOverlay(false, this.store.settings.hotkey);
      }, 1800);
    }
  }

  /** Бинд нажат: переключаем растяг с учётом режима «только в игре». */
  async handleHotkey({ gameId }) {
    const settings = this.store.settings;
    const inGame = this.matchGame(this.foreground.process);
    const targetGame = gameId
      ? this.store.settings.games.find((game) => game.id === gameId)
      : inGame || this.store.settings.games.find((game) => game.id === settings.activeGameId);

    if (!this.engine.stretched) {
      if (settings.foregroundOnly && !inGame) {
        return {
          ok: false,
          error: `Бинд ${pretty(settings.hotkey)} работает только в игре — свернитесь в игру и нажмите снова`
        };
      }
      const result = await this.actions.applyStretch({
        gameId: targetGame ? targetGame.id : null,
        reason: 'manual'
      });
      if (result.ok) {
        this.emit('engine:toggle', { stretched: true, auto: false, gameId: targetGame ? targetGame.id : null });
        this.actions.showOverlay(true, (targetGame && targetGame.hotkey) || settings.hotkey);
      } else {
        this.emit('engine:error', { error: result.error });
      }
      return result;
    }

    const result = await this.actions.releaseStretch({ silent: false, viaHotkey: true });
    this.emit('engine:toggle', { stretched: false, auto: false });
    this.actions.showOverlay(false, (targetGame && targetGame.hotkey) || settings.hotkey);
    return result;
  }
}

module.exports = { Watcher };
