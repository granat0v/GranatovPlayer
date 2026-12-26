'use strict';
/* IPC: интерфейс → движок. Только белый список каналов. */

const { ipcMain, shell } = require('electron');

function registerIpc({ actions, engine, store, log, getWindow }) {
  const handle = (channel, fn) => {
    ipcMain.removeHandler(channel);
    ipcMain.handle(channel, async (_event, payload) => {
      try {
        return await fn(payload);
      } catch (error) {
        log(`ipc ${channel}: ${error.message}`);
        return { ok: false, error: error.message };
      }
    });
  };

  handle('app:state', () => actions.snapshot());
  handle('app:info', () => actions.info());
  handle('app:check-update', () => actions.checkUpdate());
  handle('app:open-external', async (url) => {
    if (/^https?:\/\//i.test(String(url || ''))) await shell.openExternal(url);
    return true;
  });

  handle('settings:patch', (patch) => actions.patch(patch || {}));
  handle('games:select', (id) => actions.selectGame(id));
  handle('games:add', (game) => actions.addGame(game));
  handle('games:remove', (id) => actions.removeGame(id));
  handle('games:running', () => actions.runningGames());
  handle('games:running-apps', (payload) => actions.runningApps({ force: !!(payload && payload.fresh) }));
  handle('games:detect', () => actions.detectGames({ force: true }));
  handle('games:pick-exe', () => actions.pickExe());

  handle('stretch:set', async (on) => {
    const result = on ? await actions.applyStretch({ reason: 'manual' }) : await actions.releaseStretch({});
    return {
      ok: result.ok !== false,
      stretched: engine.stretched,
      monitors: engine.monitors,
      error: result.error || null
    };
  });
  handle('stretch:toggle', async () => {
    const result = await actions.toggleStretch({ reason: 'manual' });
    return { ok: result.ok !== false, stretched: engine.stretched, monitors: engine.monitors, error: result.error || null };
  });
  handle('stretch:preview', async () => {
    const result = await actions.previewStretch();
    return { ok: result.ok !== false, stretched: engine.stretched, monitors: engine.monitors, method: result.method || null, error: result.error || null };
  });
  handle('stretch:reset', async () => {
    const result = await actions.resetStretch();
    return { ok: result.ok !== false, stretched: engine.stretched, monitors: engine.monitors, error: result.error || null };
  });

  handle('hotkey:set', ({ accelerator, gameId }) => actions.setHotkey(accelerator, gameId));
  handle('display:list', async () => {
    await engine.refreshMonitors();
    return engine.monitors;
  });

  handle('system:open-data', () => actions.openData());
  handle('system:reset', () => actions.resetAll());

  handle('window:action', (action) => {
    const win = getWindow();
    if (!win) return false;
    if (action === 'minimize') win.minimize();
    else if (action === 'close') win.close();
    else if (action === 'hide') win.hide();
    else if (action === 'reload') win.reload();
    return true;
  });

  log('ipc зарегистрирован');
}

module.exports = { registerIpc };
