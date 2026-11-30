const test = require('node:test'), assert = require('node:assert/strict');
const I = require('../src/ui/input.js'), B = require('../src/ui/bigpicture.js');
test('layout detection', () => {
  assert.equal(I.detectLayout('Xbox 360 Controller (STANDARD GAMEPAD)'), 'xbox');
  assert.equal(I.detectLayout('Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)'), 'ps');
  assert.equal(I.detectLayout('DualSense Wireless Controller'), 'ps');
  assert.equal(I.detectLayout(''), 'xbox');
});
test('button names per layout', () => {
  assert.equal(I.buttonName('xbox', 0), 'A'); assert.equal(I.buttonName('ps', 0), 'Cross'); assert.equal(I.buttonName('ps', 3), 'Triangle'); assert.equal(I.buttonName('xbox', 30), '#30');
});
test('map sanitizing and swap', () => {
  const m = I.sanitizeMap({ confirm: 99, back: 5, play: 13, fav: 'x' });
  assert.equal(m.confirm, 0); assert.equal(m.back, 5); assert.equal(m.play, 2); assert.equal(m.fav, 3);
  const s = I.effectiveMap({}, true); assert.equal(s.confirm, 1); assert.equal(s.back, 0);
});
test('raw mode keeps buttons 12-15 (DualShock 3 raw face buttons)', () => {
  const m = I.sanitizeMap({ confirm: 14, back: 13, play: 12, fav: 15, search: 0, menu: 3 }, true);
  assert.equal(m.confirm, 14); assert.equal(m.back, 13); assert.equal(m.play, 12); assert.equal(m.fav, 15);
  const e = I.effectiveMap({ confirm: 14 }, false, true); assert.equal(e.confirm, 14);
  const d = I.sanitizeMap({ confirm: 14 }); assert.equal(d.confirm, 0); // standard mode still drops 12-15
});
test('RTL arrow navigation swaps left/right', () => {
  assert.equal(I.stepIndex(2, 5, 'right', false), 3); assert.equal(I.stepIndex(2, 5, 'left', false), 1);
  assert.equal(I.stepIndex(2, 5, 'left', true), 3); assert.equal(I.stepIndex(2, 5, 'right', true), 1);
  assert.equal(I.stepIndex(0, 5, 'left', false), 0); assert.equal(I.stepIndex(4, 5, 'right', false), 4); assert.equal(I.stepIndex(0, 0, 'left', false), -1);
});
test('snapshot reads dpad buttons and stick axes', () => {
  const mk = (p, axes) => ({ axes, buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: p.includes(i) })) });
  const s = I.snapshot(mk([14, 0], [0, 0])); assert.ok(s.left && !s.right && s.btn[0]);
  const t = I.snapshot(mk([], [0.9, -0.8])); assert.ok(t.right && t.up && !t.left);
  assert.ok(!I.snapshot(mk([], [0.3, 0.3])).right, 'dead zone');
});
test('repeater: edge, delay, repeat, buttons fire once', () => {
  const tick = I.makeRepeater(400, 100), map = I.DEFAULT_MAP;
  const mk = (btns, dirs = {}) => ({ up: false, down: false, left: false, right: false, ...dirs, btn: Array.from({ length: 16 }, (_, i) => btns.includes(i)) });
  assert.deepEqual(tick(mk([], { right: true }), [], map, 0), ['right']);
  assert.deepEqual(tick(mk([], { right: true }), [], map, 200), []);
  assert.deepEqual(tick(mk([], { right: true }), [], map, 450), ['right']);
  assert.deepEqual(tick(mk([], { right: true }), [], map, 500), []);
  assert.deepEqual(tick(mk([], { right: true }), [], map, 560), ['right']);
  assert.deepEqual(tick(mk([]), [], map, 600), []);
  assert.deepEqual(tick(mk([0]), [], map, 700), ['confirm']);
  assert.deepEqual(tick(mk([0]), mk([0]).btn, map, 720), []);
});
test('keyboard mapping covers every action', () => {
  const got = new Set(['ArrowUp', 'Enter', 'Escape', 'p', 'f', 'PageUp', 'PageDown', '/', 'F10'].map(I.keyToAction));
  for (const a of ['up', 'confirm', 'back', 'play', 'fav', 'prev', 'next', 'search', 'menu']) assert.ok(got.has(a), a);
});
test('shelves: one per system, recent/favs first, empty systems skipped', () => {
  const games = [{ id: 'a', title: 'Zed', system: 'ps1', fav: true, last: 5 }, { id: 'b', title: 'Alpha', system: 'ps1' }, { id: 'c', title: 'Beta', system: 'atari' }];
  const systems = [{ id: 'atari' }, { id: 'ps1' }, { id: 'psp' }];
  const sh = B.buildShelves(games, systems, '');
  assert.deepEqual(sh.map(s => s.id), ['recent', 'favs', 'atari', 'ps1']);
  assert.deepEqual(sh[3].games.map(g => g.id), ['b', 'a']);
});
test('search matches Latin case-insensitively and Arabic letter variants', () => {
  const games = [{ id: 'a', title: 'Sonic The Hedgehog', system: 'x' }, { id: 'b', title: 'أحمد وسلمى', system: 'x' }, { id: 'c', title: 'Tekken', system: 'x' }];
  assert.deepEqual(B.buildShelves(games, [], 'SON')[0].games.map(g => g.id), ['a']);
  assert.deepEqual(B.buildShelves(games, [], 'احمد')[0].games.map(g => g.id), ['b']);
  assert.equal(B.buildShelves(games, [], 'zzz')[0].games.length, 0);
});
test('OSK has both layouts with rows', () => { assert.ok(B.OSK.en.length >= 4 && B.OSK.ar.length >= 4); });
