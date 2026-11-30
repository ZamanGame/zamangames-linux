const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const m = require('../main/handlers/core-restore');

const fakeCore = () => { const b = Buffer.alloc(200 * 1024, 1); b.write('MZ', 0); b.writeUInt32LE(0x80, 0x3c); b.write('PE\0\0', 0x80, 'latin1'); b.writeUInt16LE(0x8664, 0x84); b.write('retro_run', 5000); b.write('retro_api_version', 6000); return b; };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cod-'));
const HEAVY = ['azahar_libretro.dll', 'xenia_edge_libretro.dll', 'flycast_libretro.dll', 'mupen64plus_next_libretro.dll'];
const SONY = ['pcsx_rearmed_libretro.dll', 'pcsx2_libretro.dll', 'ppsspp_libretro.dll', 'rpcs3_libretro.dll', 'mednafen_psx_hw_libretro.dll'];

test('heavy cores are download-only now: not shipped, but every one has a pinned+sha256 nightly source', () => {
  const shipped = require('../data/core-pins.json').cores;
  const nightly = require('../data/core-nightly-pins.json').cores;
  for (const name of HEAVY) {
    assert.ok(!shipped[name], name + ' no longer shipped in the zip');
    assert.ok(nightly[name] && nightly[name].url && nightly[name].sha256, name + ' has a pinned nightly download');
    assert.ok(/^https:\/\/buildbot\.libretro\.com\//.test(nightly[name].url), name + ' url stays on the official buildbot');
  }
  for (const name of SONY) { const nz = require('../data/core-nightly-pins.json').cores[name]; assert.equal(nz.sha256, shipped[name].sha256, name + ' nightly pin matches the shipped zip'); }
  // the light set still ships for instant first launch
  for (const name of ['snes9x_libretro.dll', 'fceumm_libretro.dll', 'genesis_plus_gx_libretro.dll', 'mgba_libretro.dll',
    'melonds_libretro.dll', 'stella_libretro.dll', ...SONY]) {
    assert.ok(shipped[name], name + ' still shipped');
  }
});

test('restore() downloads a download-only core (no shipped zip) and reports live progress', async () => {
  const dir = tmp();
  // Payload: a zip holding a dll named exactly like the requested core (what the buildbot serves).
  const mk = tmp();
  fs.writeFileSync(path.join(mk, 'azahar_libretro.dll'), fakeCore());
  require('child_process').execSync('zip -q payload.zip azahar_libretro.dll', { cwd: mk });
  const zipBytes = fs.readFileSync(path.join(mk, 'payload.zip'));
  const zipSha = require('crypto').createHash('sha256').update(zipBytes).digest('hex');
  const nightly = { 'azahar_libretro.dll': { url: 'https://buildbot.libretro.com/nightly/windows/x86_64/latest/azahar_libretro.dll.zip', sha256: zipSha } };
  const events = [];
  m.onProgress((name, st) => events.push({ name, ...st }));
  const r = await m.restore('azahar_libretro.dll', { coresDir: dir, nightly, fetch: async () => new Response(zipBytes) });
  m.onProgress(null);
  assert.equal(r.ok, true);
  assert.ok(fs.existsSync(path.join(dir, 'azahar_libretro.dll')));
  assert.ok(events.some(e => e.state === 'working'), 'working event fired');
  assert.ok(events.some(e => e.state === 'done' && e.pct === 100), 'done event fired');
  assert.ok(events.every(e => e.name === 'azahar_libretro.dll'), 'events are for the requested core');
});

test('a download-only core with no nightly pin still reports unsupported and installs nothing', async () => {
  const dir = tmp();
  const r = await m.restore('parallel_n64_libretro.dll', { coresDir: dir, nightly: {} });
  assert.equal(r.ok, false); assert.equal(r.error, 'unsupported');
  assert.deepEqual(fs.readdirSync(dir), []);
});

test('a download that is not a valid core fails closed and installs nothing (no pinned hash needed)', async () => {
  const dir = tmp();
  const nightly = { 'azahar_libretro.dll': { url: 'https://buildbot.libretro.com/nightly/windows/x86_64/latest/azahar_libretro.dll.zip', sha256: '0'.repeat(64) } };
  const r = await m.restore('azahar_libretro.dll', { coresDir: dir, nightly, fetch: async () => new Response(Buffer.from('not a zip')) });
  assert.equal(r.ok, false); assert.ok(r.error);
  assert.deepEqual(fs.readdirSync(dir), []);
});
