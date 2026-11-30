// C1 tests: pad profile detection and maps. Run with npm test (node --test).
const test = require('node:test'), assert = require('node:assert/strict');
const PP = require('../src/ui/pad-profiles.js');

const IDS = {
  xbox360: 'Xbox 360 Controller (STANDARD GAMEPAD Vendor: 045e Product: 028e)',
  xboxone: 'Xbox One Controller (STANDARD GAMEPAD Vendor: 045e Product: 02dd)',
  xboxseries: 'Xbox Series X Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b12)',
  ds3: 'PLAYSTATION(R)3 Controller (Vendor: 054c Product: 0268)',
  ds4: 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)',
  dualsense: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)',
  switchpro: 'Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)',
  generic: 'USB Gamepad (Vendor: 1234 Product: 5678)',
};

test('every known pad id resolves to its profile', () => {
  assert.equal(PP.findProfile(IDS.xbox360).id, 'xbox360');
  assert.equal(PP.findProfile(IDS.xboxone).id, 'xboxone');
  assert.equal(PP.findProfile(IDS.xboxseries).id, 'xboxseries');
  assert.equal(PP.findProfile(IDS.ds3).id, 'dualshock3');
  assert.equal(PP.findProfile(IDS.ds4).id, 'dualshock4');
  assert.equal(PP.findProfile(IDS.dualsense).id, 'dualsense');
  assert.equal(PP.findProfile(IDS.switchpro).id, 'switchpro');
});

test('unknown and empty ids fall back to the generic profile, never null', () => {
  assert.equal(PP.findProfile(IDS.generic).id, 'generic');
  assert.equal(PP.findProfile('').id, 'generic');
  assert.equal(PP.findProfile(null).id, 'generic');
  assert.equal(PP.findProfile(undefined).id, 'generic');
});

test('families give the right layout and labels', () => {
  assert.equal(PP.resolve(IDS.ds4, 'standard').layout, 'ps');
  assert.equal(PP.resolve(IDS.xboxone, 'standard').layout, 'xbox');
  assert.equal(PP.buttonLabel('ps', 0), 'Cross');
  assert.equal(PP.buttonLabel('xbox', 0), 'A');
  assert.equal(PP.buttonLabel('xbox', 31), '#31');
});

test('standard mapping uses the standard map; nintendo swaps confirm/back', () => {
  const x = PP.resolve(IDS.xbox360, 'standard');
  assert.equal(x.map.confirm, 0); assert.equal(x.map.back, 1);
  assert.ok(!x.nonstandard && !x.usingFallback);
  const n = PP.resolve(IDS.switchpro, 'standard');
  assert.equal(n.map.confirm, 1); assert.equal(n.map.back, 0);
});

test('non-standard mapping picks the per-profile fallback map when one exists', () => {
  const d3 = PP.resolve(IDS.ds3, '');
  assert.ok(d3.nonstandard && d3.usingFallback, 'DS3 raw mapping uses fallback');
  assert.notDeepEqual(d3.map, PP.STD);
  const sp = PP.resolve(IDS.switchpro, '');
  assert.ok(sp.usingFallback);
  // no fallback defined: keep family default so something sane still applies
  const x = PP.resolve(IDS.xboxone, '');
  assert.ok(x.nonstandard && !x.usingFallback);
  assert.deepEqual(x.map, PP.STD);
});

test('every shipped map is valid: all actions present and in range', () => {
  const maps = Object.values(PP.FAMILY_MAP)
    .concat(PP.PROFILES.filter(p => p.fallback).map(p => p.fallback.map));
  for (const m of maps) for (const a of PP.ACTIONS) assert.ok(Number.isInteger(m[a]) && m[a] >= 0 && m[a] < 32, `${a} in range`);
});

test('standard maps avoid dpad indexes 12-15 (F4 sanitizer drops those)', () => {
  for (const family of Object.keys(PP.FAMILY_MAP)) {
    const m = PP.FAMILY_MAP[family];
    for (const a of PP.ACTIONS) assert.ok(m[a] < 12 || m[a] > 15, `${family}.${a}`);
  }
});

test('DS3 raw fallback matches the classic sixad report order', () => {
  const m = PP.resolve(IDS.ds3, '').map;
  assert.equal(m.confirm, 14); assert.equal(m.back, 13); assert.equal(m.play, 12); assert.equal(m.fav, 15);
  assert.equal(m.prev, 10); assert.equal(m.next, 11); assert.equal(m.search, 0); assert.equal(m.menu, 3);
});

test('sanitizeMap clamps junk but keeps valid entries', () => {
  const m = PP.sanitizeMap({ confirm: 99, back: 5, play: -1, fav: 'x', search: 8 });
  assert.equal(m.confirm, 0); assert.equal(m.back, 5); assert.equal(m.play, 2); assert.equal(m.fav, 3); assert.equal(m.search, 8);
});

test('all profiles carry Arabic and English labels and valid regexes', () => {
  for (const p of PP.PROFILES) {
    assert.ok(p.label.ar && p.label.en, p.id);
    assert.ok(p.match instanceof RegExp, p.id);
    if (p.note) { assert.ok(p.note.ar && p.note.en, p.id + ' note'); }
    if (p.fallback) { assert.ok(p.fallback.map && typeof p.fallback.map === 'object', p.id + ' fallback'); }
  }
});
