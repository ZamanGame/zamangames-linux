const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { classifyCoreError } = require('../main/core-fail');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'zgfm-'));

test('classifyCoreError separates the failure modes', () => {
  const c = classifyCoreError;
  assert.equal(c('removed_after_install'), 'av');
  assert.equal(c('EACCES'), 'perm'); assert.equal(c('EPERM'), 'perm');
  assert.equal(c('ENOSPC'), 'disk');
  assert.equal(c('sha_mismatch'), 'hash');
  assert.equal(c('getaddrinfo ENOTFOUND buildbot.libretro.com'), 'offline');
  assert.equal(c('fetch failed'), 'offline');
  assert.equal(c('http_503'), 'http');
  assert.equal(c('cancelled'), 'cancelled');
  assert.equal(c('???'), 'other');
});

test('restore() returns kind for offline and bad file (simulated)', async () => {
  const cr = require('../main/handlers/core-restore');
  const name = 'azahar_libretro.dll';
  const opt = (fetch) => ({ coresDir: tmp(), logDir: tmp(), settleMs: 5, fetch, sleep: async () => {}, retries: 0 });
  const off = await cr.restore(name, opt(async () => { const e = new Error('fetch failed'); throw e; }));
  assert.equal(off.ok, false); assert.equal(off.kind, 'offline');
  const bad = await cr.restore(name, opt(async () => new Response(Buffer.from('not the real zip'))));
  assert.equal(bad.ok, false); assert.ok(['hash', 'other'].includes(bad.kind), bad.error);
  assert.notEqual(bad.error, undefined);
});

test('classifier: broken pipes are offline, EINVAL is not a hash mismatch', () => {
  assert.equal(classifyCoreError('ENOTCONN'), 'offline');
  assert.equal(classifyCoreError('EPIPE'), 'offline');
  assert.equal(classifyCoreError('ECONNABORTED'), 'offline');
  assert.notEqual(classifyCoreError('EINVAL'), 'hash');
});
