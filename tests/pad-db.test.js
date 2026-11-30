// Tests for the SDL_GameControllerDB lookup (src/ui/pad-db.js) and its use in pad-profiles.
const test = require('node:test');
const assert = require('node:assert');
const PadDb = require('../src/ui/pad-db.js');

test('pad-db has a useful number of Windows vid:pid entries', () => {
  assert.ok(Object.keys(PadDb.DB).length > 500);
});

test('vidPid parses the common Gamepad API id formats', () => {
  assert.strictEqual(PadDb.vidPid('Sony DualSense (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)'), '054c:0ce6');
  assert.strictEqual(PadDb.vidPid('054c-09cc-Wireless Controller'), '054c:09cc');
  assert.strictEqual(PadDb.vidPid('054c:09cc'), '054c:09cc');
  assert.strictEqual(PadDb.vidPid(''), '');
  assert.strictEqual(PadDb.vidPid(undefined), '');
});

test('lookup finds well-known pads and misses unknowns', () => {
  assert.strictEqual(PadDb.lookup('x (Vendor: 054c Product: 0ce6)'), 'PS5 Controller');
  assert.ok(PadDb.lookup('x (Vendor: 045e Product: 028e)')); // Xbox 360
  assert.strictEqual(PadDb.lookup('Vendor: ffff Product: ffff'), '');
});

test('pad-profiles uses the DB name for pads its regexes do not know', () => {
  globalThis.PadDb = PadDb;
  const PP = require('../src/ui/pad-profiles.js');
  // 2dc8:6001 (8BitDo SN30 Pro) is not matched by any built-in regex profile
  const p = PP.findProfile('8BitDo (Vendor: 2dc8 Product: 6001)');
  assert.strictEqual(p.id, 'db');
  assert.strictEqual(p.label.en, '8BitDo SN30 Pro');
  assert.strictEqual(p.label.ar, '8BitDo SN30 Pro');
  assert.strictEqual(p.dbName, true);
  // built-in profiles still win over the DB
  const ds = PP.findProfile('Sony DualSense (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)');
  assert.strictEqual(ds.id, 'dualsense');
  // truly unknown pads stay generic
  const g = PP.findProfile('Mystery (Vendor: ffff Product: ffff)');
  assert.strictEqual(g.id, 'generic');
  delete globalThis.PadDb;
});
