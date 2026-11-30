// Cover name-matching: candidateNames + matchInIndex against a realistic libretro-style
// index. Guards the Winning Eleven "Final Version" fix, the aliases, accent folding and
// the ambiguity rule (a wrong cover is worse than none).
const test = require('node:test');
const assert = require('node:assert');
const { candidateNames, matchInIndex, normKey } = require('../main/covers');

const INDEX_NAMES = [
  'World Soccer Winning Eleven 3 (Japan)',
  'J-League Jikkyou Winning Eleven 3 (Japan)',
  'Pro Evolution Soccer 3 (Europe)',
  'CTR - Crash Team Racing (USA)',
  'Tekken 3 (USA)',
  'Crash Bandicoot 3 - Warped (USA)',
  'Crash Bandicoot (USA)',
  'Crash Bash (USA)',
  'Final Fantasy VII (USA)',
  'Resident Evil 2 - Dual Shock Version (USA)',
  'Street Fighter Zero 3 (Japan)',
  'Metal Slug X (USA)',
  'Grand Theft Auto 2 (USA)',
  'FIFA 99 (USA)',
  'Castlevania - Symphony of the Night (USA)',
  'Ape Escape (USA)',
  'Medal of Honor - Underground (USA)',
  'Bloody Roar 2 (USA)',
  'Harry Potter and the Sorcerer\'s Stone (USA)',
  'Harry Potter and the Chamber of Secrets (USA)',
  'Spider-Man (USA)',
  'Super Mario World (USA)',
  'Pokemon - Red Version (USA, Europe)',
  'Legend of Zelda, The - A Link to the Past (USA)',
  'Chrono Trigger (USA)',
];
const index = new Map(INDEX_NAMES.map((n) => [normKey(n), n]));

function resolve(title, romName) {
  const cands = candidateNames(romName || (title + '.iso'), title, []);
  for (const c of cands) {
    const m = matchInIndex(index, c);
    if (m) return m;
  }
  return null;
}

// [title, rom file (or null), expected index name or null]
const CASES = [
  ['Winning Eleven 3 - Final Version', null, 'World Soccer Winning Eleven 3 (Japan)'],
  ['Winning Eleven 3', null, 'World Soccer Winning Eleven 3 (Japan)'],
  ['J-League Winning Eleven 3', null, 'J-League Jikkyou Winning Eleven 3 (Japan)'],
  ['Winning Eleven 3 - Final Version', 'Winning Eleven 3 (Japan).iso', 'World Soccer Winning Eleven 3 (Japan)'],
  ['PES 3', null, 'Pro Evolution Soccer 3 (Europe)'],
  ['GTA 2', null, 'Grand Theft Auto 2 (USA)'],
  ['CTR - Crash Team Racing', null, 'CTR - Crash Team Racing (USA)'],
  ['Tekken 3 (USA)', 'Tekken 3 (USA).iso', 'Tekken 3 (USA)'],
  ['Crash Bandicoot 3 - Warped', null, 'Crash Bandicoot 3 - Warped (USA)'],
  ['Final Fantasy VII', null, 'Final Fantasy VII (USA)'],
  ['Resident Evil 2 - Dual Shock Version', null, 'Resident Evil 2 - Dual Shock Version (USA)'],
  ['Street Fighter Zero 3', null, 'Street Fighter Zero 3 (Japan)'],
  ['Metal Slug X', null, 'Metal Slug X (USA)'],
  ['FIFA 99', null, 'FIFA 99 (USA)'],
  ['Castlevania - Symphony of the Night', null, 'Castlevania - Symphony of the Night (USA)'],
  ['Ape Escape', null, 'Ape Escape (USA)'],
  ['Medal of Honor - Underground', null, 'Medal of Honor - Underground (USA)'],
  ['Spider-Man', null, 'Spider-Man (USA)'],
  ['Super Mario World', null, 'Super Mario World (USA)'],
  ['Pokemon - Red Version', null, 'Pokemon - Red Version (USA, Europe)'],
  ['Pokémon Red Version', null, 'Pokemon - Red Version (USA, Europe)'],
  ['The Legend of Zelda - A Link to the Past', null, 'Legend of Zelda, The - A Link to the Past (USA)'],
  ['Chrono Trigger', null, 'Chrono Trigger (USA)'],
  ['Harry Potter', null, null],
  ['Wipeout 2097', null, null],
  ['Bloody Roar 2 - Bringer of the New Age', null, 'Bloody Roar 2 (USA)'],
  ['Sonic the Hedgehog 4', null, null],
];

test('match rate on odd real-world titles', () => {
  const hits = CASES.filter(([t, r]) => resolve(t, r) !== null).length;
  console.log(`match rate: ${hits}/${CASES.length} cases hit`);
  assert.ok(hits >= 23, 'expected at least 23 of 27 to resolve, got ' + hits);
});

test('every case lands exactly on its expected cover', () => {
  const wrong = CASES.map(([t, r, e]) => [t, resolve(t, r), e]).filter(([, got, e]) => got !== e);
  assert.deepEqual(wrong, []);
});

test('ambiguity never picks a cover', () => {
  const idx = new Map([['aax', 'Alpha Wing (USA)'], ['bbx', 'Alpha Wing (Europe)']]);
  assert.equal(matchInIndex(idx, 'Alpha Wing'), null);
});

test('winning eleven candidates include the stripped title and the alias', () => {
  const c = candidateNames('Winning Eleven 3 - Final Version.iso', 'Winning Eleven 3 - Final Version', []);
  assert.ok(c.includes('Winning Eleven 3'), 'subtitle-stripped candidate missing: ' + c.join(' | '));
  assert.ok(c.some((x) => x.startsWith('World Soccer Winning Eleven 3')), 'alias expansion missing');
});
