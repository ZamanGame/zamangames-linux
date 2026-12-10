// Content evidence on scanned games: the folder still decides the system, discEvidence only
// records what the file's own content says (tests/fixtures/chd).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gh-disc-evidence-'));
process.env.GH_USERDATA = path.join(root, 'ud');
const ctx = require('../main/ctx');
const storage = require('../main/storage');
const scanner = require('../main/scanner');

storage.load();

function scanOne(name) {
  const romsDir = path.join(root, name.replace(/\./g, '-'));
  fs.mkdirSync(romsDir, { recursive: true });
  fs.copyFileSync(path.join(__dirname, 'fixtures', 'chd', name), path.join(romsDir, name));
  ctx.store.settings.systems = { ps1: { romsDir, exts: ['chd', 'iso'] } };
  return scanner.scan();
}

test('folder decides the system and discEvidence records the disagreement', () => {
  const games = scanOne('cd_ps2.chd');
  assert.strictEqual(games.length, 1);
  assert.strictEqual(games[0].system, 'ps1');
  assert.strictEqual(games[0].discEvidence, 'ps2');
});

test('content without a console marker yields no evidence', () => {
  const games = scanOne('cd_plain.chd');
  assert.strictEqual(games.length, 1);
  assert.strictEqual(games[0].system, 'ps1');
  assert.strictEqual(games[0].discEvidence, null);
});
