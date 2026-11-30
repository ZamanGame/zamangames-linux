const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const P = require('../main/ps3-config');
test('DS4 input seed: right handler, device and every pad key present', () => {
  const y = P.ds4InputYaml();
  assert.match(y, /Handler: DualShock 4/); assert.match(y, /Device: "DS4 Pad #1"/);
  for (const k of ['Cross', 'Circle', 'Square', 'Triangle', 'Start', 'Select', 'L1', 'R2', 'L3', 'Left Stick Left', 'Right Stick Up', 'Up']) assert.match(y, new RegExp('\\n    ' + k + ': '), k);
  assert.match(y, /Start: Options/); assert.match(y, /Select: Share/);
});
test('DS4 input seed writes only when no Default.yml exists', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ds4-')); const exe = path.join(root, 'rpcs3.exe');
  assert.ok(P.ensureDs4Input(exe).seeded);
  const f = path.join(root, 'config', 'input_configs', 'global', 'Default.yml');
  fs.writeFileSync(f, 'Player 1 Input:\n  Handler: Keyboard\n');
  assert.strictEqual(P.ensureDs4Input(exe).seeded, false);
  assert.match(fs.readFileSync(f, 'utf8'), /Keyboard/);
});
