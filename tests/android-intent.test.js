'use strict';
const test = require('node:test');
const assert = require('node:assert');
const A = require('../src/android/intent');

test('core names map to the Android build names', () => {
  assert.strictEqual(A.androidCoreFile('fceumm_libretro.dll'), 'fceumm_libretro_android.so');
  assert.strictEqual(A.androidCoreFile('snes9x_libretro.so'), 'snes9x_libretro_android.so');
  assert.strictEqual(A.androidCoreFile(''), '');
});

test('intent has ROM and LIBRETRO and the right component per package', () => {
  const i = A.buildIntent({ pkg: 'com.retroarch.aarch64', coreName: 'fceumm_libretro.dll', romPath: '/storage/emulated/0/ROMs/nes/a b.nes' });
  assert.strictEqual(i.component, 'com.retroarch.aarch64/com.retroarch.browser.retroactivity.RetroActivityFuture');
  assert.deepStrictEqual(i.extras, { ROM: '/storage/emulated/0/ROMs/nes/a b.nes', LIBRETRO: '/data/data/com.retroarch.aarch64/cores/fceumm_libretro_android.so' });
  const j = A.buildIntent({ pkg: 'com.retroarch', coreName: 'x_libretro.dll', romPath: '/r.sfc', configFile: '/c.cfg', quitFocus: true });
  assert.strictEqual(j.extras.CONFIGFILE, '/c.cfg'); assert.strictEqual(j.extras.QUITFOCUS, '1');
});

test('am command quotes paths and rejects bad input', () => {
  const cmd = A.toAmCommand(A.buildIntent({ pkg: 'com.retroarch', coreName: 'x_libretro.dll', romPath: '/a "q" $b.nes' }));
  assert.match(cmd, /^am start -n com\.retroarch\/com\.retroarch\.browser\.retroactivity\.RetroActivityFuture -e ROM "\/a \\"q\\" \\\$b\.nes" -e LIBRETRO /);
  assert.throws(() => A.buildIntent({ pkg: 'evil.app', coreName: 'x_libretro.dll', romPath: '/r' }), /unknown_package/);
  assert.throws(() => A.buildIntent({ pkg: 'com.retroarch', coreName: '', romPath: '/r' }), /missing_rom_or_core/);
});

test('picks the 64-bit build first', () => {
  assert.strictEqual(A.pickPackage(['com.retroarch', 'com.retroarch.aarch64']), 'com.retroarch.aarch64');
  assert.strictEqual(A.pickPackage(['com.other']), null);
});
