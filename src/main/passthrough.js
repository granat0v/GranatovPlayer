'use strict';
// Пропуск кликов: пока курсор вне интерактивных зон окна, события мыши
// уходят в приложение под оверлеем. Определяется по регионам из рендерера.
const { screen } = require('electron');

class Passthrough {
  constructor(win, settings) {
    this.win = win;
    this.settings = settings;
    this.regions = [];
    this.override = false;
    this.pauseCount = 0;
    this._ignore = null;
    this.onState = null; // (interactive: boolean) => void
    this._timer = setInterval(() => this._apply(), 50);
    if (this._timer.unref) this._timer.unref();
  }

  setRegions(regions) {
    this.regions = Array.isArray(regions) ? regions : [];
  }

  pause() {
    this.pauseCount++;
    this._apply();
  }

  resume() {
    this.pauseCount = Math.max(0, this.pauseCount - 1);
    this._apply();
  }

  setOverride(value) {
    this.override = !!value;
    this._apply();
  }

  toggleOverride() {
    this.setOverride(!this.override);
    return this.override;
  }

  _hitTest() {
    const win = this.win;
    if (!win || win.isDestroyed() || !win.isVisible()) return true;
    const p = screen.getCursorScreenPoint();
    const b = win.getBounds();
    const lx = p.x - b.x;
    const ly = p.y - b.y;
    for (const r of this.regions) {
      if (lx >= r.x && lx <= r.x + r.w && ly >= r.y && ly <= r.y + r.h) return true;
    }
    return false;
  }

  _apply() {
    const win = this.win;
    if (!win || win.isDestroyed() || !win.isVisible()) return;

    let ignore;
    if (this.pauseCount > 0 || this.override) {
      ignore = false;
    } else {
      const mode = this.settings.get('clickMode');
      if (mode === 'interactive') ignore = false;
      else if (mode === 'passthrough') ignore = true;
      else ignore = !this._hitTest();
    }

    if (ignore !== this._ignore) {
      this._ignore = ignore;
      try {
        win.setIgnoreMouseEvents(ignore);
      } catch (err) {
        console.error('[passthrough]', err);
      }
      if (this.onState) this.onState(!ignore);
    }
  }

  destroy() {
    clearInterval(this._timer);
    this._timer = null;
  }
}

module.exports = { Passthrough };
