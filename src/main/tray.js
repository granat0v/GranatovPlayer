'use strict';
/* Иконка в трее: быстрый доступ и честный выход. */

const path = require('node:path');
const { Tray, Menu, nativeImage } = require('electron');

function createTray({ app, actions, overlay, log }) {
  const iconPath = path.join(__dirname, '../../assets/icon.png');
  let image = nativeImage.createFromPath(iconPath);
  if (image.isEmpty()) log('tray: иконка не найдена, беру пустую');
  else image = image.resize({ width: 20, height: 20, quality: 'best' });

  const tray = new Tray(image);
  tray.setToolTip('grtvSprain — растяг по бинду');

  const build = () => {
    const stretched = actions.snapshot().stretched;
    const menu = Menu.buildFromTemplate([
          { label: 'Открыть grtvSprain', click: () => actions.showMain() },
          { type: 'separator' },
          {
            label: stretched ? 'Выключить растяг' : 'Включить растяг',
            click: async () => {
              const result = await actions.toggleStretch({});
              if (result && result.ok === false) actions.showOverlay(false, '');
            }
          },
          { type: 'separator' },
          { label: `Бинд: ${actions.snapshot().settings.hotkey || '—'}`, enabled: false },
          { type: 'separator' },
          {
            label: 'Выход',
            click: () => {
              app.isQuitting = true;
              if (overlay) overlay.destroy();
              app.quit();
            }
          }
        ]);
    tray.setContextMenu(menu);
  };

  build();
  tray.on('click', () => actions.showMain());
  tray.on('double-click', () => actions.showMain());
  return { tray, refresh: build };
}

module.exports = { createTray };
