'use strict';
/* Движок растяга: переключает режим масштабирования дисплея (GPU-scaling)
   и при необходимости разрешение рабочего стола. Умеет откатываться. */

const fs = require('node:fs');
const path = require('node:path');

const ERROR_TEXT = {
  87: 'Windows отклонил этот режим (код 87). Дисплей не поддерживает такое масштабирование.',
  31: 'Драйвер видеокарты не позволил переключить масштабирование (код 31).',
  1168: 'Дисплей не найден — проверьте подключение кабеля.',
  '-1': 'Не удалось прочитать конфигурацию дисплеев.',
  '-2': 'Нет активного дисплея с таким идентификатором.'
};

const niceError = (code, fallback) => ERROR_TEXT[String(code)] || fallback || 'Windows не дал переключить режим';

class Engine {
  constructor({ bridge, store, log, emit }) {
    this.bridge = bridge;
    this.store = store;
    this.log = log || (() => {});
    this.emit = emit || (() => {});
    this.monitors = [];
    this.current = null; // { monitorId, gdi, scalingPrev, modeSwitched, modePrev }
    this.restoreFile = path.join(store.dir, 'restore-state.json');
  }

  get stretched() {
    return !!this.current;
  }

  async init() {
    await this.refreshMonitors().catch(() => {});
    this.recoverAfterCrash();
  }

  /** Если приложение упало с включённым растягом — вернём режим. */
  recoverAfterCrash() {
    try {
      if (!fs.existsSync(this.restoreFile)) return;
      const saved = JSON.parse(fs.readFileSync(this.restoreFile, 'utf8'));
      this.log('engine: найден незакрытый сеанс — восстанавливаю режим');
      this.current = saved;
      this.release({ silent: true }).catch((error) => this.log('engine: восстановление не удалось: ' + error.message));
    } catch (error) {
      this.log('engine: restore-state не прочитан: ' + error.message);
    }
  }

  async refreshMonitors() {
    const result = await this.bridge.call('monitors');
    if (Array.isArray(result.monitors)) this.monitors = result.monitors;
    return this.monitors;
  }

  pickMonitor(displayId) {
    if (!this.monitors.length) return null;
    if (displayId && displayId !== 'auto') {
      const exact = this.monitors.find((monitor) => monitor.id === displayId);
      if (exact) return exact;
    }
    return this.monitors.find((monitor) => monitor.primary) || this.monitors[0];
  }

  scalingFor(quality) {
    if (quality === 'aspect') return 'aspectratio';
    return 'stretch';
  }

  parseRes(res, fallback = { w: 1280, h: 960 }) {
    const [w, h] = String(res || '').split('x').map(Number);
    return { w: w || fallback.w, h: h || fallback.h };
  }

  async apply({ quality, displayId, baseRes, switchMode, gameId = null, reason = 'manual' } = {}) {
    await this.refreshMonitors().catch(() => {});
    const monitor = this.pickMonitor(displayId);
    if (!monitor) {
      return { ok: false, stretched: this.stretched, monitors: this.monitors, error: 'Активный дисплей не найден' };
    }

    // Уже растянуто этим же монитором — просто подтверждаем состояние.
    if (this.current && this.current.monitorId === monitor.id && this.current.quality === quality) {
      return { ok: true, stretched: true, monitors: this.monitors, monitorId: monitor.id };
    }
    if (this.current) await this.release({ silent: true });

    const scalingPrev = monitor.scaling || 'aspectratio';
    const state = {
      monitorId: monitor.id,
      gdi: monitor.gdi,
      quality,
      scalingPrev,
      modeSwitched: false,
      modePrev: null,
      gameId,
      reason,
      since: Date.now()
    };

    // Режим «как есть»: при смене разрешения ставим разрешение картинки игры.
    if (switchMode && quality !== 'aspect' && monitor.gdi) {
      try {
        const prev = await this.bridge.call('currentMode', { gdi: monitor.gdi });
        if (prev.ok && prev.mode) state.modePrev = prev.mode;
        const { w, h } = this.parseRes(baseRes);
        if (prev.mode && (prev.mode.width !== w || prev.mode.height !== h)) {
          const changed = await this.bridge.call('setMode', { gdi: monitor.gdi, width: w, height: h, refresh: 0 });
          if (changed.ok) state.modeSwitched = true;
          else this.log('engine: не удалось сменить разрешение: ' + (changed.error || changed.code));
        }
      } catch (error) {
        this.log('engine: ошибка смены разрешения: ' + error.message);
      }
    }

    const scaling = this.scalingFor(quality);
    const result = await this.bridge.call('scaling', { monitor: monitor.id, mode: scaling });
    if (!result.ok) {
      if (state.modeSwitched && state.modePrev) {
        await this.bridge
          .call('setMode', { gdi: monitor.gdi, width: state.modePrev.width, height: state.modePrev.height, refresh: state.modePrev.refresh })
          .catch(() => {});
      }
      const error = niceError(result.code, result.error);
      this.log('engine: scaling не применён: ' + error);
      return { ok: false, stretched: false, monitors: result.monitors || this.monitors, error };
    }

    if (Array.isArray(result.monitors)) this.monitors = result.monitors;
    this.current = state;
    this.persist();
    this.emit('engine:state', this.snapshot());
    return { ok: true, stretched: true, monitors: this.monitors, monitorId: monitor.id, mode: scaling };
  }

  async release({ silent = false } = {}) {
    const state = this.current;
    if (!state) {
      return { ok: true, stretched: false, monitors: this.monitors };
    }

    // Сначала возвращаем разрешение (если меняли), потом масштабирование.
    if (state.modeSwitched && state.modePrev && state.gdi) {
      try {
        await this.bridge.call('setMode', {
          gdi: state.gdi,
          width: state.modePrev.width,
          height: state.modePrev.height,
          refresh: state.modePrev.refresh
        });
      } catch (error) {
        this.log('engine: не вернул разрешение: ' + error.message);
      }
    }

    let result = null;
    try {
      result = await this.bridge.call('scaling', { monitor: state.monitorId, mode: state.scalingPrev || 'aspectratio' });
    } catch (error) {
      this.log('engine: не вернул масштабирование: ' + error.message);
    }

    if (result && Array.isArray(result.monitors)) this.monitors = result.monitors;
    this.current = null;
    this.clearPersist();
    if (!silent) this.emit('engine:state', this.snapshot());
    return { ok: !!(result && result.ok), stretched: false, monitors: this.monitors, error: result && !result.ok ? niceError(result.code, result.error) : null };
  }

  async toggle(params = {}) {
    if (this.stretched) return this.release();
    return this.apply(params);
  }

  persist() {
    try {
      fs.mkdirSync(this.store.dir, { recursive: true });
      fs.writeFileSync(this.restoreFile, JSON.stringify(this.current, null, 2));
    } catch (error) {
      this.log('engine: не сохранил restore-state: ' + error.message);
    }
  }

  clearPersist() {
    try {
      if (fs.existsSync(this.restoreFile)) fs.unlinkSync(this.restoreFile);
    } catch (error) {
      this.log('engine: не удалил restore-state: ' + error.message);
    }
  }

  snapshot() {
    return {
      stretched: this.stretched,
      monitors: this.monitors,
      monitorId: this.current ? this.current.monitorId : null,
      quality: this.current ? this.current.quality : null
    };
  }
}

module.exports = { Engine, ERROR_TEXT };
