const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const P = require('../main/ps3-config');
test('tierSections builds rpcs3 sections for each profile and rejects an unknown one', () => {
  for (const profile of ['performance', 'balanced', 'quality']) {
    const s = P.tierSections({ profile, multiplier: 1 }, 'high');
    assert.ok(s && Object.keys(s).length, profile);
  }
  assert.strictEqual(P.tierSections({ profile: 'nope' }, 'high'), null);
});
test('per-game tier writes a managed custom config and removes it when the tier goes away', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ps3t-'));
  const extra = P.tierSections({ profile: 'quality', multiplier: 2 }, 'mid');
  const r = P.writePerGameConfigForCore(dir, 'BLUS99999', extra);
  assert.ok(r.ok && r.changed);
  const file = path.join(dir, 'rpcs3', 'config', 'custom_configs', 'config_BLUS99999.yml');
  assert.ok(fs.readFileSync(file, 'utf8').startsWith('# zaman-games: managed per-game config'));
  P.writePerGameConfigForCore(dir, 'BLUS99999', null);
  assert.ok(!fs.existsSync(file));
});
test('a custom config the user made is never touched', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ps3t-'));
  const d = path.join(dir, 'rpcs3', 'config', 'custom_configs'); fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, 'config_BLUS30002.yml'), 'Video:\n  Frame limit: Off\n');
  P.writePerGameConfigForCore(dir, 'BLUS30002', P.tierSections({ profile: 'balanced' }, 'high'));
  P.writePerGameConfigForCore(dir, 'BLUS30002', null);
  assert.strictEqual(fs.readFileSync(path.join(d, 'config_BLUS30002.yml'), 'utf8'), 'Video:\n  Frame limit: Off\n');
});
