'use strict';
/* Главное окно: без системной рамки, со своим заголовком и анимациями. */

const path = require('node:path');
const { BrowserWindow, shell } = require('electron');

function createMainWindow({ log, onClose }) {
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 1040,
    minHeight: 660,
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
