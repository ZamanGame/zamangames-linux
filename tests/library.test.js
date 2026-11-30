// F1 unit tests: pure helpers from src/ui/library.js (no Electron needed).
const test = require('node:test');
const assert = require('node:assert');
const F1 = require('../src/ui/library.js');

const g = (id, over = {}) => ({ id, title: id, system: 'ps1', fav: false, plays: 0, seconds: 0, last: 0, size: 0, ...over });

test('letterOf buckets Arabic, Latin and digits', () => {
  assert.strictEqual(F1.letterOf('sonic the hedgehog'), 'S');
  assert.strictEqual(F1.letterOf('Zelda'), 'Z');
  assert.strictEqual(F1.letterOf('ماريو'), 'م');
  assert.strictEqual(F1.letterOf('1942'), '#');
  assert.strictEqual(F1.letterOf('  Crash'), 'C');
  assert.strictEqual(F1.letterOf(''), '#');
});

test('applyFilters: system, favorites, played/unplayed', () => {
  const games = [g('a'), g('b', { system: 'ps2' }), g('c', { fav: true }), g('d', { plays: 3 }), g('e', { seconds: 60 })];
  const base = { system: 'all', fav: false, played: 'all', tag: '', collection: '' };
  assert.strictEqual(F1.applyFilters(games, base, {}).length, 5);
  assert.deepStrictEqual(F1.applyFilters(games, { ...base, system: 'ps2' }, {}).map(x => x.id), ['b']);
  assert.deepStrictEqual(F1.applyFilters(games, { ...base, fav: true }, {}).map(x => x.id), ['c']);
  assert.deepStrictEqual(F1.applyFilters(games, { ...base, played: 'played' }, {}).map(x => x.id), ['d', 'e']);
  assert.deepStrictEqual(F1.applyFilters(games, { ...base, played: 'unplayed' }, {}).map(x => x.id), ['a', 'b', 'c']);
});

test('applyFilters: tag and collection from package data', () => {
  const games = [g('a'), g('b'), g('c')];
  const data = { tags: { a: ['racing'], b: ['racing', 'coop'] }, collections: { kids: ['b', 'c'] } };
  const base = { system: 'all', fav: false, played: 'all', tag: '', collection: '' };
  assert.deepStrictEqual(F1.applyFilters(games, { ...base, tag: 'racing' }, data).map(x => x.id), ['a', 'b']);
  assert.deepStrictEqual(F1.applyFilters(games, { ...base, collection: 'kids' }, data).map(x => x.id), ['b', 'c']);
  assert.deepStrictEqual(F1.applyFilters(games, { ...base, tag: 'coop', collection: 'kids' }, data).map(x => x.id), ['b']);
});

test('cmpFor sorts by title (locale), recent, plays, size', () => {
  const games = [g('b', { last: 1, plays: 1, size: 5 }), g('a', { last: 9, plays: 7, size: 2 }), g('c', { last: 5, plays: 3, size: 9 })];
  assert.deepStrictEqual(games.slice().sort(F1.cmpFor('title')).map(x => x.id), ['a', 'b', 'c']);
  assert.deepStrictEqual(games.slice().sort(F1.cmpFor('recent')).map(x => x.id), ['a', 'c', 'b']);
  assert.deepStrictEqual(games.slice().sort(F1.cmpFor('plays')).map(x => x.id), ['a', 'c', 'b']);
  assert.deepStrictEqual(games.slice().sort(F1.cmpFor('size')).map(x => x.id), ['c', 'b', 'a']);
});

test('lettersOf maps each letter to its first index in a sorted list', () => {
  const list = ['Aladdin', 'Azure', 'Sonic', 'Streets', 'ماريو', 'zelda'].map(t => g(t));
  const sorted = list.slice().sort(F1.cmpFor('title'));
  const m = F1.lettersOf(sorted);
  assert.strictEqual(m.get('A'), 0);
  assert.strictEqual(m.get('م'), sorted.findIndex(x => x.title === 'ماريو'));
  assert.strictEqual(m.get('Z'), sorted.findIndex(x => x.title === 'zelda'));
  assert.ok(!m.has('Q'));
});

test('loadData validates persisted state and falls back to defaults', () => {
  const store = (v) => ({ getItem: () => v });
  assert.deepStrictEqual(F1.loadData(store(null)), F1.defaultData());
  assert.deepStrictEqual(F1.loadData(store('{bad json')), F1.defaultData());
  const d = F1.loadData(store(JSON.stringify({ viewMode: 'weird', sort: 'nope', filters: { fav: true }, tags: 'x', collections: [] })));
  assert.strictEqual(d.viewMode, 'list');
  assert.strictEqual(d.sort, 'title');
  assert.strictEqual(d.filters.fav, true);
  assert.deepStrictEqual(d.tags, {});
  const d2 = F1.loadData(store(JSON.stringify({ viewMode: 'list', sort: 'plays' })));
  assert.strictEqual(d2.viewMode, 'list');
  assert.strictEqual(d2.sort, 'plays');
});

test('chunked rendering: 5000 games render in batches', () => {
  const games = Array.from({ length: 5000 }, (_, i) => g('game' + String(i).padStart(4, '0')));
  const list = F1.applyFilters(games, F1.defaultData().filters, {}).sort(F1.cmpFor('title'));
  assert.strictEqual(list.length, 5000);
  let shown = 0, batches = 0;
  while (shown < list.length) { shown += Math.min(F1.CHUNK, list.length - shown); batches++; }
  assert.ok(batches > 1 && shown === 5000);
});

test('default view mode is list, and a saved grid choice is remembered', () => {
  const store = (v) => ({ getItem: () => v });
  assert.strictEqual(F1.loadData(store(null)).viewMode, 'list');
  assert.strictEqual(F1.loadData(store(JSON.stringify({ viewMode: 'grid' }))).viewMode, 'grid');
});
