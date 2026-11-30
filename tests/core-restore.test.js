const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const m = require('../main/handlers/core-restore');
const { corePath, userCoresDir } = require('../main/emulators');
const { preflight } = require('../main/preflight');
const { SYSTEMS } = require('../src/systems');

const FIX = path.join(__dirname, 'fixtures', 'fceumm_libretro.dll.zip');
const FIXBYTES = fs.readFileSync(FIX);
const CORE = 'fceumm_libretro.dll';
const DL = { [CORE]: { url: 'https://buildbot.libretro.com/nightly/windows/x86_64/latest/' + CORE + '.zip' } };
const okFetch = async () => new Response(FIXBYTES);
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cr-'));

test('Windows restore downloads the latest core from the buildbot (nothing is shipped in the app)', async () => {
  assert.ok(!fs.existsSync(path.join(__dirname, '..', 'data', 'cores')), 'no core zips inside the app');
  const dir = tmp();
  const r = await m.restore(CORE, { coresDir: dir, nightly: DL, fetch: okFetch });
  assert.equal(r.ok, true);
  const dest = path.join(dir, CORE);
  assert.equal(fs.readFileSync(dest).subarray(0, 2).toString(), 'MZ');
  assert.equal(fs.statSync(dest).size, 3812352);
});

test('refuses unknown or malformed core names and installs nothing', async () => {
  const dir = tmp();
  assert.equal((await m.restore('no_such_core_libretro.dll', { coresDir: dir, nightly: {} })).error, 'unsupported');
  assert.equal((await m.restore('../../x', { coresDir: dir })).error, 'bad_args');
  assert.equal((await m.restore('', { coresDir: dir })).error, 'bad_args');
  assert.deepEqual(fs.readdirSync(dir), []);
});

test('restoreSync refuses a tampered zip (sha_mismatch) - the strict, no-download path', () => {
  const dir = tmp(); const pinsDir = tmp();
  const pin = require('../data/core-pins.json').cores['pcsx_rearmed_libretro.dll'];
  fs.writeFileSync(path.join(pinsDir, pin.zip), Buffer.concat([FIXBYTES, Buffer.from('tampered')]));
  const r = m.restoreSync('pcsx_rearmed_libretro.dll', { coresDir: dir, pinsDir });
  assert.equal(r.ok, false); assert.equal(r.error, 'sha_mismatch');
  assert.ok(!fs.existsSync(path.join(dir, 'pcsx_rearmed_libretro.dll')));
});

test('a failed download reports the failure and installs nothing', async () => {
  const dir = tmp();
  const r = await m.restore(CORE, { coresDir: dir, nightly: DL, retryDelayMs: 1, fetch: async () => { throw new Error('offline'); } });
  assert.equal(r.ok, false); assert.equal(r.error, 'offline');
  assert.ok(!fs.existsSync(path.join(dir, CORE)));
  assert.equal(m.status[CORE].state, 'error');
});

test('a server error is classified as http (server down), not offline', async () => {
  const dir = tmp();
  const r = await m.restore(CORE, { coresDir: dir, nightly: DL, retryDelayMs: 1, fetch: async () => new Response('x', { status: 503 }) });
  assert.equal(r.ok, false); assert.equal(r.kind, 'http');
});

test('re-restoring over an existing dll replaces it (Windows rename rule)', async () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, CORE), 'old');
  const r = await m.restore(CORE, { coresDir: dir, nightly: DL, fetch: okFetch });
  assert.equal(r.ok, true);
  assert.equal(fs.statSync(path.join(dir, CORE)).size, 3812352);
});

test('corePath prefers the userData Cores override, falls back to the emulator cores dir', () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'pcsx_rearmed_libretro.dll'), 'x');
  const sys = { core: 'pcsx_rearmed_libretro.dll' };
  assert.equal(corePath(sys, '/fake/RetroArch/retroarch.exe', { userCoresDir: dir }), path.join(dir, 'pcsx_rearmed_libretro.dll'));
  const empty = tmp();
  assert.equal(corePath(sys, '/fake/RetroArch/retroarch.exe', { userCoresDir: empty }), path.join('/fake/RetroArch', 'cores', 'pcsx_rearmed_libretro.dll'));
  assert.equal(corePath({ core: null }, '/fake/retroarch.exe', { userCoresDir: dir }), '');
});

// g.exe overrides detection when it exists (same rule the launcher uses), which forces the core check.
test('preflight marks a missing pinned core as core_restore (silent-fixable)', () => {
  const genesis = SYSTEMS.find(s => s.id === 'genesis');
  const problems = preflight(genesis, { path: __filename, exe: __filename }, {
    settings: {}, env: {}, platform: 'linux', searchDirs: [], readable: () => true, userCoresDir: tmp(),
  });
  const coreProb = problems.find(p => p.code === 'core_missing');
  assert.ok(coreProb, 'core check reached');
  assert.equal(coreProb.name, 'genesis_plus_gx_libretro.dll');
  assert.equal(coreProb.fixAction, 'core_restore');
});

test('preflight marks a missing installable emulator as emulator_install', () => {
  const ps2 = SYSTEMS.find(s => s.id === 'ps2');
  const problems = preflight(ps2, { path: __filename }, {
    settings: {}, env: {}, platform: 'linux', searchDirs: [], readable: () => true, userCoresDir: tmp(),
  });
  const em = problems.find(p => p.code === 'emulator_missing');
  assert.ok(em, 'emulator check reached');
  assert.equal(em.fixAction, 'emulator_install');
  assert.equal(em.emuId, 'retroarch'); // RetroArch-first: ps2 runs the LRPS2 core under RetroArch
});

test('preflight leaves an unpinned core without fixAction', () => {
  const fakeSys = { id: 'genesis', core: 'unknown_core_libretro.dll', emulator: 'retroarch', exts: ['bin'] };
  const problems = preflight(fakeSys, { path: __filename, exe: __filename }, {
    settings: {}, env: {}, platform: 'linux', searchDirs: [], readable: () => true, userCoresDir: tmp(),
  });
  const coreProb = problems.find(p => p.code === 'core_missing');
  assert.ok(coreProb, 'core check reached');
  assert.equal(coreProb.fixAction, undefined);
});
