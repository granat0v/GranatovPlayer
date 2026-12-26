'use strict';
/* Безопасный мост: в renderer попадает только список разрешённых каналов. */

const { contextBridge, ipcRenderer } = require('electron');

const INVOKE = new Set([
  'app:state',
  'app:info',
  'app:check-update',
  'app:open-external',
  'settings:patch',
  'games:select',
  'games:add',
  'games:remove',
  'games:running',
  'games:running-apps',
  'games:detect',
  'games:pick-exe',
  'stretch:set',
  'stretch:toggle',
  'stretch:reset',
  'stretch:preview',
  'hotkey:set',
  'display:list',
  'system:open-data',
  'system:reset',
  'window:action'
]);

const EVENTS = new Set(['engine:state', 'engine:toggle', 'engine:error', 'engine:foreground', 'engine:hotkeys', 'overlay:show']);

contextBridge.exposeInMainWorld('grtv', {
  platform: process.platform,
  versions: { electron: process.versions.electron, chrome: process.versions.chrome },
  invoke(channel, payload) {
    if (!INVOKE.has(channel)) return Promise.reject(new Error('канал недоступен: ' + channel));
    return ipcRenderer.invoke(channel, payload);
  },
  on(channel, callback) {
    if (!EVENTS.has(channel)) return () => {};
    const listener = (_event, data) => callback(data);
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
  }
});
