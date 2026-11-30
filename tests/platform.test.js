'use strict';
const test = require('node:test');
const assert = require('node:assert');
const P = require('../main/platform');

test('windows names are unchanged', () => {
  assert.strictEqual(P.coreFile('snes9x_libretro.dll', 'win32'), 'snes9x_libretro.dll');
  assert.strictEqual(P.exeName('retroarch', 'win32'), 'retroarch.exe');
  assert.ok(P.isCoreFile('a_libretro.dll', 'win32'));
});
test('Linux maps the core and exe names', () => {
  assert.strictEqual(P.coreFile('snes9x_libretro.dll', 'linux'), 'snes9x_libretro.dll'); // test layouts keep .dll names
  process.env.ZG_LINUX_NATIVE = '1';
  try { assert.strictEqual(P.coreFile('snes9x_libretro.dll', 'linux'), 'snes9x_libretro.so'); } finally { delete process.env.ZG_LINUX_NATIVE; }
});
test('corePath follows the platform and stays identical on win32', () => {
  const E = require('../main/emulators');
  const sys = { core: 'fceumm_libretro.dll' };
  assert.match(E.corePath(sys, '/x/retroarch', { platform: 'linux', userCoresDir: '/nonexistent' }), /fceumm_libretro\.dll$/);
  assert.match(E.corePath(sys, '/x/retroarch.exe', { platform: 'win32', userCoresDir: '/nonexistent' }), /fceumm_libretro\.dll$/);
});

test('retroarch config dirs per platform (win32 keeps APPDATA)', () => {
  assert.deepStrictEqual(P.retroarchConfigDirs({ APPDATA: 'C:\\Users\\a\\AppData\\Roaming' }, 'win32').length, 1);
  process.env.ZG_LINUX_NATIVE = '1';
  try { assert.deepStrictEqual(P.retroarchConfigDirs({ HOME: '/home/a' }, 'linux'), ['/home/a/.config/retroarch']); } finally { delete process.env.ZG_LINUX_NATIVE; }
});
