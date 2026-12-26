'use strict';
/* Простой лог в файл: помогает разбирать проблемы на чужой машине. */

const fs = require('node:fs');
const path = require('node:path');

function createLog(dir) {
  const folder = path.join(dir, 'logs');
  const file = path.join(folder, 'main.log');
  try {
    fs.mkdirSync(folder, { recursive: true });
    if (fs.existsSync(file) && fs.statSync(file).size > 1024 * 1024) {
      fs.renameSync(file, path.join(folder, 'main.old.log'));
    }
  } catch {
    /* лог не критичен */
  }

  return (message) => {
    const line = `${new Date().toISOString()} ${message}`;
    if (process.env.GRTVSPRAIN_DEBUG) console.log(line);
    try {
      fs.appendFileSync(file, line + '\n');
    } catch {
      /* диск может быть недоступен */
    }
  };
}

module.exports = { createLog };
