const test = require('node:test');
const assert = require('node:assert');
const { suggestFromIndex, normKey } = require('../main/covers');
const names = ['World Soccer Winning Eleven 3 (Japan)', 'J-League Jikkyou Winning Eleven 3 (Japan)', 'Tekken 3 (USA)', 'Crash Bandicoot (USA)', 'Final Fantasy VII (USA)'];
const idx = new Map(names.map((n) => [normKey(n), n]));
test('suggest ranks by token overlap and returns real index names', () => {
  const r = suggestFromIndex(idx, 'winning eleven 3');
  assert.deepEqual(new Set(r), new Set([names[0], names[1]]));
  assert.equal(suggestFromIndex(idx, 'tekken')[0], 'Tekken 3 (USA)');
  assert.deepEqual(suggestFromIndex(idx, 'zzzz qqqq'), []);
  assert.deepEqual(suggestFromIndex(null, 'x'), []);
});
test('typo-free partial words still find the game', () => {
  assert.equal(suggestFromIndex(idx, 'final fantasy')[0], 'Final Fantasy VII (USA)');
});
