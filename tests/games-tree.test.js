const test = require('node:test'); const assert = require('node:assert'); const fs = require('fs'); const os = require('os'); const path = require('path');
const { makeTree } = require('../main/handlers/games-tree'); const { SYSTEMS } = require('../src/systems');
test('creates Games/<SYSTEM> and BIOS folders, sets only unset dirs, is idempotent', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'zgt-'));
  const a = makeTree(base, SYSTEMS, { ps2: { romsDir: 'X:\\mine' } });
  assert.ok(fs.statSync(path.join(base, 'Games', 'PS1')).isDirectory());
  assert.strictEqual(a.settings.ps2 && a.settings.ps2.romsDir, undefined, 'existing romsDir kept');
  assert.ok(a.settings.ps1 && a.settings.ps1.romsDir.endsWith('PS1'));
  const b = makeTree(base, SYSTEMS, {});
  assert.strictEqual(b.created.length, 0, 'second run creates nothing');
  assert.ok(!fs.existsSync(path.join(base, 'Games', 'GBA')) || SYSTEMS.find((s) => s.id === 'gba').optional !== true);
});
