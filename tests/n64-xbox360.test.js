// v1.3.5 systems: Nintendo 64 (Mupen64Plus-Next via RetroArch) and Xbox 360 (Xenia).
// Both are verified no-systems-file systems: no BIOS, no firmware, no keys.
const test = require('node:test'); const assert = require('node:assert');
const { SYSTEMS, EMULATORS } = require('../src/systems');
const inst = require('../main/handlers/emu-install');

test('n64 and xbox360 exist, optional, and need no system files', () => {
  const n64 = SYSTEMS.find((s) => s.id === 'n64');
  const x360 = SYSTEMS.find((s) => s.id === 'xbox360');
  for (const s of [n64, x360]) {
    assert.ok(s, 'missing system');
    assert.equal(s.optional, true);
    assert.equal(s.biosClass, 'none');
    assert.equal(s.bios, undefined); // no BIOS entry at all
  }
  // N64 runs through the existing RetroArch install with the Mupen64Plus-Next core
  assert.equal(n64.emulator, 'retroarch');
  assert.equal(n64.core, 'mupen64plus_next_libretro.dll');
  assert.deepEqual(n64.args, ['-L', '{core}', '{rom}', '{fullscreen}']);
  // uncompressed rom extensions only: the core's zip loading is unreliable
  assert.deepEqual(n64.exts, ['n64', 'z64', 'v64']);
  // RetroArch-first: the xenia_edge core (nightly buildbot, sha256-pinned). Standalone Xenia stays
  // registered as the documented fallback path. The core mounts through RetroArch, so the old
  // standalone dotted-filename quirk does not apply to the default path.
  assert.equal(x360.emulator, 'retroarch');
  assert.equal(x360.core, 'xenia_edge_libretro.dll');
  assert.deepEqual(x360.args, ['-L', '{core}', '{rom}', '{fullscreen}']);
  assert.deepEqual(x360.fullscreenArg, ['-f']);
  assert.deepEqual(x360.exts, ['iso', 'xex', 'zar']);
  assert.ok(EMULATORS.find((e) => e.id === 'xenia'));
});

test('xenia install route: official repo asset pattern matches the real release file', () => {
  const c = inst.CATALOG.xenia;
  assert.ok(c, 'xenia missing from the install catalog');
  assert.equal(c.repo, 'xenia-project/release-builds-windows');
  assert.ok(c.asset.test('xenia_master.zip'));
  assert.ok(!c.asset.test('xenia-vfs-dump_master.zip'));
  assert.ok(c.exe.test('xenia.exe'));
  assert.equal(inst.hostOk('https://github.com/xenia-project/release-builds-windows/releases/download/v1.0.2844-master/xenia_master.zip'), true);
});

test('system ids stay unique and the four-category classification still covers every system', () => {
  const ids = SYSTEMS.map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const s of SYSTEMS) assert.ok(['none', 'builtin', 'external', 'firmware'].includes(s.biosClass), s.id);
});
