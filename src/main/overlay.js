'use strict';
/* Плашка «РАСТЯГ ВКЛ / ВЫКЛ» поверх игры. */

const path = require('node:path');
const { BrowserWindow, screen } = require('electron');

const WIDTH = 396;
const HEIGHT = 104;

class Overlay {
  constructor({ log }) {
    this.log = log || (() => {});
    this.win = null;
    this.timer = null;
  }

  ensure() {
    if (this.win && !this.win.isDestroyed()) return this.win;
    this.win = new BrowserWindow({
      width: WIDTH,
      height: HEIGHT,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      focusable: false,
      show: false,
      hasShadow: false,
      alwaysOnTop: true,
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false
      }
    });
    this.win.setAlwaysOnTop(true, 'screen-saver');
    this.win.setIgnoreMouseEvents(true, { forward: true });
    this.win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    this.win.loadFile(path.join(__dirname, '../renderer/overlay.html'));
    this.win.on('closed', () => {
      this.win = null;
    });
    return this.win;
  }

  show(on, accelerator) {
    try {
      const win = this.ensure();
      const display = screen.getPrimaryDisplay();
      const { x, y, width } = display.workArea;
      win.setBounds({ x: Math.round(x + width - WIDTH - 26), y: Math.round(y + 26), width: WIDTH, height: HEIGHT });

      const send = () => {
        if (!win.isDestroyed()) win.webContents.send('overlay:show', { on, accelerator: accelerator || '' });
      };
      if (win.webContents.isLoading()) win.webContents.once('did-finish-load', send);
      else send();

      win.showInactive();
      if (this.timer) clearTimeout(this.timer);
      // Плашка живёт только пару секунд: после показа окно уничтожаем, чтобы
      // поверх игры не оставалось лишнего topmost-слоя (это стоит кадров).
      this.timer = setTimeout(() => this.destroy(), 1700);
    } catch (error) {
      this.log('overlay: ' + error.message);
    }
  }

  hide() {
    if (this.win && !this.win.isDestroyed()) this.win.hide();
  }

  destroy() {
    if (this.timer) clearTimeout(this.timer);
    if (this.win && !this.win.isDestroyed()) this.win.destroy();
    this.win = null;
  }
}

module.exports = { Overlay };
