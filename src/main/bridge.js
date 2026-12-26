'use strict';
/* Постоянный процесс PowerShell со скомпилированным C#-мостом.
   Общается построчным JSON: быстрый отклик, один Add-Type на всё время работы. */

const { spawn } = require('node:child_process');
const path = require('node:path');
const { EventEmitter } = require('node:events');

const SCRIPT = path.join(__dirname, 'display-bridge.ps1');
const IS_WIN = process.platform === 'win32';

class DisplayBridge extends EventEmitter {
  constructor(log) {
    super();
    this.log = log || (() => {});
    this.child = null;
    this.buffer = '';
    this.seq = 1;
    this.pending = new Map();
    this.ready = false;
    this.restarts = 0;
    this.lastRestartAt = 0;
    this.stopped = false;
  }

  start() {
    if (!IS_WIN) {
      this.ready = true;
      this.log('bridge: не Windows — работаем в режиме предпросмотра');
      return;
    }
    if (this.child || this.stopped) return;

    const args = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT];
    this.child = spawn('powershell.exe', args, { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });

    this.child.stdout.setEncoding('utf8');
    this.child.stdout.on('data', (chunk) => this.onData(chunk));
    this.child.stderr.setEncoding('utf8');
    this.child.stderr.on('data', (chunk) => {
      const text = String(chunk).trim();
      if (text) this.log('bridge stderr: ' + text.slice(0, 800));
    });
    this.child.on('error', (error) => {
      this.log('bridge error: ' + error.message);
      this.ready = false;
    });
    this.child.on('exit', (code) => {
      this.log('bridge exit: ' + code);
      this.child = null;
      this.ready = false;
      for (const [, item] of this.pending) {
        clearTimeout(item.timer);
        item.reject(new Error('мост дисплея остановился'));
      }
      this.pending.clear();
      this.maybeRestart();
    });

    this.ready = true;
    this.log('bridge: запущен');
  }

  maybeRestart() {
    if (this.stopped || !IS_WIN) return;
    const now = Date.now();
    if (now - this.lastRestartAt < 20000 && this.restarts > 3) {
      this.log('bridge: слишком частые падения, перезапуск отключён');
      return;
    }
    if (now - this.lastRestartAt > 60000) this.restarts = 0;
    this.restarts += 1;
    this.lastRestartAt = now;
    setTimeout(() => this.start(), 800);
  }

  onData(chunk) {
    this.buffer += chunk;
    let index = this.buffer.indexOf('\n');
    while (index >= 0) {
      const line = this.buffer.slice(0, index).trim();
      this.buffer = this.buffer.slice(index + 1);
      if (line.startsWith('{')) {
        try {
          const payload = JSON.parse(line);
          const item = this.pending.get(payload.id);
          if (item) {
            clearTimeout(item.timer);
            this.pending.delete(payload.id);
            item.resolve(payload);
          }
        } catch (error) {
          this.log('bridge: не разобрал ответ: ' + line.slice(0, 200));
        }
      }
      index = this.buffer.indexOf('\n');
    }
  }

  call(cmd, params = {}, timeout = 6000) {
    if (!IS_WIN) return this.simulate(cmd, params);
    if (!this.child) this.start();
    if (!this.child) return Promise.reject(new Error('мост дисплея недоступен'));

    const id = this.seq++;
    const payload = Object.assign({ id, cmd }, params);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('мост дисплея не ответил на «' + cmd + '»'));
      }, timeout);
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.child.stdin.write(JSON.stringify(payload) + '\n');
      } catch (error) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(error);
      }
    });
  }

  /* Заглушка для не-Windows: интерфейс и тесты работают, режим не меняется. */
  simulate(cmd, params) {
    const monitors = [
      {
        id: 'sim:0:0',
        gdi: '\\\\.\\DISPLAY1',
        name: 'Виртуальный дисплей',
        width: 1920,
        height: 1080,
        refresh: 60,
        scaling: 'aspectratio',
        primary: true
      }
    ];
    const base = { ok: true, monitors };
    switch (cmd) {
      case 'monitors':
        return Promise.resolve(base);
      case 'scaling':
        return Promise.resolve(Object.assign({}, base, { code: 0 }));
      case 'setMode':
        return Promise.resolve(Object.assign({}, base, { code: 0 }));
      case 'foreground':
        return Promise.resolve({ ok: true, process: '', title: '', pid: 0 });
      case 'modes':
        return Promise.resolve({ ok: true, modes: [{ width: 1920, height: 1080, refresh: 60 }] });
      default:
        return Promise.resolve(Object.assign({}, base, { ok: false, error: 'предпросмотр' }));
    }
  }

  async health() {
    try {
      const result = await this.call('ping', {}, 4000);
      return !!result.ok;
    } catch {
      return false;
    }
  }

  stop() {
    this.stopped = true;
    if (this.child) {
      try {
        this.child.stdin.end();
        this.child.kill();
      } catch {
        /* процесс уже завершился */
      }
      this.child = null;
    }
  }
}

module.exports = { DisplayBridge, IS_WIN, SCRIPT };
