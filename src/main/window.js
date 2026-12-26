'use strict';
/* Главное окно: без системной рамки, со своим заголовком и анимациями. */

const path = require('node:path');
const { BrowserWindow, shell, screen } = require('electron');

/** Ноутбук — это 1366×768 или рабочая область с панелью задач: считаем окно от экрана. */
function fitToWorkArea() {
  const area = screen.getPrimaryDisplay().workAreaSize;
  const width = Math.max(960, Math.min(1360, area.width - 72));
  const height = Math.max(600, Math.min(880, area.height - 64));
  return { width, height, area };
}

function createMainWindow({ log, onClose }) {
  const size = fitToWorkArea();
  log(`окно: ${size.width}×${size.height} (рабочая область ${size.area.width}×${size.area.height})`);

  const win = new BrowserWindow({
    width: size.width,
    height: size.height,
    minWidth: 920,
    minHeight: 580,
    useContentSize: true,
    center: true,
    show: false,
    frame: false,
    roundedCorners: true,
    backgroundColor: '#06070b',
    title: 'grtvSprain',
    icon: path.join(__dirname, '../../assets/icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false
    }
  });

  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, '../renderer/index.html'));

  win.once('ready-to-show', () => {
    win.show();
    log('окно показано');
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  win.on('close', (event) => onClose(event, win));
  return win;
}

module.exports = { createMainWindow };
