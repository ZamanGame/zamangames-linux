// The core log says things the user cannot see: no pad, missing game files, a save that failed.
// ps3-diagnose turns those lines into one honest line in the app's language, and keeps the
// cosmetic ones out of the user's face.
const test = require('node:test'); const assert = require('node:assert');
const d = require('../main/ps3-diagnose');

test('a pad the game never saw is reported once, with the core\'s own repeat count', () => {
  const log = [
    'cellPadSetActDirect -> CELL_PAD_ERROR_NO_DEVICE',
    'Stat: CELL_PAD_ERROR_NO_DEVICE [x7231]',
  ];
  const items = d.analyze(log);
  assert.deepEqual(items.map((i) => i.code), ['pad-missing']);
  assert.equal(items[0].count, 7231);
  assert.equal(d.messages(items, 'ar')[0].includes('دراع'), true);
  assert.equal(d.messages(items, 'en')[0].includes('controller'), true);
});

test('missing game files and a failed save are separate, specific lines', () => {
  const log = [
    "·E 0:19:24.9 {PPU} SYS: Stat: 'sys_fs_open' failed with 0x80010006 : CELL_ENOENT, “/dev_hdd0/game/BLUS31599/USRDIR/pac/menu/MnUIHD.pac” [x5]",
    "·E 0:19:24.9 {PPU} SYS: Stat: 'cellSaveDataAutoLoad2' failed with 0x8002b401 : CELL_SAVEDATA_ERROR_CBRESULT [x4]",
  ];
  const codes = d.analyze(log).map((i) => i.code).sort();
  assert.deepEqual(codes, ['game-files-missing', 'save-error']);
  const by = Object.fromEntries(d.analyze(log).map((i) => [i.code, i.count]));
  assert.equal(by['game-files-missing'], 5, 'the core\'s own repeat count');
  assert.equal(by['save-error'], 4);
});

test('a cosmetic leak is recorded but never shown to the user', () => {
  const items = d.analyze(['Leaking memory allocations at exit']);
  assert.equal(items.length, 1);
  assert.equal(items[0].logOnly, true);
  assert.deepEqual(d.messages(items, 'ar'), []);
});

test('a clean log produces nothing at all', () => {
  assert.deepEqual(d.analyze(['core started', 'core exited']), []);
  assert.deepEqual(d.analyze([]), []);
  assert.deepEqual(d.analyze(null), []);
});

test('only the three real failures are ever worded, and each has both languages', () => {
  const worded = d.RULES.filter((r) => !r.logOnly);
  assert.equal(worded.length, 3);
  for (const r of worded) {
    assert.ok(r.ar.length > 20 && r.en.length > 20, r.code);
  }
});
