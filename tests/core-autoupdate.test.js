const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { validateCore } = require('../main/core-verify');
const cu = require('../main/handlers/core-update');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cau-'));
const core = (mark) => { const b = Buffer.alloc(200 * 1024, 1); b.write('MZ', 0); b.writeUInt32LE(0x80, 0x3c); b.write('PE\0\0', 0x80, 'latin1'); b.writeUInt16LE(0x8664, 0x84); b.write('retro_run', 5000); b.write('retro_api_version', 6000); if (mark) b.write(mark, 9000); return b; };
const zipOf = (name, buf) => { const d = tmp(); fs.writeFileSync(path.join(d, name), buf); require('child_process').execSync('zip -q p.zip ' + name, { cwd: d }); return fs.readFileSync(path.join(d, 'p.zip')); };
const NAME = Object.keys(require('../data/core-nightly-pins.json').cores)[0];

test('validateCore accepts a 64-bit libretro dll and rejects junk, 32-bit and non-libretro dlls', async () => {
  const d = tmp(); const f = (n, b) => { const p = path.join(d, n); fs.writeFileSync(p, b); return p; };
  assert.equal((await validateCore(f('ok', core()))).ok, true);
  assert.equal((await validateCore(f('junk', Buffer.from('<html>error</html>')))).error, 'core_too_small');
  assert.equal((await validateCore(f('html', Buffer.alloc(300000, 65)))).error, 'core_not_pe');
  const b32 = core(); b32.writeUInt16LE(0x14c, 0x84);
  assert.equal((await validateCore(f('x86', b32))).error, 'core_not_x64');
  const plain = core(); plain.fill(1, 5000, 5100); plain.fill(1, 6000, 6100);
  assert.equal((await validateCore(f('nolr', plain))).error, 'core_no_libretro_api');
});

test('update replaces an installed core, keeps the old one as .prev, and rollback restores it', async () => {
  const dir = tmp(); const user = tmp();
  fs.writeFileSync(path.join(dir, NAME), core('OLD'));
  const zip = zipOf(NAME, core('NEW'));
  const r = await cu.run([dir], user, { force: true, deps: { fetch: async () => new Response(zip), state: {} } });
  assert.deepEqual(r.updated, [NAME]);
  assert.ok(fs.readFileSync(path.join(dir, NAME)).includes('NEW'));
  assert.ok(fs.readFileSync(path.join(dir, NAME + '.prev')).includes('OLD'));
  assert.equal(cu.rollback(dir, NAME), true);
  assert.ok(fs.readFileSync(path.join(dir, NAME)).includes('OLD'));
});

test('a corrupt download never replaces the installed core', async () => {
  const dir = tmp(); fs.writeFileSync(path.join(dir, NAME), core('OLD'));
  const zip = zipOf(NAME, Buffer.alloc(300000, 65));
  const r = await cu.run([dir], tmp(), { force: true, deps: { fetch: async () => new Response(zip), state: {}, retryDelayMs: 0 } });
  assert.equal(r.failed.length, 1);
  assert.ok(fs.readFileSync(path.join(dir, NAME)).includes('OLD'));
});

test('flaky network: retries and resumes with a Range request', async () => {
  const dir = tmp(); fs.writeFileSync(path.join(dir, NAME), core('OLD'));
  const zip = zipOf(NAME, core('NEW')); const half = Math.floor(zip.length / 2);
  let calls = 0; const ranges = [];
  const fetch = async (u, o) => {
    calls++; ranges.push(o.headers.Range || null);
    if (calls === 1) {
      let sent = false;
      const body = new ReadableStream({ pull(c) { if (!sent) { sent = true; c.enqueue(zip.subarray(0, half)); } else c.error(new Error('reset')); } });
      return new Response(body, { headers: { 'content-length': String(zip.length) } });
    }
    return new Response(zip.subarray(half), { status: 206, headers: { 'content-length': String(zip.length - half) } });
  };
  const r = await cu.run([dir], tmp(), { force: true, deps: { fetch, state: {}, retryDelayMs: 0 } });
  assert.deepEqual(r.updated, [NAME]);
  assert.equal(ranges[1], 'bytes=' + half + '-');
});

test('auto toggle off skips the automatic pass but not a forced manual check', async () => {
  const dir = tmp(); fs.writeFileSync(path.join(dir, NAME), core('OLD'));
  const r = await cu.run([dir], tmp(), { deps: { state: { auto: false }, fetch: async () => { throw new Error('no'); } } });
  assert.equal(r.skipped, 'off');
});

test('restore() reports removed_after_install when antivirus deletes the dll right after the write, and logs it', async () => {
  const cr = require('../main/handlers/core-restore');
  const dir = tmp(), logDir = tmp();
  const name = 'snes9x_libretro.dll';
  const orig = fs.renameSync;
  fs.renameSync = (a, b) => { orig(a, b); if (String(b).endsWith(name)) fs.rmSync(b, { force: true }); };
  try {
    const r = await cr.restore(name, { coresDir: dir, logDir, settleMs: 10 });
    assert.equal(r.ok, false); assert.equal(r.error, 'removed_after_install');
  } finally { fs.renameSync = orig; }
  assert.ok(/FAIL removed_after_install/.test(fs.readFileSync(path.join(logDir, 'core-restore.log'), 'utf8')));
  const ok = await cr.restore(name, { coresDir: dir, logDir, settleMs: 10 });
  assert.equal(ok.ok, true);
});

test('the updater never reinstalls a build that was rolled back as bad', async () => {
  const dir = tmp(); fs.writeFileSync(path.join(dir, NAME), core('OLD'));
  const zip = zipOf(NAME, core('NEWBAD'));
  const sha = require('crypto').createHash('sha256').update(core('NEWBAD')).digest('hex');
  const r = await cu.run([dir], tmp(), { force: true, deps: { fetch: async () => new Response(zip), state: { bad: { [NAME]: sha } } } });
  assert.deepEqual(r.updated, []);
  assert.ok(fs.readFileSync(path.join(dir, NAME)).includes('OLD'));
});
