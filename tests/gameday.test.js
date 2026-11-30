// لعبة النهارده: unit tests for the pure picker in src/ui/gameday.js (no DOM needed).
const test = require('node:test');
const assert = require('node:assert/strict');
const gd = require('../src/ui/gameday.js');

const games = (n) => Array.from({ length: n }, (_, i) => ({ id: 'g' + (i + 1), title: 'Game ' + (i + 1) }));
const ids = (n) => games(n).map((g) => g.id);

test('dayKey is the local calendar day, zero padded', () => {
  assert.equal(gd.dayKey(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
  assert.equal(gd.dayKey(new Date(2026, 10, 29, 0, 1)), '2026-11-29');
});

test('the same day and library always give the same game', () => {
  const a = gd.choose(games(12), new Date(2026, 10, 29, 9, 0), null, []);
  const b = gd.choose(games(12), new Date(2026, 10, 29, 23, 30), null, []);
  assert.equal(a.id, b.id);
  assert.equal(a.day, '2026-11-29');
  assert.equal(a.salt, 0);
});

test('a stored pick survives re-renders and keeps its salt', () => {
  const first = gd.choose(games(8), new Date(2026, 10, 29), null, []);
  const again = gd.choose(games(8), new Date(2026, 10, 29), first, []);
  assert.deepEqual(again, first);
});

test('games already picked on earlier days are skipped', () => {
  const lib = ids(6);
  const history = lib.slice(0, 5);
  const st = gd.choose(games(6), new Date(2026, 10, 29), null, history);
  assert.equal(st.id, 'g6');
});

test('when every game has had a turn the pool starts over instead of going empty', () => {
  const lib = ids(3);
  const st = gd.choose(games(3), new Date(2026, 10, 29), null, lib);
  assert.ok(lib.includes(st.id));
});

test('a game removed from the library is replaced, same day', () => {
  const first = gd.choose(games(6), new Date(2026, 10, 29), null, []);
  const rest = games(6).filter((g) => g.id !== first.id);
  const next = gd.choose(rest, new Date(2026, 10, 29), first, []);
  assert.notEqual(next.id, first.id);
  assert.equal(next.salt, first.salt + 1);
});

test('an empty library has no game of the day', () => {
  assert.equal(gd.choose([], new Date(2026, 10, 29), null, []), null);
  assert.equal(gd.pickId([], '2026-11-29', [], 0), null);
});

test('"غيّرها" moves to another game for the same day', () => {
  const st = gd.choose(games(10), new Date(2026, 10, 29), null, []);
  const other = gd.reroll(games(10), st, []);
  assert.equal(other.day, st.day);
  assert.equal(other.salt, st.salt + 1);
  assert.notEqual(other.id, st.id);
});

test('over 10 days a 10-game library shows every game once (rotation)', () => {
  const seen = [];
  let prev = null, history = [];
  for (let d = 1; d <= 10; d++) {
    const now = new Date(2026, 10, d);
    const st = gd.choose(games(10), now, prev, history);
    if (prev && prev.id && !history.includes(prev.id)) history = history.concat(prev.id);
    seen.push(st.id);
    prev = st;
  }
  assert.equal(new Set(seen).size, 10);
});
