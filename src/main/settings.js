'use strict';
// Хранилище настроек: JSON-файл с атомарной записью и подпиской на изменения.
const { app } = require('electron');
const fs = require('fs');
const path = require('path');

const DEFAULTS = {
  theme: 'glass',            // glass | graphite | midnight | paper
  radius: 16,                // радиус карточки, 0 — квадратные углы
  opacity: 0.94,             // непрозрачность поверхности карточки
  blur: 24,                  // размытие backdrop для меню и панелей
  motion: 'full',            // full | reduced | off
  margin: 24,                // прозрачный отступ окна вокруг карточки (зона пропуска кликов)
  alwaysOnTop: true,
  clickMode: 'auto',         // auto | interactive | passthrough
  gameMode: false,           // не перехватывать фокус (поверх игр)
  autoHideControls: true,
  seekStep: 5,
  subSize: 1,
  subOn: true,
  resume: true,
  volume: 0.8,
  apiEnabled: true,
  apiSource: 'both',         // both | itunes | deezer
  browserMedia: true,        // контроллер фонового воспроизведения браузера (SMTC)
  autoMirror: true,          // картинка видео из браузера в оверлее — автоматически
  enrichLocal: true,
  hwAccel: true,
  mediaHotkeys: true,
  hotkeyToggle: 'CommandOrControl+Shift+Space',
  hotkeyPassthrough: 'CommandOrControl+Shift+C',
  bounds: null,              // {x,y,width,height} — границы окна (включая margin)
  sizeByMode: null,          // {video:{w,h}, music:{w,h}, empty:{w,h}} — размеры карточки
  positions: {},             // позиции воспроизведения по файлам
  hintShown: false           // показана ли первоначальная подсказка
};

class Settings {
  constructor() {
    this.file = path.join(app.getPath('userData'), 'settings.json');
    this.data = Object.assign({}, DEFAULTS);
    this.listeners = new Set();
    this._timer = null;
    this._load();
  }

  _load() {
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      for (const key of Object.keys(DEFAULTS)) {
        if (raw[key] !== undefined) this.data[key] = raw[key];
      }
    } catch (_) {
      /* файла ещё нет — остаются значения по умолчанию */
    }
  }

  get(key) {
    return this.data[key];
  }

  getAll() {
    return Object.assign({}, this.data);
  }

  set(key, value) {
    if (!(key in DEFAULTS)) return false;
    const prev = this.data[key];
    if (JSON.stringify(prev) === JSON.stringify(value)) return true;
    this.data[key] = value;
    this._save();
    for (const cb of this.listeners) {
      try {
        cb(key, value, prev);
      } catch (_) {
        /* ignore listener errors */
      }
    }
    return true;
  }

  onChange(cb) {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  _save() {
    if (this._timer) return;
    this._timer = setTimeout(() => {
      this._timer = null;
      try {
        const tmp = this.file + '.tmp';
        fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
        fs.renameSync(tmp, this.file);
      } catch (err) {
        console.error('[settings] не удалось сохранить:', err);
      }
    }, 250);
  }
}

module.exports = { Settings, DEFAULTS };
