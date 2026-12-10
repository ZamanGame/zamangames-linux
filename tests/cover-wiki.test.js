// Wikipedia is the last cover source in the chain: it only fills a tile that would otherwise show
// bare letters (Xbox 360's own libretro set has 12 box arts). These tests cover the pure parts -
// article titles, file picking, chain order - so nothing here touches the network.
const test = require('node:test');
const assert = require('node:assert');
const covers = require('../main/covers');

test('article titles drop dump tags and add the disambiguated form', () => {
  assert.deepStrictEqual(covers.wikiArticleTitles('Halo 3 (USA) (Rev 1)'), ['Halo 3', 'Halo 3 (video game)']);
  assert.deepStrictEqual(covers.wikiArticleTitles('BioShock'), ['BioShock', 'BioShock (video game)']);
});

test('a No-Intro " - " title also tries the Wikipedia ":" form', () => {
  const t = covers.wikiArticleTitles('Call of Duty 4 - Modern Warfare');
  assert.ok(t.includes('Call of Duty 4: Modern Warfare'), 'colon form missing: ' + t.join(' | '));
  assert.ok(t.length <= 5);
});

test('a subtitle also tries the bare title', () => {
  const t = covers.wikiArticleTitles('Winning Eleven 3 - Final Version');
  assert.ok(t.includes('Winning Eleven 3'), 'bare title missing: ' + t.join(' | '));
});

test('nothing to look up for an empty or symbol-only title', () => {
  assert.deepStrictEqual(covers.wikiArticleTitles(''), []);
  assert.deepStrictEqual(covers.wikiArticleTitles('!!!'), []);
  assert.deepStrictEqual(covers.wikiArticleTitles(null), []);
});

test('the cover file is picked, a logo or a screenshot is not', () => {
  assert.strictEqual(covers.wikiPickFile(['File:Halo 3 logo.png', 'File:Halo 3 final boxshot.JPG', 'File:Halo 3 screenshot.jpg']), 'File:Halo 3 final boxshot.JPG');
  assert.strictEqual(covers.wikiPickFile(['File:Gears of war cover art.jpg']), 'File:Gears of war cover art.jpg');
  assert.strictEqual(covers.wikiPickFile(['File:BioShock cover.jpg', 'File:Bioshock enemies.jpg']), 'File:BioShock cover.jpg');
});

test('no cover file means no guess', () => {
  // Mass Effect's article carries logos only; taking one of those would put a logo on the tile.
  assert.strictEqual(covers.wikiPickFile(['File:Logo Mass Effect.svg', 'File:Mass Effect logo.png', 'File:Mass-Effect-N7-sign.png']), null);
  assert.strictEqual(covers.wikiPickFile([]), null);
  assert.strictEqual(covers.wikiPickFile(null), null);
});

test('wikipedia sits last in the extra-source chain', () => {
  const chain = covers.defaultExtraSources();
  assert.strictEqual(chain.length, 3);
  assert.strictEqual(chain[chain.length - 1], covers.wikipediaSource);
});

test('a title with no latin letters never reaches the network', async () => {
  // Nothing to look up: resolves immediately with null instead of spending a request.
  const r = await covers.wikipediaSource({ title: 'نينتندو ٦٤', system: 'xbox360' }, {}, {});
  assert.strictEqual(r, null);
});

// Measured live on 2026-12-06: the same 10 Xbox 360 titles resolved 8/12 on a quiet run and 2/10 on
// a run right after, purely from Wikipedia's 429 throttling. A throttled title must therefore stay
// retryable instead of being remembered as "this game has no cover" for the rest of the session.
test('a throttled lookup backs off and is not remembered as no-cover', () => {
  assert.strictEqual(covers.wikiBackoffMs(0), 3000);
  assert.strictEqual(covers.wikiBackoffMs(1), 8000);
  assert.strictEqual(covers.wikiBackoffMs(2), 8000);
  assert.strictEqual(covers.wikiBackoffMs(99), 8000);
  assert.strictEqual(covers.wikiRememberMiss(true), false);
  assert.strictEqual(covers.wikiRememberMiss(false), true);
});

// "Halo - Reach" took 18 s and then 38 s in live runs, walking every candidate form. One slow title
// must not stall a whole library scan, and giving up on it must not mark it coverless forever.
test('a title that runs past its time budget gives up without being remembered', () => {
  assert.ok(covers.WIKI_TITLE_BUDGET_MS > 0 && covers.WIKI_TITLE_BUDGET_MS <= 30000);
  assert.strictEqual(covers.wikiOutOfTime(1000, 1000 + covers.WIKI_TITLE_BUDGET_MS - 1), false);
  assert.strictEqual(covers.wikiOutOfTime(1000, 1000 + covers.WIKI_TITLE_BUDGET_MS), true);
});
