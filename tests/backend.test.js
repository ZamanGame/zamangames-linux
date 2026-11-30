// Run: npm test   (plain node, no Electron needed for main/storage, scanner, emulators)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gh-test-'));
process.env.GH_USERDATA = path.join(root, 'ud');
const ctx = require('../main/ctx');
const storage = require('../main/storage');
const { scan, cleanTitle } = require('../main/scanner');
const { buildArgs } = require('../main/emulators');
const { SYSTEMS } = require('../src/systems');

test('cleanTitle strips region tags', () => assert.strictEqual(cleanTitle('/x/Sonic_The_Hedgehog (USA) [!].md'), 'Sonic The Hedgehog'));
test('scan finds games and hides ps1 .bin next to .cue', () => {
  const d = path.join(root, 'ps1'); fs.mkdirSync(d, { recursive: true });
  for (const f of ['A.cue', 'A.bin', 'B.chd']) fs.writeFileSync(path.join(d, f), 'x');
  storage.load(); ctx.store.settings.systems.ps1 = { romsDir: d };
  const g = scan(); assert.deepStrictEqual(g.map(x => x.title).sort(), ['A', 'B']);
});
test('buildArgs keeps paths with spaces as single args', () => {
  const sys = SYSTEMS.find(s => s.id === 'ps1');
  const a = buildArgs(sys, { path: 'C:\\My Games\\Crash Bandicoot.cue' }, 'C:\\Emu\\duck.exe');
  assert.ok(a.includes('C:\\My Games\\Crash Bandicoot.cue'));
});

test('multi-disc ps1: discs without a user .m3u merge into one entry on a generated playlist', () => {
  const d = path.join(root, 'ps1multi'); fs.mkdirSync(d, { recursive: true });
  for (const f of ['Game (Disc 1).chd', 'Game (Disc 2).chd', 'Game (Disc 3).chd', 'Solo.chd']) fs.writeFileSync(path.join(d, f), 'x');
  storage.load();
  for (const k of Object.keys(ctx.store.settings.systems)) ctx.store.settings.systems[k] = {}; // ignore seeded demo folders
  ctx.store.settings.systems.ps1 = { romsDir: d };
  const g = scan();
  assert.deepStrictEqual(g.map(x => x.title).sort(), ['Game', 'Solo']);
  const game = g.find(x => x.title === 'Game');
  assert.ok(/\.m3u$/i.test(game.path), 'entry boots a playlist');
  assert.ok(game.path.startsWith(require('../main/storage').PLAYLISTS()), 'playlist lives in userData, not the ROM folder');
  assert.strictEqual(game.discs.length, 3);
  assert.ok(game.discs[0].endsWith('Disc 1).chd') && game.discs[2].endsWith('Disc 3).chd'));
  const lines = fs.readFileSync(game.path, 'utf8').trim().split(/\r?\n/);
  assert.deepStrictEqual(lines, game.discs);
  assert.ok(!fs.readdirSync(d).some(f => f.endsWith('.m3u')), 'nothing written into the ROM folder');
});

test('multi-disc ps1: a user .m3u still wins and no extra entry appears', () => {
  const d = path.join(root, 'ps1userm3u'); fs.mkdirSync(d, { recursive: true });
  for (const f of ['RPG (Disc 1).chd', 'RPG (Disc 2).chd']) fs.writeFileSync(path.join(d, f), 'x');
  fs.writeFileSync(path.join(d, 'RPG.m3u'), 'RPG (Disc 1).chd\nRPG (Disc 2).chd\n');
  storage.load();
  for (const k of Object.keys(ctx.store.settings.systems)) ctx.store.settings.systems[k] = {}; // ignore seeded demo folders
  ctx.store.settings.systems.ps1 = { romsDir: d };
  const g = scan();
  assert.deepStrictEqual(g.map(x => x.title), ['RPG']);
  assert.ok(g[0].path.endsWith('RPG.m3u'));
});
