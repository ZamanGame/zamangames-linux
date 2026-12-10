// Deleting one PS3 title's game data must never touch another title's data and never the saves. The
// folders are rebuilt from the game's own serial and checked again right before a delete.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const gd = require('../main/handlers/game-data');

function tree() {
  const ra = fs.mkdtempSync(path.join(os.tmpdir(), 'gd-'));
  const exe = path.join(ra, 'retroarch');
  fs.writeFileSync(exe, 'x');
  fs.writeFileSync(path.join(ra, 'retroarch.cfg'), 'video_vsync = "true"\n');
  const root = path.join(ra, 'system', 'rpcs3');
  const data = path.join(root, 'dev_hdd0', 'game', 'BLUS31599');
  const other = path.join(root, 'dev_hdd0', 'game', 'BLES01807');
  const save = path.join(root, 'dev_hdd0', 'home', '00000001', 'savedata', 'BLUS31599');
  const cache = path.join(root, 'cache', 'BLUS31599');
  for (const d of [data, other, save, cache]) { fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'f.bin'), Buffer.alloc(1024)); }
  const games = [{ id: 'g1', system: 'ps3', serial: 'BLUS31599' }, { id: 'g2', system: 'ps1', serial: 'SCUS94163' }, { id: 'g3', system: 'ps3', serial: '' }];
  return { exe, root, data, other, save, cache, opts: { exe, games } };
}

test('only this title\'s game-data folder is a target, and the saves folder is never mixed in', () => {
  const t = tree();
  const r = gd._targets('g1', 'data', t.opts);
  assert.equal(r.ok, true);
  assert.deepEqual(r.dirs, [t.data]);
  assert.deepEqual(gd._targets('g1', 'saves', t.opts).dirs, [t.save]);
  const clean = gd._targets('g1', 'clean', t.opts).dirs.slice().sort();
  assert.deepEqual(clean, [t.data, t.cache].sort(), 'clean adds the compiled cache, not the saves');
});

test('a non-PS3 game, a game with no serial and an unknown id are all refused with a reason', () => {
  const t = tree();
  assert.equal(gd._targets('g2', 'data', t.opts).error, 'not_ps3');
  assert.equal(gd._targets('g3', 'data', t.opts).error, 'no_serial');
  assert.equal(gd._targets('nope', 'data', t.opts).error, 'no_game');
});

test('a delete only ever runs on a serial-named folder directly inside the expected parent', () => {
  const t = tree();
  assert.equal(gd._safeToRemove(t.data, path.dirname(t.data)), true);
  assert.equal(gd._safeToRemove(t.other, path.dirname(t.data)), true, 'the check is about shape, not identity');
  assert.equal(gd._safeToRemove(path.join(t.root, 'dev_hdd0', 'game'), path.dirname(t.data)), false, 'a parent is not a serial');
  assert.equal(gd._safeToRemove(path.join(t.data, 'USRDIR'), path.dirname(t.data)), false, 'a child is not the serial folder');
  assert.equal(gd._safeToRemove(t.data, t.root), false, 'the wrong parent refuses');
});

test('the size shown before confirming counts what is really there', () => {
  const t = tree();
  assert.equal(gd._sizeOf(t.data), 1024);
  assert.equal(gd._sizeOf(path.join(t.root, 'nothing-here')), 0);
});
