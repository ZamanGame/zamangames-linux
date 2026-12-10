// Slice 2: the new systems (GameCube, Wii, Saturn) and the Dolphin Sys data that is downloaded on first
// use instead of being bundled.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { SYSTEMS } = require('../src/systems');
const dolphin = require('../main/lib/dolphin-sys');
const pin = require('../data/dolphin-sys-pin.json');
const cores = require('../data/core-pins-linux.json');

const sys = (id) => SYSTEMS.find((s) => s.id === id);

test('GameCube, Wii and Saturn are in the system list with the right cores and extensions', () => {
  assert.equal(sys('gamecube').core, 'dolphin_libretro.dll');
  assert.equal(sys('wii').core, 'dolphin_libretro.dll');
  assert.equal(sys('saturn').core, 'yabause_libretro.dll');
  assert.deepEqual(sys('gamecube').exts.slice(0, 3), ['gcm', 'iso', 'gcz']);
  assert.ok(sys('wii').exts.includes('wbfs'));
  assert.ok(sys('saturn').exts.includes('chd'));
  // No BIOS for any of them: Dolphin has none, and Yabause runs its HLE BIOS.
  for (const id of ['gamecube', 'wii', 'saturn']) {
    assert.equal(sys(id).biosClass, 'none', id);
    assert.equal(sys(id).emulator, 'retroarch', id);
    assert.equal(sys(id).optional, true, id);
  }
});

test('both new cores are pinned for the Linux build, with a sha256 each', () => {
  for (const name of ['dolphin_libretro.so', 'yabause_libretro.so']) {
    const c = cores.cores[name];
    assert.ok(c, name + ' is pinned');
    assert.match(c.sha256, /^[0-9a-f]{64}$/);
    assert.ok(c.bytes > 0);
  }
});

test('the Dolphin data pin is a complete, checksummed download', () => {
  assert.match(pin.url, /^https:\/\/github\.com\/ZamanGame\/zamangames-releases\/releases\/download\//);
  assert.match(pin.sha256, /^[0-9a-f]{64}$/);
  assert.ok(pin.bytes > 0);
});

test('ready() asks for the two folders the core needs, nothing else', () => {
  const raDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ra-'));
  const exe = path.join(raDir, 'retroarch');
  fs.writeFileSync(exe, '');
  const dest = dolphin.targetDir(exe);
  assert.equal(dolphin.ready(exe), false, 'nothing there yet');
  fs.mkdirSync(path.join(dest, 'GC'), { recursive: true });
  assert.equal(dolphin.ready(exe), false, 'GC alone is not enough');
  fs.mkdirSync(path.join(dest, 'GameSettings'), { recursive: true });
  assert.equal(dolphin.ready(exe), true);
});

test('ensure() is a no-op when the data is already in place', async () => {
  const raDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ra-'));
  const exe = path.join(raDir, 'retroarch');
  fs.writeFileSync(exe, '');
  const dest = dolphin.targetDir(exe);
  fs.mkdirSync(path.join(dest, 'GC'), { recursive: true });
  fs.mkdirSync(path.join(dest, 'GameSettings'), { recursive: true });
  const r = await dolphin.ensure(exe);
  assert.deepEqual(r, { ok: true, already: true });
});

test('ensure() refuses cleanly instead of downloading something unverified', async () => {
  const raDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ra-'));
  const exe = path.join(raDir, 'retroarch');
  fs.writeFileSync(exe, '');
  assert.equal((await dolphin.ensure('')).error, 'no_retroarch');
  const r = await dolphin.ensure(exe, { pin: {} });
  assert.equal(r.ok, false);
  assert.equal(r.error, 'no_pin');
});
