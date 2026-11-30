// Regression tests for the v1.3.6 real-device report: the app froze before any game could
// launch because state()/preflight/launch ran FULL emulator detection (synchronous reg.exe and
// powershell spawns per emulator) on the Electron main process, and PSP reported a missing
// emulator when PPSSPP sat in a versioned download folder.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const cp = require('child_process');

const ctx = require('../main/ctx');
const emu = require('../main/emulators');

const tmpdir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'dc-'));
function reset() { ctx.store.settings = { emulators: {}, systems: {}, doctor: {} }; ctx.store.meta = {}; ctx.store.detectCache = {}; }

test('statusPath reads settings and cache only: zero child processes, zero probing', () => {
  reset();
  const dir = tmpdir();
  const exe = path.join(dir, 'PPSSPPWindows64.exe'); fs.writeFileSync(exe, 'x');
  ctx.store.settings.emulators.ppsspp = { path: exe };
  const origSync = cp.execFileSync, origAsync = cp.execFile;
  cp.execFileSync = () => { throw new Error('sync spawn on the hot path'); };
  cp.execFile = () => { throw new Error('async spawn on the hot path'); };
  try {
    assert.equal(emu.statusPath('ppsspp'), exe);            // from settings
    ctx.store.settings.emulators = {};
    emu.cachePut('ppsspp', exe);
    assert.equal(emu.statusPath('ppsspp'), exe);            // from cache
    emu.cachePut('melonds', null);
    assert.equal(emu.statusPath('melonds'), null);          // fresh cached miss
    assert.equal(emu.statusPath('azahar'), null);           // unknown: reported missing, no probe
  } finally { cp.execFileSync = origSync; cp.execFile = origAsync; }
});

test('emulatorPath on the launch path never spawns a child process', () => {
  reset();
  const origSync = cp.execFileSync, origAsync = cp.execFile;
  cp.execFileSync = () => { throw new Error('sync spawn on the hot path'); };
  cp.execFile = () => { throw new Error('async spawn on the hot path'); };
  try {
    assert.equal(emu.emulatorPath('ppsspp'), null);  // miss: FS-only fast detect, cached below
    assert.equal(emu.emulatorPath('retroarch'), null);
  } finally { cp.execFileSync = origSync; cp.execFile = origAsync; }
  // second call within the negative TTL must not re-probe the filesystem either
  const dir = tmpdir();
  const exe = path.join(dir, 'PPSSPP-v1.20.3-Windows-x64', 'PPSSPPWindows64.exe');
  fs.mkdirSync(path.dirname(exe), { recursive: true }); fs.writeFileSync(exe, 'x');
  // (the exe appeared after the cached miss: the miss is served from cache, not re-probed)
  assert.equal(emu.emulatorPath('ppsspp'), null);
});

test('cached miss expires fast so a manual install is picked up', () => {
  reset();
  ctx.store.detectCache.ppsspp = { path: null, at: Date.now() - 61 * 1000 }; // older than NEG_TTL
  const home = tmpdir();
  const dl = path.join(home, 'Downloads'); fs.mkdirSync(dl, { recursive: true });
  const exe = path.join(dl, 'PPSSPP-v1.20.3-Windows-x64', 'PPSSPPWindows64.exe');
  fs.mkdirSync(path.dirname(exe), { recursive: true }); fs.writeFileSync(exe, 'x');
  const p = emu.emulatorPath('ppsspp', { env: { USERPROFILE: home }, noCache: false });
  assert.equal(p, exe); // expired miss -> fast re-probe finds the versioned folder
});

test('detection finds an emulator inside a versioned download folder (the PSP report)', () => {
  reset();
  const home = tmpdir();
  const dl = path.join(home, 'Downloads'); fs.mkdirSync(dl, { recursive: true });
  const exe = path.join(dl, 'PPSSPP-v1.20.3-Windows-x64', 'PPSSPPWindows64.exe');
  fs.mkdirSync(path.dirname(exe), { recursive: true }); fs.writeFileSync(exe, 'x');
  const r = emu.detectInfo('ppsspp', { env: { USERPROFILE: home, ProgramFiles: null, 'ProgramFiles(x86)': null, LOCALAPPDATA: null, APPDATA: null, ProgramData: null }, platform: 'win32', reg: () => null, resolveLnk: () => null, appDir: tmpdir(), searchDirs: [] });
  assert.ok(r, 'versioned folder must be found');
  assert.equal(r.path, exe);
});

test('a found path that later disappears is re-probed, not served stale', () => {
  reset();
  const dir = tmpdir(); const exe = path.join(dir, 'PPSSPPWindows64.exe'); fs.writeFileSync(exe, 'x');
  emu.cachePut('ppsspp', exe);
  assert.equal(emu.statusPath('ppsspp'), exe);
  fs.unlinkSync(exe);
  assert.equal(emu.statusPath('ppsspp'), null); // exists() check invalidates the entry
});

test('refreshDetection fills the cache without throwing when nothing is installed', async () => {
  reset();
  const changed = await emu.refreshDetection({ platform: 'linux' });
  const c = ctx.store.detectCache;
  assert.ok(Object.keys(c).length >= 10, 'every emulator gets a cache entry');
  for (const id of Object.keys(c)) assert.equal(c[id].path, null);
  assert.equal(typeof changed, 'boolean');
});

test('injected sync probes keep working through emulatorPath (doctor/tests contract)', () => {
  reset();
  const dir = tmpdir(); const exe = path.join(dir, 'PPSSPPWindows64.exe'); fs.writeFileSync(exe, 'x');
  const p = emu.emulatorPath('ppsspp', { env: {}, platform: 'win32', reg: (k) => (k.includes('PPSSPPWindows64.exe') ? exe : null), searchDirs: [] });
  assert.equal(p, exe);
});
