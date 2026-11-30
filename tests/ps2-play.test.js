// PS2 Play! mode: PS2 without a BIOS via Play!'s built-in HLE BIOS, optional and user-enabled.
// Verified against official sources: README (jpd002/Play-) says an external BIOS is "not necessary or
// possible"; CLI --disc/--fullscreen from the same README; DVD CHD in Source/DiskUtils.cpp (DATA_TYPE_DVD).
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const ctx = require('../main/ctx');
const emu = require('../main/emulators');
const { SYSTEMS } = require('../src/systems');
const ps2 = SYSTEMS.find(s => s.id === 'ps2');

const setWith = (playMode, biosDir) => ({ systems: { ps2: { playMode, romsDir: '/tmp/x', ...(biosDir ? { biosDir } : {}) } }, emulators: {} });

test('play: effectiveSys switches ps2 to Play! only when enabled AND no BIOS is imported', () => {
  assert.equal(emu.playModeOn('ps2', setWith(true)), true);
  assert.equal(emu.playModeOn('ps2', setWith(false)), false);
  assert.equal(emu.playModeOn('ps1', setWith(true)), false);
  const eff = emu.effectiveSys(ps2, setWith(true));
  assert.equal(eff.emulator, 'play');
  assert.equal(eff.bios, null); // no BIOS check in Play! mode
  assert.deepEqual(emu.effectiveSys(ps2, setWith(false)), ps2); // untouched otherwise
  // The default (RetroArch + LRPS2 core) takes back over by itself once a real BIOS file exists
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-'));
  fs.writeFileSync(path.join(d, 'scph39001.bin'), 'x');
  const back = emu.effectiveSys(ps2, setWith(true, d));
  assert.equal(back.emulator, 'retroarch');
  assert.equal(back.core, 'pcsx2_libretro.dll');
  assert.ok(back.bios && back.bios.required);
});

test('play: checkSystem drops the BIOS requirement in Play! mode', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'pc-'));
  const exe = path.join(d, 'Play!', 'Play-x86-64.exe'); fs.mkdirSync(path.dirname(exe), { recursive: true });
  fs.writeFileSync(exe, 'x');
  const roms = path.join(d, 'roms'); fs.mkdirSync(roms);
  const set = { systems: { ps2: { playMode: true, romsDir: roms } }, emulators: { play: { path: exe } } };
  const r = emu.checkSystem(ps2, set);
  assert.ok(!r.checks.some(c => c.id === 'bios'), 'BIOS check gone in Play! mode');
  // without Play! mode the same setup fails on the missing BIOS
  const r2 = emu.checkSystem(ps2, { systems: { ps2: { romsDir: roms } }, emulators: { pcsx2: { path: exe } } });
  assert.ok(r2.failed.includes('bios'));
});

test('play: buildArgs uses the Play! template (--disc rom, --fullscreen), ignoring PCSX2-style overrides', () => {
  ctx.store.settings = { systems: { ps2: { playMode: true, args: ['-batch', '--', '{rom}'] } }, fullscreen: true };
  const args = emu.buildArgs(ps2, { path: 'C:\\games\\gow.iso', args: ['-batch', '{rom}'] }, 'C:\\emu\\Play!\\Play-x86-64.exe');
  assert.deepEqual(args, ['--disc', 'C:\\games\\gow.iso', '--fullscreen']);
  assert.ok(!args.includes('-batch')); // pcsx2 flag must not leak into the Play! launch
  ctx.store.settings = { systems: { ps2: { playMode: true } }, fullscreen: false };
  assert.deepEqual(emu.buildArgs(ps2, { path: 'g.chd' }, 'x'), ['--disc', 'g.chd']);
  ctx.store.settings = {};
});

test('play: install catalog carries the pinned official build on the allowed host', () => {
  const m = require('../main/handlers/emu-install');
  assert.ok(m.CATALOG.play && m.CATALOG.play.pinned);
  const pins = require('../data/emulator-pins.json');
  assert.equal(pins.play.version, '0.72');
  for (const p of pins.play.parts) { assert.ok(m.hostOk(p.url), p.url); assert.match(p.sha256, /^[0-9a-f]{64}$/); assert.ok(p.bytes > 0); }
  // bare-exe parts are copied, not unpacked
  m.CATALOG; // (extract path covered by emu-install tests via deps; here we assert the type is declared)
  assert.equal(pins.play.parts[0].type, 'exe');
});
