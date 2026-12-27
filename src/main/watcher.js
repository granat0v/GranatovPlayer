'use strict';
/* Наблюдение за активным окном: «только в игре», авто-растяг и возврат режима. */

const { pretty } = require('./hotkeys');

const POLL_MS = 900;
// Когда окно приложения свёрнуто в трей (или спрятано), а авто-растяг выключен,
// незачем будить PowerShell каждые 0.9 с — фокус всё равно нужен только для бинда.
const IDLE_MS = 3200;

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
    this.running = false;
    this.paused = false;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.schedule(0);
  }

  stop() {
    this.running = false;
    if (this.timer) clearTimeout(this.timer);
    if (this.leaveTimer) clearTimeout(this.leaveTimer);
    this.timer = null;
    this.leaveTimer = null;
  }

  /** Окно приложения спряталось/показалось — меняем частоту опроса фокуса. */
  setPaused(paused) {
    const next = !!paused;
    if (this.paused === next) return;
    this.paused = next;
    this.schedule(0);
  }

  /* Один таймер на наблюдатель: любая перепланировка сначала снимает старый.
     Раньше здесь можно было запустить второй цикл, и цепочки опроса
     размножались — PowerShell опрашивался всё чаще и просаживал FPS. */
  schedule(delay) {
    if (!this.running) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      this.loop();
    }, delay);
  }

  /** Редкий опрос нужен только когда никто не смотрит на окно и авто-растяг выключен. */
  get idle() {
    if (!this.paused) return false;
    if (this.store.settings.autoOnFocus) return false;
    if (this.engine && this.engine.stretched) return false;
    return true;
  }

  /** Настройки поменялись: если темп был ленивым, возвращаем обычный. */
  nudge(force) {
    if (this.idle && !force) return;
    this.schedule(0);
  }

  async loop() {
    if (!this.running || this.busy) return;
    await this.tick();
    if (!this.running) return;
    this.schedule(this.idle ? IDLE_MS : POLL_MS);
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
      const scopeAll = settings.stretchScope === 'all';
      const matchesSelected = game.id === settings.activeGameId;
      if (settings.autoOnFocus && game.enabled && !this.engine.stretched && (scopeAll || matchesSelected)) {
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
    const selected = this.store.settings.games.find((game) => game.id === settings.activeGameId) || null;
    const scopeAll = settings.stretchScope === 'all';
    let targetGame = gameId
      ? this.store.settings.games.find((game) => game.id === gameId)
      : inGame || selected;

    /* Область: по умолчанию растяг живёт только у выбранной игры. */
    if (!scopeAll) {
      if (gameId && selected && gameId !== selected.id) {
        return { ok: false, error: `Бинд этой игры выключен: растяг настроен только на «${selected.name}»` };
      }
      if (inGame && selected && inGame.id !== selected.id) {
        return {
          ok: false,
          error: `В фокусе «${inGame.name}», а растяг настроен только на «${selected.name}». Выберите игру или включите «все игры».`
        };
      }
      targetGame = selected || targetGame;
    }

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
