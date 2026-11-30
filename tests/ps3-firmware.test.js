'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { EventEmitter } = require('events');
const fw = require('../main/ps3-firmware');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'fw-'));
function fakePup(dir, { magic = 'SCEUF', size = fw.MIN_PUP_BYTES, name = 'PS3UPDAT.PUP' } = {}) {
  const f = path.join(dir, name); const fd = fs.openSync(f, 'w');
  fs.writeSync(fd, Buffer.from(magic)); fs.ftruncateSync(fd, size); fs.closeSync(fd); return f;
}
function flash(dir, ver) {
  fs.mkdirSync(path.join(dir, 'dev_flash', 'sys'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'dev_flash', 'vsh', 'etc'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'dev_flash', 'vsh', 'etc', 'version.txt'), `release:${ver}:\nbuild:x\n`);
}

test('checkPupFile accepts valid and rejects bad inputs', () => {
  const d = tmp();
  assert.equal(fw.checkPupFile(fakePup(d)).ok, true);
  assert.equal(fw.checkPupFile(null).code, 'no-file');
  assert.equal(fw.checkPupFile(path.join(d, 'x.PUP')).code, 'missing');
  assert.equal(fw.checkPupFile(fakePup(d, { name: 'a.bin' })).code, 'not-pup');
  assert.equal(fw.checkPupFile(fakePup(d, { size: 1000, name: 's.pup' })).code, 'too-small');
  assert.equal(fw.checkPupFile(fakePup(d, { magic: 'NOPE!', name: 'b.pup' })).code, 'bad-header');
});

test('getStatus reports missing then ok', () => {
  const d = tmp();
  assert.deepEqual(fw.getStatus(d), { state: 'missing', action: 'import-own-firmware' });
  flash(d, '4.91');
  assert.deepEqual(fw.getStatus(d), { state: 'ok', version: '4.91' });
});

test('importFirmware runs rpcs3 --installfw then verifies', async () => {
  const d = tmp(), pup = fakePup(d); let args;
  const spawnFn = (exe, a) => { args = a; const p = new EventEmitter(); p.kill = () => {}; setImmediate(() => { flash(d, '4.91'); p.emit('exit', 0); }); return p; };
  const r = await fw.importFirmware({ rpcs3Exe: 'rpcs3', rpcs3Dir: d, pupFile: pup, spawnFn });
  assert.deepEqual(args, ['--installfw', pup]);
  assert.deepEqual(r, { ok: true, code: 'ok', version: '4.91' });
});

test('importFirmware fails on exit code, spawn error, and missing verification', async () => {
  const d = tmp(), pup = fakePup(d);
  const mk = (fn) => () => { const p = new EventEmitter(); p.kill = () => {}; setImmediate(() => fn(p)); return p; };
  assert.equal((await fw.importFirmware({ rpcs3Exe: 'r', rpcs3Dir: d, pupFile: pup, spawnFn: mk((p) => p.emit('exit', 1)) })).code, 'rpcs3-exit-1');
  assert.equal((await fw.importFirmware({ rpcs3Exe: 'r', rpcs3Dir: d, pupFile: pup, spawnFn: mk((p) => p.emit('error', new Error('x'))) })).code, 'spawn-failed');
  assert.equal((await fw.importFirmware({ rpcs3Exe: 'r', rpcs3Dir: d, pupFile: pup, spawnFn: mk((p) => p.emit('exit', 0)) })).code, 'verify-failed');
});

test('module never contains network code or URLs', () => {
  const src = fs.readFileSync(path.join(__dirname, '../main/ps3-firmware.js'), 'utf8');
  assert.ok(!/https?:\/\/|require\('https?'\)|fetch\(/.test(src));
});

test('core flow: stageForCore validates and copies the PUP, coreReady tracks installed vs staged', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'p3c-'));
  const raSys = path.join(d, 'system');
  assert.deepEqual(fw.coreReady(raSys), { ready: false });
  const bad = path.join(d, 'bad.pup'); fs.writeFileSync(bad, Buffer.alloc(1024));
  assert.equal(fw.stageForCore(raSys, bad).ok, false);
  assert.equal(fw.coreReady(raSys).ready, false);
  const pup = path.join(d, 'PS3UPDAT.PUP');
  const buf = Buffer.alloc(fw.MIN_PUP_BYTES); fw.PUP_MAGIC.copy(buf, 0); fs.writeFileSync(pup, buf);
  const st = fw.stageForCore(raSys, pup);
  assert.equal(st.ok, true);
  assert.equal(st.file, path.join(raSys, 'rpcs3', 'PS3UPDAT.PUP'));
  assert.deepEqual(fw.coreReady(raSys), { ready: true, staged: true });
  assert.equal(fw.stageForCore(raSys, pup).ok, true);
  const flash = path.join(raSys, 'rpcs3', 'dev_flash', 'vsh', 'etc');
  fs.mkdirSync(path.join(raSys, 'rpcs3', 'dev_flash', 'sys'), { recursive: true });
  fs.mkdirSync(flash, { recursive: true });
  fs.writeFileSync(path.join(flash, 'version.txt'), 'release:4.91:');
  const r = fw.coreReady(raSys);
  assert.equal(r.ready, true); assert.equal(r.installed, true); assert.equal(r.version, '4.91');
});
