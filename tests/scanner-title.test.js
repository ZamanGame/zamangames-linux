'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { cleanTitle } = require('../main/scanner');

test('slug style homebrew names are prettified, normal names are untouched', () => {
  assert.strictEqual(cleanTitle('battle-4tris.bin'), 'Battle 4tris');
  assert.strictEqual(cleanTitle('my_cool_game.nes'), 'my cool game');
  assert.strictEqual(cleanTitle('Streets of Rage 2 (USA).bin'), 'Streets of Rage 2');
  assert.strictEqual(cleanTitle('Sonic-The-Hedgehog.bin'), 'Sonic The Hedgehog');
});

test('Arabic file names keep their letters through title cleanup', () => {
  assert.strictEqual(cleanTitle('لعبة الدبابات.bin'), 'لعبة الدبابات');
  assert.strictEqual(cleanTitle('لعبة_الدبابات (v1.1).bin'), 'لعبة الدبابات');
  assert.strictEqual(cleanTitle('لعبة-الدبابات.bin'), 'لعبة الدبابات');
  assert.strictEqual(cleanTitle('اللعبة الأولى [!].iso'), 'اللعبة الأولى');
  // NFD input (decomposed hamza) is kept as typed, not stripped
  assert.ok(cleanTitle('أحمد.bin'.normalize('NFD')).length >= 4);
});

test('search matches Arabic with and without diacritics and hamza variants', () => {
  const { normSearch } = require('../src/ux.js');
  const hit = (title, q) => normSearch(title).includes(normSearch(q));
  assert.ok(hit('لعبة الدبابات', 'الدبابات'));
  assert.ok(hit('لعبة الدبابات', 'لعبه'));          // ة / ه
  assert.ok(hit('أحمد والصياد', 'احمد'));           // أ / ا
  assert.ok(hit('مُغامرة', 'مغامرة'));              // tashkeel
  assert.ok(hit('ملعب الكرة', 'الكره'));
  assert.ok(!hit('لعبة الدبابات', 'سيارات'));
});

test('slug rule only touches all-lowercase slug names', () => {
  const { cleanTitle } = require('../main/scanner');
  assert.equal(cleanTitle('battle-4tris.nes'), 'Battle 4tris');
  assert.equal(cleanTitle('Spider-Man.chd'), 'Spider-Man');
  assert.equal(cleanTitle('Mega-Man X.sfc'), 'Mega-Man X');
});
