'use strict';
// Управление оверлей-окном: создание, уровни поверх игр,
// режимы по размеру (видео/музыка/пусто), перетаскивание и ресайз.
const { BrowserWindow, screen } = require('electron');
const path = require('path');

const MIN_CARD = { w: 240, h: 132 };
const DEFAULT_CARD_BY_MODE = {
  video: { w: 760, h: 460 },
  music: { w: 460, h: 116 },
  empty: { w: 440, h: 216 }
};
const MIN_SIZE = { w: 480, h: 180 }; // минимальный размер ОКНА (карточка + отступы)

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function clampToScreens(rect) {
  // Окно всегда должно хотя бы на 64px попадать в какой-либо экран.
  const displays = screen.getAllDisplays();
  let best = null;
  for (const d of displays) {
    const a = d.workArea;
    const overlapX = Math.min(rect.x + rect.width, a.x + a.width) - Math.max(rect.x, a.x);
    const overlapY = Math.min(rect.y + rect.height, a.y + a.height) - Math.max(rect.y, a.y);
    if (overlapX > 0 && overlapY > 0) return rect; // уже видно целиком
    const dist = Math.abs(overlapX) + Math.abs(overlapY);
    if (!best || dist < best.dist) best = { dist, a };
  }
  const a = (best && best.a) || displays[0].workArea;
  const x = Math.min(Math.max(rect.x, a.x - rect.width + 64), a.x + a.width - 64);
  const y = Math.min(Math.max(rect.y, a.y), a.y + a.height - 48);
  return Object.assign({}, rect, { x, y });
}

function createWindowCtl(settings, hooks) {
  const margin = () => settings.get('margin');

  // Границы окна по размеру карточки: окно = карточка + 2 * отступ.
  function windowRectForCard(card, origin) {
    const m = margin();
    return {
      x: origin.x - m,
      y: origin.y - m,
      width: card.w + m * 2,
      height: card.h + m * 2
    };
  }

  function cardSizeFromWindow(b) {
    const m = margin();
    return { w: Math.round(b.width - m * 2), h: Math.round(b.height - m * 2) };
  }

  let bounds = settings.get('bounds');
  if (!bounds || !bounds.width) {
    const card = DEFAULT_CARD_BY_MODE.video;
    const area = screen.getPrimaryDisplay().workArea;
    const m = margin();
    bounds = {
      x: Math.round(area.x + (area.width - card.w - m * 2) / 2),
      y: Math.round(area.y + (area.height - card.h - m * 2) / 2),
      width: card.w + m * 2,
      height: card.h + m * 2
    };
  }

  const win = new BrowserWindow({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    minWidth: MIN_SIZE.w,
    minHeight: MIN_SIZE.h,
    transparent: true,
    frame: false,
    thickFrame: false,
    resizable: false,
    show: false,
    skipTaskbar: true,
    hasShadow: false,
    title: 'GranatovPlayer',
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false
    }
  });

  // Максимальный уровень поверх окон, включая полноэкранные (F11) игры
  // в оконном/безрамочном режиме — Minecraft (GLFW), Roblox и подобные.
  win.setAlwaysOnTop(true, 'screen-saver');
  if (process.platform === 'darwin') {
    try {
      win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    } catch (_) {
      /* ignore */
    }
  }

  win.setMenuBarVisibility(false);

  win.on('ready-to-show', () => {
    win.showInactive();
    hooks.onReadyToShow && hooks.onReadyToShow();
  });

  win.on('close', (e) => {
    if (!hooks.isQuitting()) {
      e.preventDefault();
      win.hide();
      hooks.onHidden && hooks.onHidden();
    }
  });

  win.on('enter-full-screen', () => send('overlay:fullscreen', true));
  win.on('leave-full-screen', () => send('overlay:fullscreen', false));
  win.on('resized', persistBounds);
  win.on('moved', persistBounds);

  function send(channel, payload) {
    if (!win.isDestroyed()) win.webContents.send(channel, payload);
  }

  let saveTimer = null;
  function persistBounds() {
    if (saveTimer) return;
    saveTimer = setTimeout(() => {
      saveTimer = null;
      if (win.isDestroyed() || win.isFullScreen()) return;
      settings.set('bounds', win.getBounds());
    }, 400);
  }

  // ——— анимация размера при смене режима ———
  let tween = null;
  function stopTween() {
    if (tween) {
      clearInterval(tween);
      tween = null;
    }
  }

  function animateTo(target, duration) {
    stopTween();
    if (settings.get('motion') === 'off') {
      win.setBounds(clampToScreens(target));
      persistBounds();
      return;
    }
    const from = win.getBounds();
    const start = Date.now();
    const dur = duration || 240;
    tween = setInterval(() => {
      const t = Math.min(1, (Date.now() - start) / dur);
      const k = easeOutCubic(t);
      win.setBounds({
        x: Math.round(from.x + (target.x - from.x) * k),
        y: Math.round(from.y + (target.y - from.y) * k),
        width: Math.round(from.width + (target.width - from.width) * k),
        height: Math.round(from.height + (target.height - from.height) * k)
      });
      if (t >= 1) {
        stopTween();
        persistBounds();
      }
    }, 16);
  }

  let currentMode = 'empty';

  function setMode(mode) {
    if (!DEFAULT_CARD_BY_MODE[mode] || mode === currentMode) {
      currentMode = mode;
      return;
    }
    // Запоминаем размер карточки предыдущего режима.
    const sizes = Object.assign({}, settings.get('sizeByMode') || {});
    sizes[currentMode] = cardSizeFromWindow(win.getBounds());
    settings.set('sizeByMode', sizes);

    currentMode = mode;
    const card = sizes[mode] || DEFAULT_CARD_BY_MODE[mode];
    const b = win.getBounds();
    const target = windowRectForCard(card, { x: b.x + margin(), y: b.y + margin() });
    animateTo(target, 240);
  }

  // ——— перетаскивание ———
  let drag = null;
  let poll = null;

  function startPolling(handler) {
    stopPolling();
    poll = setInterval(handler, 16);
  }
  function stopPolling() {
    if (poll) {
      clearInterval(poll);
      poll = null;
    }
  }

  function dragStart(sx, sy) {
    stopTween();
    hooks.pausePassthrough && hooks.pausePassthrough();
    drag = { sx, sy, base: win.getBounds(), kind: 'drag' };
    startPolling(() => {
      if (!drag) return;
      const c = screen.getCursorScreenPoint();
      const next = clampToScreens({
        x: drag.base.x + (c.x - drag.sx),
        y: drag.base.y + (c.y - drag.sy),
        width: drag.base.width,
        height: drag.base.height
      });
      win.setPosition(next.x, next.y);
    });
  }

  function dragEnd() {
    stopPolling();
    drag = null;
    persistBounds();
    hooks.resumePassthrough && hooks.resumePassthrough();
  }

  // ——— изменение размера ———
  let resize = null;

  function resizeStart(handle, sx, sy) {
    stopTween();
    hooks.pausePassthrough && hooks.pausePassthrough();
    resize = { handle, sx, sy, base: win.getBounds() };
    startPolling(() => {
      if (!resize) return;
      const c = screen.getCursorScreenPoint();
      const dx = c.x - resize.sx;
      const dy = c.y - resize.sy;
      const b = resize.base;
      let { x, y, width, height } = b;
      const m = margin();

      if (handle.includes('e')) width = b.width + dx;
      if (handle.includes('s')) height = b.height + dy;
      if (handle.includes('w')) {
        width = b.width - dx;
        x = b.x + dx;
      }
      if (handle.includes('n')) {
        height = b.height - dy;
        y = b.y + dy;
      }

      // Не даём уйти карточке ниже минимума.
      const minW = MIN_CARD.w + m * 2;
      const minH = MIN_CARD.h + m * 2;
      if (width < minW) {
        if (handle.includes('w')) x = b.x + b.width - minW;
        width = minW;
      }
      if (height < minH) {
        if (handle.includes('n')) y = b.y + b.height - minH;
        height = minH;
      }

      win.setBounds(clampToScreens({ x, y, width, height }));
    });
  }

  function resizeEnd() {
    stopPolling();
    resize = null;
    // Карточка изменилась — просим рендерер заново отправить регионы.
    send('window:resized');
    persistBounds();
    hooks.resumePassthrough && hooks.resumePassthrough();
  }

  // ——— смена прозрачного отступа ———
  function applyMargin() {
    const b = win.getBounds();
    const card = cardSizeFromWindow(b);
    const target = windowRectForCard(card, { x: b.x + margin(), y: b.y + margin() });
    animateTo(target, 200);
  }

  function saveModeSize(mode) {
    const sizes = Object.assign({}, settings.get('sizeByMode') || {});
    sizes[mode] = cardSizeFromWindow(win.getBounds());
    settings.set('sizeByMode', sizes);
  }

  return {
    win,
    setMode,
    saveModeSize,
    dragStart,
    dragEnd,
    resizeStart,
    resizeEnd,
    applyMargin,
    persistBounds,
    stopAll() {
      stopTween();
      stopPolling();
    }
  };
}

module.exports = { createWindowCtl, DEFAULT_CARD_BY_MODE };
