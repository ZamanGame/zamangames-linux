// PS1 HLE mode: RetroArch/PCSX-ReARMed with the built-in HLE BIOS, optional and user-enabled.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const ctx = require('../main/ctx');
const emu = require('../main/emulators');
const { SYSTEMS } = require('../src/systems');
const ps1 = SYSTEMS.find(s => s.id === 'ps1');

const setWith = (hle) => ({ systems: { ps1: { hleMode: hle, romsDir: '/tmp/x' } }, emulators: {} });

test('hle: on by default; only an explicit false forces BIOS-file mode', () => {
  assert.equal(emu.hleModeOn('ps1', { systems: { ps1: {} } }), true); // no flag: default on
  assert.equal(emu.hleModeOn('ps1', setWith(true)), true);
  assert.equal(emu.hleModeOn('ps1', setWith(false)), false);
  assert.equal(emu.hleModeOn('ps2', setWith(true)), false);
});

test('hle: effectiveSys switches ps1 to RetroArch/PCSX-ReARMed unless a real BIOS exists', () => {
  const eff = emu.effectiveSys(ps1, setWith(true));
  assert.equal(eff.emulator, 'retroarch');
  assert.equal(eff.core, 'pcsx_rearmed_libretro.dll');
  assert.equal(eff.bios, null); // no BIOS check in HLE mode
  assert.deepEqual(emu.effectiveSys(ps1, setWith(false)), ps1); // untouched in forced BIOS mode
  // A real BIOS file takes back over: DuckStation + BIOS is the accuracy mode.
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'hle-b-'));
  fs.writeFileSync(path.join(d, 'scph1001.bin'), 'x');
  assert.deepEqual(emu.effectiveSys(ps1, { systems: { ps1: { hleMode: true, biosDir: d } } }), ps1);
});

test('hle: checkSystem drops the BIOS requirement and asks for RetroArch + core instead', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'hle-'));
  const ra = path.join(d, 'RetroArch', 'retroarch.exe'); fs.mkdirSync(path.dirname(ra), { recursive: true });
  fs.writeFileSync(ra, 'x');
  fs.mkdirSync(path.join(d, 'RetroArch', 'cores')); fs.writeFileSync(path.join(d, 'RetroArch', 'cores', 'pcsx_rearmed_libretro.dll'), 'x');
  const roms = path.join(d, 'roms'); fs.mkdirSync(roms);
  const set = { systems: { ps1: { hleMode: true, romsDir: roms } }, emulators: { retroarch: { path: ra } } };
  const r = emu.checkSystem(ps1, set);
  assert.equal(r.ok, true, JSON.stringify(r.failed));
  assert.ok(!r.checks.some(c => c.id === 'bios')); // BIOS check gone in HLE mode
  assert.ok(r.checks.some(c => c.id === 'core' && c.ok));
  // the default (no hleMode flag) behaves the same: HLE is the stock mode
  const rDef = emu.checkSystem(ps1, { systems: { ps1: { romsDir: roms } }, emulators: { retroarch: { path: ra } } });
  assert.equal(rDef.ok, true, JSON.stringify(rDef.failed));
  // forcing BIOS-file mode makes the same setup fail on the missing BIOS
  const r2 = emu.checkSystem(ps1, { systems: { ps1: { romsDir: roms, hleMode: false } }, emulators: { retroarch: { path: ra } } });
  assert.ok(r2.failed.includes('bios') || r2.failed.includes('emulator'));
});

test('hle: buildArgs uses the rearmed template, ignoring DuckStation-style overrides', () => {
  ctx.store.settings = { systems: { ps1: { hleMode: true, args: ['-batch', '--', '{rom}'] } }, fullscreen: true };
  const args = emu.buildArgs(ps1, { path: 'C:\\games\\ctr.chd', args: ['-batch', '{rom}'] }, path.join('/emu', 'RetroArch', 'retroarch.exe'));
  assert.deepEqual(args.slice(0, 2), ['-L', path.join('/emu', 'RetroArch', 'cores', 'pcsx_rearmed_libretro.dll')]);
  assert.ok(args.includes('C:\\games\\ctr.chd'));
  assert.ok(args.includes('-f'));
  assert.ok(!args.includes('-batch')); // duckstation flag must not leak into the retroarch launch
  ctx.store.settings = {};
});

test('hle: ensureHleCoreOption writes and updates the core option next to retroarch.cfg', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'hleo-'));
  const exe = path.join(d, 'retroarch.exe'); fs.writeFileSync(exe, 'x'); fs.writeFileSync(path.join(d, 'retroarch.cfg'), '');
  const f = path.join(d, 'retroarch-core-options.cfg');
  assert.equal(emu.ensureHleCoreOption(exe), true);
  assert.match(fs.readFileSync(f, 'utf8'), /^pcsx_rearmed_bios = "HLE"$/m);
  fs.writeFileSync(f, 'pcsx_rearmed_bios = "Auto"\nother_opt = "1"\n');
  assert.equal(emu.ensureHleCoreOption(exe), true);
  const txt = fs.readFileSync(f, 'utf8');
  assert.match(txt, /^pcsx_rearmed_bios = "HLE"$/m);
  assert.match(txt, /^other_opt = "1"$/m); // other options untouched
});

test('hle: per-game override wins over the system toggle', () => {
  ctx.store.meta = ctx.store.meta || {};
  ctx.store.meta['g1'] = { hleMode: false };
  ctx.store.meta['g2'] = { hleMode: true };
  assert.equal(emu.hleModeOn('ps1', setWith(true), 'g1'), false);  // game forced into BIOS-file mode
  assert.equal(emu.hleModeOn('ps1', setWith(false), 'g2'), true);  // game forced into HLE
  assert.equal(emu.hleModeOn('ps1', setWith(true), 'g3'), true);   // no override: system toggle
  const eff = emu.effectiveSys(ps1, setWith(false), 'g2');
  assert.equal(eff.emulator, 'retroarch');
  assert.equal(eff.core, 'pcsx_rearmed_libretro.dll');
  assert.deepEqual(emu.effectiveSys(ps1, setWith(true), 'g1'), ps1); // forced BIOS mode: DuckStation
  delete ctx.store.meta['g1']; delete ctx.store.meta['g2'];
});
