// U-05: the update lock file (main/lib/update-lock.js).
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const lock = require('../main/lib/update-lock');

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ul-'));
const aliveAll = () => true; // every pid looks alive
const deadAll = () => { throw Object.assign(new Error('ESRCH'), { code: 'ESRCH' }); };

test('a live holder blocks a second update', () => {
  const d = dir();
  assert.deepEqual(lock.acquire(d, 111, aliveAll), { ok: true });
  const r = lock.acquire(d, 222, aliveAll);
  assert.equal(r.ok, false); assert.equal(r.reason, 'busy'); assert.equal(r.pid, 111);
});

test('the same holder re-acquiring is fine; a dead holder is stale and taken over', () => {
  const d = dir();
  assert.equal(lock.acquire(d, 111, aliveAll).ok, true);
  assert.equal(lock.acquire(d, 111, aliveAll).ok, true, 're-entrant for the holder itself');
  assert.equal(lock.acquire(d, 222, deadAll).ok, true, 'stale lock (pid 111 dead) is replaced');
  assert.equal(fs.readFileSync(lock.lockFile(d), 'utf8'), '222');
});

test('release only releases your own lock', () => {
  const d = dir();
  lock.acquire(d, 111, aliveAll);
  assert.equal(lock.release(d, 222), false, 'a stranger cannot break the lock');
  assert.ok(fs.existsSync(lock.lockFile(d)));
  assert.equal(lock.release(d, 111), true);
  assert.ok(!fs.existsSync(lock.lockFile(d)));
  assert.equal(lock.acquire(d, 222, aliveAll).ok, true, 'free after release');
});

test('a corrupt or empty lock file is treated as stale', () => {
  const d = dir();
  fs.writeFileSync(lock.lockFile(d), 'garbage');
  assert.equal(lock.acquire(d, 111, aliveAll).ok, true);
});

test('pidAlive: EPERM means the process exists but is not ours', () => {
  assert.equal(lock.pidAlive(1, () => { throw Object.assign(new Error('EPERM'), { code: 'EPERM' }); }), true);
  assert.equal(lock.pidAlive(1, deadAll), false);
});
