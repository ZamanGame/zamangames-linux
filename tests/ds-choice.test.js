// DS runs the melonDS core under RetroArch (RetroArch-first). The standalone emulators stay
// registered as fallback code paths a user can point at manually.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
process.env.GH_USERDATA = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gh-ds-')), 'ud');
const emu = require('../main/emulators');
const storage = require('../main/storage');
const { SYSTEMS, EMULATORS } = require('../src/systems');
const ds = SYSTEMS.find(s => s.id === 'ds');

test('ds: melonDS core under RetroArch is the default', () => {
  assert.equal(ds.emulator, 'retroarch');
  assert.equal(ds.core, 'melonds_libretro.dll');
  assert.deepEqual(ds.args, ['-L', '{core}', '{rom}', '{fullscreen}']);
  assert.deepEqual(ds.fullscreenArg, ['-f']);
  // Standalones stay registered as fallback paths.
  assert.ok(EMULATORS.find(e => e.id === 'melonds') && EMULATORS.find(e => e.id === 'desmume'));
});

test('ds: effectiveSys is stable, the old melonDS flag is gone', () => {
  assert.deepEqual(emu.effectiveSys(ds, { systems: { ds: {} } }), ds);
  // A leftover melonDS flag from an older version no longer reroutes the system.
  assert.deepEqual(emu.effectiveSys(ds, { systems: { ds: { melonDS: true } } }), ds);
  assert.equal(emu.dsMelonOn, undefined);
});

test('ds: migrate no longer seeds the melonDS flag', () => {
  const m = storage.migrate({ settings: { emulators: { melonds: { path: 'C:/Emu/melonDS.exe' } }, systems: {}, }, meta: {} });
  assert.equal((((m.settings.systems || {}).ds) || {}).melonDS, undefined);
});
