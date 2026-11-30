// Covers: PS3 SFO titles lead the name matching (candidateNames extraTitles), and the
// home hero decides fill-vs-natural from the art's real pixel size so small box art is
// never stretched blurry across the screen.
const test = require('node:test');
const assert = require('node:assert');
const covers = require('../main/covers');
const ui = require('../src/ui/covers.js');

test('extraTitles are tried before every file-name guess', () => {
  const c = covers.candidateNames('/roms/ps3/BCES01145-dump.iso', 'Catherine', ['Catherine']);
  assert.strictEqual(c[0], 'Catherine');
  assert.ok(c.includes('BCES01145-dump'), 'file-name guesses still follow');
});

test('extraTitles strip trademark marks and dedupe against the cleaned title', () => {
  const c = covers.candidateNames('/roms/ps3/mc.iso', 'Minecraft: PlayStation®3 Edition', ['Minecraft: PlayStation®3 Edition']);
  assert.strictEqual(c[0], 'Minecraft_ PlayStation3 Edition'); // libretroName: ':' -> '_'
  assert.strictEqual(c.filter((x) => x === c[0]).length, 1, 'no duplicates');
  assert.ok(!c.some((x) => /[™®©]/.test(x)), 'no trademark marks in candidates');
});

test('extraTitles survive the bundled ps3 index containment match', () => {
  const fs = require('fs');
  const path = require('path');
  const d = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'src', 'data', 'cover-index', 'ps3.json'), 'utf8'));
  const map = new Map(Object.entries(d.names));
  // "Catherine" (an SFO-style title) must resolve to the indexed "Catherine (USA)".
  const hit = covers.matchInIndex(map, 'Catherine');
  assert.ok(hit && /^Catherine/.test(hit), 'expected Catherine match, got ' + hit);
});

test('hero fit: small box art renders natural, big art fills', () => {
  assert.strictEqual(ui.heroFit(512), 'natural');   // typical libretro box art
  assert.strictEqual(ui.heroFit(355), 'natural');   // smallest measured (NES)
  assert.strictEqual(ui.heroFit(1100), 'fill');     // threshold: wide enough to stay sharp
  assert.strictEqual(ui.heroFit(1920), 'fill');     // real wallpaper-size art
  assert.strictEqual(ui.HERO_FILL_MIN_W, 1100);
});
