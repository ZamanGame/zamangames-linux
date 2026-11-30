'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const applog = require('../main/applog');

test('log lines are readable text with local time, no file names, no user name', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lg-'));
  applog.init(dir);
  const user = path.basename(os.homedir());
  applog.log('launch.start', { system: 'ps1', emulator: 'duckstation', file: 'Secret Game.iso', err: 'failed in /home/' + user + '/x' });
  applog.log('settings.changed', { keys: 'lang,theme' });
  const txt = applog.tail(10);
  assert.match(txt.split('\n')[0], /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d \[launch\] start system=ps1 emulator=duckstation/);
  assert.ok(!txt.includes('Secret Game'));
  if (user.length > 2) assert.ok(!txt.includes(user));
  assert.match(txt, /\[settings\] changed keys=lang,theme/);
  const b = applog.bundleText({ version: '1.0.23' });
  assert.match(b, /^Zaman Games log\ncreated: \d{4}/);
  assert.match(b, /version: 1\.0\.23/);
});

test('total size stays under 5 MB and clearOld removes the old file', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lg-'));
  const f = applog.init(dir);
  fs.writeFileSync(f, 'x'.repeat(2800 * 1024));
  applog.init(dir);
  applog.log('a.b', {});
  assert.ok(applog.sizeBytes() <= applog.TOTAL_MAX);
  assert.ok(fs.existsSync(path.join(dir, 'app.log.old')));
  applog.clearOld(false);
  assert.ok(!fs.existsSync(path.join(dir, 'app.log.old')));
});

test('logs handler channels exist', () => {
  const seen = [];
  require('../main/handlers/logs').register({ handle: (ch) => seen.push(ch) });
  for (const c of ['status', 'open', 'tail', 'export', 'clearOld', 'event']) assert.ok(seen.includes('logs:' + c), c);
});
