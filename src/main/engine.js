'use strict';
/* Движок растяга.
   Стратегии по убыванию качества:
   1) GPU-скейлер видеокарты (SetDisplayConfig, scaling = stretch);
   2) тот же вызов без записи в базу драйвера;
   3) фиксированный вывод панели (DEVMODE.dmDisplayFixedOutput) — путь для
      ноутбуков, где SetDisplayConfig отвечает 87 «неверный параметр»;
   4) смена разрешения на 4:3 с одновременным «растянуть» — если панель не
      умеет ничего другого. */

const fs = require('node:fs');
const path = require('node:path');

const ERROR_TEXT = {
  87: 'Windows отклонил режим (код 87)',
  31: 'Драйвер не дал переключить режим (код 31)',
  1168: 'Дисплей не найден — проверьте кабель',
  '-1': 'Не удалось прочитать режимы дисплея',
  '-2': 'Нет активного пути у этого дисплея'
};

/* Лестница 4:3 — от крупных к мелким. */
const LADDER_43 = [
  { w: 2880, h: 2160 },
  { w: 2560, h: 1920 },
  { w: 2048, h: 1536 },
  { w: 1920, h: 1440 },
  { w: 1600, h: 1200 },
  { w: 1440, h: 1080 },
  { w: 1400, h: 1050 },
  { w: 1280, h: 960 },
  { w: 1152, h: 864 },
  { w: 1024, h: 768 },
  { w: 960, h: 720 },
  { w: 800, h: 600 },
  { w: 720, h: 540 },
  { w: 640, h: 480 }
];

const gcd = (a, b) => (b ? gcd(b, a % b) : a);

const aspectLabel = (w, h) => {
  if (!w || !h) return '—';
  const ratio = w / h;
  // У «21:9» бывает разная ширина (2560×1080, 3440×1440), поэтому допуск шире.
  const known = [
    [16 / 9, '16:9', 0.03],
    [16 / 10, '16:10', 0.03],
    [21 / 9, '21:9', 0.09],
    [4 / 3, '4:3', 0.03],
    [3 / 2, '3:2', 0.03],
    [5 / 4, '5:4', 0.03]
  ];
  for (const [value, label, tolerance] of known) {
    if (Math.abs(ratio - value) < tolerance) return label;
  }
  const divisor = gcd(w, h);
  return `${Math.round(w / divisor)}:${Math.round(h / divisor)}`;
};

const niceError = (code, detail) => {
  const base = ERROR_TEXT[String(code)] || 'Windows не дал переключить режим';
  if (!detail) return base + '.';
  return `${base}. Драйвер: ${detail}`;
};

class Engine {
  constructor({ bridge, store, log, emit }) {
    this.bridge = bridge;
    this.store = store;
    this.log = log || (() => {});
    this.emit = emit || (() => {});
    this.monitors = [];
    this.modesCache = new Map();
    this.current = null;
    this.lastApply = null; // { method, code, detail, at }
    this.color = { value: 100, ok: true };
    this.restoreFile = path.join(store.dir, 'restore-state.json');
  }

  get stretched() {
    return !!this.current;
  }

  async init() {
    await this.refreshMonitors().catch(() => {});
    this.recoverAfterCrash();
  }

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

  async supportedModes(monitor) {
    if (!monitor || !monitor.gdi) return [];
    if (this.modesCache.has(monitor.gdi)) return this.modesCache.get(monitor.gdi);
    try {
      const result = await this.bridge.call('modes', { gdi: monitor.gdi });
      const modes = Array.isArray(result.modes) ? result.modes : [];
      this.modesCache.set(monitor.gdi, modes);
      return modes;
    } catch {
      return [];
    }
  }

  /** Все данные для «автоподгонки» под конкретный монитор. */
  fitting(displayId) {
    const monitor = this.pickMonitor(displayId);
    if (!monitor) {
      return { available: false, aspect: '—', native: '—', baseRes: '1280x960', scale: 0, panel: false, note: 'Дисплей не найден' };
    }
    const nativeW = monitor.nativeWidth || monitor.width;
    const nativeH = monitor.nativeHeight || monitor.height;
    const cached = this.modesCache.get(monitor.gdi) || [];
    let base = null;

    for (const candidate of LADDER_43) {
      if (candidate.w > nativeW || candidate.h > nativeH) continue;
      const supported = !cached.length || cached.some((mode) => mode.width === candidate.w && mode.height === candidate.h);
      if (!supported) continue;
      base = candidate;
      break;
    }
    if (!base) base = { w: 1024, h: 768 };

    const scaleX = nativeW / base.w;
    const scaleY = nativeH / base.h;
    const exactHeight = base.h === nativeH;
    return {
      available: true,
      monitorId: monitor.id,
      monitorName: monitor.name,
      panel: !!monitor.internalPanel,
      aspect: aspectLabel(nativeW, nativeH),
      native: { width: nativeW, height: nativeH },
      nativeRes: `${nativeW}×${nativeH}`,
      base: { width: base.w, height: base.h },
      baseRes: `${base.w}x${base.h}`,
      scaleX,
      scaleY,
      exactHeight,
      integer: Math.abs(scaleX - Math.round(scaleX)) < 0.002 && Math.abs(scaleY - Math.round(scaleY)) < 0.002,
      note: exactHeight
        ? `4:3 ложится ровно по высоте (${base.w}×${base.h}) — по вертикали нет интерполяции`
        : `4:3 под ваш экран: ${base.w}×${base.h} — растяжение ×${scaleX.toFixed(2)} по ширине`
    };
  }

  /** Лучший 4:3 режим, который реально поддерживает панель. */
  async stretchMode(monitor) {
    const modes = await this.supportedModes(monitor);
    const nativeW = monitor.nativeWidth || monitor.width;
    const nativeH = monitor.nativeHeight || monitor.height;
    for (const candidate of LADDER_43) {
      if (candidate.w > nativeW || candidate.h > nativeH) continue;
      if (modes.length && !modes.some((mode) => mode.width === candidate.w && mode.height === candidate.h)) continue;
      const refresh = modes.length
        ? Math.max(...modes.filter((mode) => mode.width === candidate.w && mode.height === candidate.h).map((mode) => mode.refresh || 60))
        : 0;
      return { width: candidate.w, height: candidate.h, refresh };
    }
    return null;
  }

  async currentMode(monitor) {
    if (!monitor || !monitor.gdi) return null;
    try {
      const result = await this.bridge.call('currentMode', { gdi: monitor.gdi });
      return result.ok ? result.mode : null;
    } catch {
      return null;
    }
  }

  async switchDesktopMode(monitor, target, state) {
    const previous = await this.currentMode(monitor);
    if (!previous) return { ok: false, error: 'не прочитал текущий режим' };
    if (previous.width === target.width && previous.height === target.height && state.fixedOutputSet) {
      return { ok: true, skipped: true };
    }
    const result = await this.bridge.call('setMode', {
      gdi: monitor.gdi,
      width: target.width,
      height: target.height,
      refresh: target.refresh || 0,
      fixedOutput: 'stretch'
    });
    if (Array.isArray(result.monitors)) this.monitors = result.monitors;
    return { ok: !!result.ok, previous, error: result.ok ? null : `ChangeDisplaySettingsEx ${result.code}` };
  }

  async apply({
    quality = 'gpu',
    displayId = 'auto',
    baseRes = '1280x960',
    switchMode = false,
    forceMode = false,
    desktopStretch = false,
    saturation = 100,
    gameId = null,
    reason = 'manual'
  } = {}) {
    await this.refreshMonitors().catch(() => {});
    const monitor = this.pickMonitor(displayId);
    if (!monitor) {
      this.lastApply = { ok: false, method: 'none', code: -3, detail: 'дисплей не найден', at: Date.now() };
      return { ok: false, stretched: this.stretched, monitors: this.monitors, error: 'Активный дисплей не найден' };
    }

    if (this.current && this.current.monitorId === monitor.id && this.current.quality === quality && !forceMode) {
      return { ok: true, stretched: true, monitors: this.monitors, monitorId: monitor.id, method: this.current.method };
    }
    if (this.current) await this.release({ silent: true });

    const scalingName = quality === 'aspect' ? 'aspectratio' : 'stretch';
    const state = {
      monitorId: monitor.id,
      gdi: monitor.gdi,
      quality,
      scalingPrev: monitor.scaling || 'aspectratio',
      fixedOutputPrev: typeof monitor.fixedOutput === 'number' ? monitor.fixedOutput : 0,
      modeSwitched: false,
      modePrev: null,
      desktopStretch: !!desktopStretch,
      method: 'none',
      gameId,
      reason,
      since: Date.now()
    };

    /* Шаг 1. Пытаемся переключить именно масштабирование. */
    let method = 'none';
    let detail = '';
    let code = 0;
    try {
      const result = await this.bridge.call('scaling', { monitor: monitor.id, mode: scalingName });
      if (Array.isArray(result.monitors)) this.monitors = result.monitors;
      if (result.ok) {
        method = result.method || 'gpu';
        detail = result.detail || 'ok';
        state.fixedOutputSet = method === 'panel' || method === 'panel-default';
      } else {
        code = result.code;
        detail = result.detail || result.error || '';
      }
    } catch (error) {
      detail = error.message;
    }

    /* Шаг 2. Панель не умеет масштабировать сигнал — меняем разрешение
       рабочего стола на 4:3 с режимом «растянуть». */
    let fallbackError = null;
    const needsModeFallback =
      quality !== 'aspect' &&
      (method === 'none' ||
        forceMode ||
        desktopStretch ||
        (switchMode && method !== 'gpu' && method !== 'gpu-temp'));
    if (needsModeFallback) {
      const target = await this.stretchMode(monitor);
      if (target) {
        const switched = await this.switchDesktopMode(monitor, target, state);
        if (switched.ok) {
          state.modeSwitched = true;
          state.modePrev = switched.previous;
          state.modeTarget = target;
          if (method === 'none') method = 'mode';
          else detail += '; mode=' + `${target.width}x${target.height}`;

          /* В новом режиме ещё раз просим GPU-скейлер: растяжение будет
             сглаженным (билинейным), а не «квадратами» панельного скейлера. */
          try {
            const again = await this.bridge.call('scaling', { monitor: monitor.id, mode: scalingName });
            if (Array.isArray(again.monitors)) this.monitors = again.monitors;
            if (again.ok && (again.method === 'gpu' || again.method === 'gpu-temp')) {
              method = 'mode-gpu';
              state.smooth = true;
              detail += '; scale=gpu';
            }
          } catch (error) {
            this.log('engine: повторный GPU-скейлинг не удался — ' + error.message);
          }
        } else {
          fallbackError = switched.error;
          detail += '; mode=' + (switched.error || 'fail');
        }
      } else {
        fallbackError = 'нет подходящего 4:3 режима';
      }
    }

    const ok = method !== 'none';
    state.method = method;
    this.lastApply = { ok, method, code, detail: detail.trim(), at: Date.now(), fallbackError };

    if (!ok) {
      const error = niceError(code, detail || fallbackError || '');
      this.log('engine: растяг не применён — ' + error);
      return { ok: false, stretched: false, monitors: this.monitors, error, method, code, detail };
    }

    this.current = state;
    state.saturation = saturation;
    await this.applyColor(saturation);
    this.persist();
    this.emit('engine:state', this.snapshot());
    this.log(`engine: растяг включён (${method})${state.modeSwitched ? ' + режим ' + state.modeTarget.width + 'x' + state.modeTarget.height : ''}`);
    return { ok: true, stretched: true, monitors: this.monitors, monitorId: monitor.id, method };
  }

  async release({ silent = false } = {}) {
    const state = this.current;
    if (!state) return { ok: true, stretched: false, monitors: this.monitors };
    await this.resetColor();

    const monitor = this.monitors.find((item) => item.id === state.monitorId) || { gdi: state.gdi, id: state.monitorId };

    /* Возвращаем разрешение и фиксированный вывод. */
    if (state.modeSwitched && state.modePrev && monitor.gdi) {
      try {
        const restoreFixed = state.fixedOutputPrev === 1 ? 'stretch' : state.fixedOutputPrev === 2 ? 'center' : 'default';
        // Режим меняли вместе с фиксированным выводом — возвращаем оба поля.
        await this.bridge.call('setMode', {
          gdi: monitor.gdi,
          width: state.modePrev.width,
          height: state.modePrev.height,
          refresh: state.modePrev.refresh || 0,
          fixedOutput: restoreFixed
        });

        /* Проверяем результат: если драйвер не вернул разрешение, рабочий стол
           останется растянутым и будет выглядеть «пиксельным». Тогда принудительно
           возвращаем нативное разрешение панели. */
        const now = await this.currentMode(monitor);
        if (now && (now.width !== state.modePrev.width || now.height !== state.modePrev.height)) {
          await this.bridge.call('setMode', {
            gdi: monitor.gdi,
            width: monitor.nativeWidth || state.modePrev.width,
            height: monitor.nativeHeight || state.modePrev.height,
            refresh: 0,
            fixedOutput: restoreFixed
          });
          this.log('engine: разрешение вернул принудительно на нативное');
        }
      } catch (error) {
        this.log('engine: не вернул разрешение: ' + error.message);
      }
    } else if (state.fixedOutputSet && state.monitorId) {
      // Панельный путь: разрешение не трогали, но dmDisplayFixedOutput вернуть нужно.
      try {
        await this.bridge.call('fixedOutput', { monitor: state.monitorId, value: state.fixedOutputPrev || 0 });
      } catch (error) {
        this.log('engine: не вернул фиксированный вывод: ' + error.message);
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
    this.log('engine: растяг выключен');
    return {
      ok: !(result && result.ok === false),
      stretched: false,
      monitors: this.monitors,
      error: result && result.ok === false ? 'не удалось вернуть исходный режим' : null
    };
  }

  /** Цветокор: гамма-таблица дисплея — её применяет скан-аут GPU, кадры не страдают. */
  async applyColor(percent) {
    const value = Math.max(0, Math.min(200, Math.round(Number(percent) || 100)));
    if (value === 100) {
      await this.resetColor();
      return { ok: true, value: 100 };
    }
    try {
      const result = await this.bridge.call('color', { value });
      this.color = { value, ok: !!result.ok };
      if (!result.ok) this.log('engine: цветокор не применился — ' + (result.detail || 'нет ответа'));
      return { ok: !!result.ok, value, detail: result.detail || null };
    } catch (error) {
      this.color = { value, ok: false };
      this.log('engine: цветокор не применился — ' + error.message);
      return { ok: false, value, detail: error.message };
    }
  }

  async resetColor() {
    if (!this.color || this.color.value === 100) return;
    try {
      await this.bridge.call('colorReset');
    } catch (error) {
      this.log('engine: не вернул цвет — ' + error.message);
    }
    this.color = { value: 100, ok: true };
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
      quality: this.current ? this.current.quality : null,
      method: this.current ? this.current.method : null,
      saturation: this.color ? this.color.value : 100,
      colorOk: this.color ? this.color.ok : true,
      lastApply: this.lastApply
    };
  }
}

module.exports = { Engine, ERROR_TEXT, LADDER_43, aspectLabel };
