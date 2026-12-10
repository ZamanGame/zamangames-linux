// Leftover sweep (main/paths-cleanup.js). Owner decision 2026-12-10: leftovers that are no longer
// needed are deleted for real after 24h; only the kv .bak stays, and nothing else is touched.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const pc = require('../main/paths-cleanup');

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2026, 11, 10, 9, 0, 0);

function tmpPair() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pc-'));
  const tmpDir = path.join(root, 'tmp'); const userData = path.join(root, 'ud');
  fs.mkdirSync(tmpDir); fs.mkdirSync(userData);
  return { root, tmpDir, userData };
}
const aged = (p, ms) => { const t = new Date(NOW - ms); fs.utimesSync(p, t, t); };
const plan = (t, u) => pc.plan({ tmpDir: t, userData: u, now: NOW });

test('an old download work folder is really deleted', () => {
  const { tmpDir, userData } = tmpPair();
  const work = path.join(tmpDir, 'zg-update-old');
  fs.mkdirSync(work);
  fs.writeFileSync(path.join(work, 'release.zip'), 'x'.repeat(128));
  aged(work, 2 * DAY);
  const items = plan(tmpDir, userData);
  assert.equal(items.length, 1);
  assert.equal(items[0].action, 'delete');
  const r = pc.apply(items);
  assert.equal(r.deleted, 1);
  assert.equal(fs.existsSync(work), false, 'gone from the disk, not moved somewhere else');
  assert.ok(r.bytes >= 128, 'freed size counted');
});

test('a work folder younger than 24h is never touched', () => {
  const { tmpDir, userData } = tmpPair();
  const work = path.join(tmpDir, 'zg-update-now'); fs.mkdirSync(work);
  aged(work, 23 * HOUR);
  const items = plan(tmpDir, userData);
  assert.equal(items[0].action, 'keep');
  assert.equal(pc.apply(items).deleted, 0);
  assert.ok(fs.existsSync(work));
});

test('an old helper script is deleted, a fresh one is kept', () => {
  const { tmpDir, userData } = tmpPair();
  const oldScript = path.join(tmpDir, 'zg-update-1.sh'); fs.writeFileSync(oldScript, '#!/bin/sh\n');
  const newScript = path.join(tmpDir, 'zg-update-2.sh'); fs.writeFileSync(newScript, '#!/bin/sh\n');
  aged(oldScript, 30 * HOUR);
  const items = plan(tmpDir, userData);
  pc.apply(items);
  assert.equal(fs.existsSync(oldScript), false);
  assert.ok(fs.existsSync(newScript));
});

test('unrelated files in the temp folder are not listed and not deleted', () => {
  const { tmpDir, userData } = tmpPair();
  const mine = path.join(tmpDir, 'notes.txt'); fs.writeFileSync(mine, 'mine'); aged(mine, 40 * DAY);
  const other = path.join(tmpDir, 'zg-backup-old'); fs.mkdirSync(other); aged(other, 40 * DAY);
  assert.deepEqual(plan(tmpDir, userData), []);
  assert.ok(fs.existsSync(mine)); assert.ok(fs.existsSync(other));
});

test('a holding folder from an older build is deleted after 24h, kept before that', () => {
  const { tmpDir, userData } = tmpPair();
  const old = path.join(userData, '_cleanup-2026-11-01'); fs.mkdirSync(old); aged(old, 2 * DAY);
  const legacy = path.join(userData, '_legacy-2026-11-02'); fs.mkdirSync(legacy); aged(legacy, 30 * DAY);
  const fresh = path.join(userData, '_cleanup-2026-12-09'); fs.mkdirSync(fresh); aged(fresh, 2 * HOUR);
  const items = plan(tmpDir, userData);
  const byPath = Object.fromEntries(items.map((i) => [i.path, i]));
  assert.equal(byPath[old].action, 'delete');
  assert.equal(byPath[legacy].action, 'delete');
  assert.equal(byPath[fresh].action, 'keep');
  pc.apply(items);
  assert.equal(fs.existsSync(old), false);
  assert.equal(fs.existsSync(legacy), false);
  assert.ok(fs.existsSync(fresh));
});

test('a dead lock is deleted, a live lock is kept', () => {
  const { tmpDir, userData } = tmpPair();
  const f = path.join(userData, 'update.lock');
  fs.writeFileSync(f, '999999');
  let items = plan(tmpDir, userData);
  assert.equal(items[0].kind, 'update-lock');
  assert.equal(items[0].action, 'delete');
  pc.apply(items);
  assert.equal(fs.existsSync(f), false);
  fs.writeFileSync(f, String(process.pid));
  items = plan(tmpDir, userData);
  assert.equal(items[0].action, 'keep');
  assert.ok(fs.existsSync(f));
});

test('the kv .bak and the user data around it are never deleted, however old', () => {
  const { tmpDir, userData } = tmpPair();
  const bak = path.join(userData, 'data.json.bak'); fs.writeFileSync(bak, '{}'); aged(bak, 400 * DAY);
  const data = path.join(userData, 'data.json'); fs.writeFileSync(data, '{}'); aged(data, 400 * DAY);
  const saves = path.join(userData, 'saves'); fs.mkdirSync(saves);
  const save = path.join(saves, 'game.srm'); fs.writeFileSync(save, 'save'); aged(save, 400 * DAY);
  const cfg = path.join(userData, 'retroarch.cfg'); fs.writeFileSync(cfg, 'x'); aged(cfg, 400 * DAY);
  const items = plan(tmpDir, userData);
  assert.equal(items.length, 1, 'only the .bak is even reported');
  assert.equal(items[0].kind, 'kv-backup');
  assert.equal(items[0].action, 'keep');
  assert.equal(pc.apply(items).deleted, 0);
  for (const f of [bak, data, save, cfg]) assert.ok(fs.existsSync(f), 'still there: ' + f);
});

test('a delete is refused when the path is not inside its root', () => {
  const { tmpDir, userData } = tmpPair();
  const outside = path.join(userData, 'data.json'); fs.writeFileSync(outside, '{}');
  const items = [{ path: outside, kind: 'tmp-update-dir', root: tmpDir, action: 'delete', why: 'test' }];
  const r = pc.apply(items);
  assert.equal(r.deleted, 0);
  assert.equal(items[0].action, 'kept');
  assert.match(items[0].why, /delete failed/);
  assert.ok(fs.existsSync(outside));
});

test('dryRun reports without deleting anything', () => {
  const { tmpDir, userData } = tmpPair();
  const work = path.join(tmpDir, 'zg-update-dry'); fs.mkdirSync(work); aged(work, 5 * DAY);
  const r = pc.sweep({ tmpDir, userData, now: NOW, dryRun: true });
  assert.equal(r.ok, true);
  assert.equal(r.deleted, 0);
  assert.ok(fs.existsSync(work));
  assert.equal(r.items[0].action, 'delete');
});

test('sweep deletes and reports the count and the freed bytes', () => {
  const { tmpDir, userData } = tmpPair();
  const work = path.join(tmpDir, 'zg-update-real');
  fs.mkdirSync(work); fs.writeFileSync(path.join(work, 'part.bin'), 'y'.repeat(2048)); aged(work, 3 * DAY);
  const bak = path.join(userData, 'data.json.bak'); fs.writeFileSync(bak, '{}'); aged(bak, 60 * DAY);
  const r = pc.sweep({ tmpDir, userData, now: NOW });
  assert.equal(r.ok, true);
  assert.equal(r.deleted, 1);
  assert.equal(r.kept, 1);
  assert.ok(r.bytes >= 2048);
  assert.equal(fs.existsSync(work), false);
  assert.ok(fs.existsSync(bak));
});
