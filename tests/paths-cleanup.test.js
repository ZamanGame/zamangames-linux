// Leftover sweep (main/paths-cleanup.js): nothing is deleted, only moved and logged.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const pc = require('../main/paths-cleanup');

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 10, 9, 0, 0);

function tmpPair() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pc-'));
  const tmpDir = path.join(root, 'tmp'); const userData = path.join(root, 'ud');
  fs.mkdirSync(tmpDir); fs.mkdirSync(userData);
  return { root, tmpDir, userData };
}
const aged = (p, days) => { const t = new Date(NOW - days * DAY); fs.utimesSync(p, t, t); };
const plan = (t, u) => pc.plan({ tmpDir: t, userData: u, now: NOW });

test('a download work folder from today is left alone', () => {
  const { tmpDir, userData } = tmpPair();
  fs.mkdirSync(path.join(tmpDir, 'zg-update-abc'));
  const items = plan(tmpDir, userData);
  assert.equal(items.length, 1);
  assert.equal(items[0].action, 'keep');
  assert.equal(items[0].kind, 'tmp-update-dir');
});

test('an old work folder and its helper script are moved, never deleted', () => {
  const { tmpDir, userData } = tmpPair();
  const work = path.join(tmpDir, 'zg-update-old'); fs.mkdirSync(work);
  fs.writeFileSync(path.join(work, 'release.zip'), 'x'.repeat(64));
  const script = path.join(tmpDir, 'zg-update-1.sh'); fs.writeFileSync(script, '#!/bin/sh\n');
  aged(work, 2); aged(script, 2);
  const items = plan(tmpDir, userData);
  assert.equal(items.length, 2);
  assert.ok(items.every((i) => i.action === 'move'));
  const moved = pc.apply(items);
  assert.equal(moved, 2);
  assert.equal(fs.existsSync(work), false, 'gone from the temp folder');
  assert.equal(fs.existsSync(script), false);
  const dests = items.map((i) => i.dest);
  for (const d of dests) assert.ok(fs.existsSync(d), 'still on disk under the holding folder: ' + d);
  assert.ok(dests.every((d) => d.includes('_cleanup-' + new Date(NOW).toISOString().slice(0, 10))));
});

test('unrelated temp files are not listed at all', () => {
  const { tmpDir, userData } = tmpPair();
  fs.writeFileSync(path.join(tmpDir, 'notes.txt'), 'mine');
  aged(path.join(tmpDir, 'notes.txt'), 30);
  assert.deepEqual(plan(tmpDir, userData), []);
});

test('an old holding folder is swept, a recent one is kept', () => {
  const { tmpDir, userData } = tmpPair();
  const old = path.join(userData, '_legacy-2026-01-01'); fs.mkdirSync(old);
  const fresh = path.join(userData, '_legacy-2026-12-09'); fs.mkdirSync(fresh);
  aged(old, 40); aged(fresh, 1);
  const items = plan(tmpDir, userData);
  const byPath = Object.fromEntries(items.map((i) => [i.path, i]));
  assert.equal(byPath[old].action, 'move');
  assert.equal(byPath[fresh].action, 'keep');
});

test('a lock whose process is gone is moved; a live lock is left', () => {
  const { tmpDir, userData } = tmpPair();
  const dead = path.join(userData, 'update.lock'); fs.writeFileSync(dead, '999999');
  const items = plan(tmpDir, userData);
  assert.equal(items.length, 1);
  assert.equal(items[0].kind, 'update-lock');
  assert.equal(items[0].action, 'move');
  fs.unlinkSync(dead);
  fs.writeFileSync(dead, String(process.pid));
  const live = plan(tmpDir, userData);
  assert.equal(live.length, 1);
  assert.equal(live[0].action, 'keep');
});

test('the kv .bak fallback is reported but never moved', () => {
  const { tmpDir, userData } = tmpPair();
  fs.writeFileSync(path.join(userData, 'data.json.bak'), '{}');
  aged(path.join(userData, 'data.json.bak'), 90);
  const items = plan(tmpDir, userData);
  assert.equal(items.length, 1);
  assert.equal(items[0].kind, 'kv-backup');
  assert.equal(items[0].action, 'keep');
  assert.equal(pc.apply(items), 0);
  assert.ok(fs.existsSync(path.join(userData, 'data.json.bak')));
});

test('dryRun reports without touching anything', () => {
  const { tmpDir, userData } = tmpPair();
  const work = path.join(tmpDir, 'zg-update-dry'); fs.mkdirSync(work); aged(work, 5);
  const r = pc.sweep({ tmpDir, userData, now: NOW, dryRun: true });
  assert.equal(r.ok, true);
  assert.equal(r.moved, 0);
  assert.ok(fs.existsSync(work));
  assert.equal(r.items[0].action, 'move');
});
