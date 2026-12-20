'use strict';
// Лог работы приложения: пишется в %APPDATA%\GranatovPlayer\logs\main.log
// Даже если приложение падает — последняя строка показывает, где оно остановилось.
const fs = require('fs');
const path = require('path');
const os = require('os');

let dir = null;
try {
  // eslint-disable-next-line global-require
  const { app } = require('electron');
  dir = path.join(app.getPath('userData'), 'logs');
} catch (_) {
  dir = path.join(os.tmpdir(), 'granatovplayer-logs');
}

try {
  fs.mkdirSync(dir, { recursive: true });
} catch (_) {
  /* ignore */
}

const file = path.join(dir, 'main.log');

function log(message) {
  try {
    fs.appendFileSync(file, '[' + new Date().toISOString() + '] ' + message + '\n');
  } catch (_) {
    /* ignore */
  }
}

function logError(where, err) {
  const text = err && err.stack ? err.stack : String(err);
  log('ОШИБКА ' + where + ': ' + text);
}

module.exports = { log, logError, file };
