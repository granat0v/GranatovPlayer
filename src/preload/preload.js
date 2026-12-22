'use strict';
// Мост рендерера: изолированный API без nodeIntegration.
const { contextBridge, ipcRenderer } = require('electron');

function on(channel, callback) {
  const handler = (_event, ...args) => callback(...args);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

contextBridge.exposeInMainWorld('gp', {
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    set: (key, value) => ipcRenderer.invoke('settings:set', key, value),
    onChanged: (cb) => on('settings:changed', cb)
  },
  dialog: {
    open: (kind) => ipcRenderer.invoke('dialog:open', kind)
  },
  file: {
    readText: (filePath) => ipcRenderer.invoke('file:read-text', filePath)
  },
  window: {
    hide: () => ipcRenderer.send('window:hide'),
    quit: () => ipcRenderer.send('window:quit'),
    fullscreenToggle: () => ipcRenderer.send('window:fullscreen-toggle'),
    onFullscreen: (cb) => on('overlay:fullscreen', cb),
    onResized: (cb) => on('window:resized', cb),
    show: () => ipcRenderer.send('overlay:show')
  },
  chrome: {
    dragStart: (sx, sy) => ipcRenderer.send('chrome:drag-start', sx, sy),
    dragEnd: () => ipcRenderer.send('chrome:drag-end'),
    resizeStart: (handle, sx, sy) => ipcRenderer.send('chrome:resize-start', handle, sx, sy),
    resizeEnd: () => ipcRenderer.send('chrome:resize-end')
  },
  regions: {
    set: (regions) => ipcRenderer.send('regions:set', regions)
  },
  passthrough: {
    get: () => ipcRenderer.invoke('passthrough:get'),
    toggleOverride: () => ipcRenderer.invoke('passthrough:toggle-override'),
    onState: (cb) => on('passthrough:state', cb)
  },
  music: {
    search: (term, opts) => ipcRenderer.invoke('music:search', term, opts),
    tags: (filePath, opts) => ipcRenderer.invoke('music:tags', filePath, opts),
    clearCache: () => ipcRenderer.invoke('music:clear-cache')
  },
  hotkeys: {
    test: (accelerator) => ipcRenderer.invoke('hotkeys:test', accelerator),
    onAction: (cb) => on('hotkey', cb)
  },
  overlay: {
    onMode: (cb) => on('overlay:mode', cb),
    setMode: (mode) => ipcRenderer.send('overlay:mode', mode),
    saveModeSize: (mode) => ipcRenderer.send('overlay:save-mode-size', mode)
  },
  app: {
    info: () => ipcRenderer.invoke('app:info'),
    relaunch: () => ipcRenderer.invoke('app:relaunch')
  },
  update: {
    onEvent: (cb) => on('update:event', cb)
  },
  smtc: {
    on: (cb) => on('media:smtc', cb),
    cmd: (command) => ipcRenderer.send('media:cmd', command)
  },
  desktop: {
    windows: () => ipcRenderer.invoke('desktop:windows'),
    use: (id) => ipcRenderer.invoke('desktop:use', id)
  },
  log: {
    write: (message) => ipcRenderer.send('renderer:log', message),
    ready: () => ipcRenderer.send('renderer:ready')
  }
});
