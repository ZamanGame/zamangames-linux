'use strict';
// PS3 games in folder form: PS3_DISC.SFB (dumped disc) or PS3_GAME/PARAM.SFO (installed game).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
process.env.GH_USERDATA = fs.mkdtempSync(path.join(os.tmpdir(), 'zgp3-'));
const ctx = require('../main/ctx'), storage = require('../main/storage');
storage.load();
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zgp3r-'));
const mk = (rel, data = 'x') => { const f = path.join(root, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); };
// a minimal valid PARAM.SFO with TITLE
function sfo(title) {
  const key = Buffer.from('TITLE\0'), val = Buffer.from(title + '\0', 'utf8');
  const head = Buffer.alloc(20); head.writeUInt32LE(0x46535000, 0); // bytes 00 50 53 46, the real PARAM.SFO magic
  void 0; head.writeUInt32LE(0x101, 4);
  head.writeUInt32LE(20 + 16, 8); head.writeUInt32LE(20 + 16 + key.length, 12); head.writeUInt32LE(1, 16);
  const ent = Buffer.alloc(16); ent.writeUInt16LE(0, 0); ent.writeUInt16LE(0x0204, 2); ent.writeUInt32LE(val.length, 4); ent.writeUInt32LE(val.length, 8); ent.writeUInt32LE(0, 12);
  return Buffer.concat([head, ent, key, val]);
}
mk('Disc Game [BLUS30000]/PS3_DISC.SFB'); mk('Disc Game [BLUS30000]/PS3_GAME/PARAM.SFO', sfo('Disc Game Real Title')); mk('Disc Game [BLUS30000]/PS3_GAME/USRDIR/EBOOT.BIN');
mk('Installed Game/PS3_GAME/PARAM.SFO', sfo('Installed Title')); mk('Installed Game/PS3_GAME/USRDIR/EBOOT.BIN');
mk('plain.iso'); mk('other/random.sfb');
ctx.store.settings.systems = ctx.store.settings.systems || {};
ctx.store.settings.systems.ps3 = { romsDir: root };
const { scan } = require('../main/scanner');

test('folder games are found once each, with the console title', () => {
  const games = scan().filter((g) => g.system === 'ps3');
  const byTitle = Object.fromEntries(games.map((g) => [g.title, g.path]));
  assert.ok(byTitle['Disc Game Real Title'] && /PS3_DISC\.SFB$/i.test(byTitle['Disc Game Real Title']), JSON.stringify(games.map((g) => g.title)));
  assert.ok(byTitle['Installed Title'] && /PARAM\.SFO$/i.test(byTitle['Installed Title']));
  assert.ok(games.some((g) => /plain\.iso$/i.test(g.path)), 'iso files still work');
  assert.strictEqual(games.filter((g) => /Disc Game/.test(g.title)).length, 1, 'the disc dump is not also listed through its PARAM.SFO');
  assert.ok(!games.some((g) => /random\.sfb$/i.test(g.path)), 'a stray .sfb is not a game');
  assert.ok(!games.some((g) => /EBOOT/i.test(g.path)));
});
