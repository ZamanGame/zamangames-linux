const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const PL = require('../main/pad-layout');
function ra(extraCfg) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'zg-pl-'));
  fs.mkdirSync(path.join(d, 'info'));
  fs.writeFileSync(path.join(d, 'info', 'mgba_libretro.info'), 'display_name = "Nintendo - Game Boy Advance (mGBA)"\ncorename = "mGBA"\n');
  if (extraCfg) fs.writeFileSync(path.join(d, 'retroarch.cfg'), extraCfg);
  return { d, exe: path.join(d, 'retroarch.exe') };
}
const rmp = (d) => path.join(d, 'config', 'remaps', 'mGBA', 'mGBA.rmp');

test('names layout swaps A/B and X/Y for 4 players, position removes our file', () => {
  const { d, exe } = ra('input_remapping_directory = ":\\config\\remaps"\n');
  const r = PL.applyLayout(exe, 'mgba_libretro.dll', 'names');
  assert.ok(r.ok && r.changed);
  const t = fs.readFileSync(rmp(d), 'utf8');
  assert.match(t, /input_player1_btn_a = "0"/); assert.match(t, /input_player1_btn_b = "8"/);
  assert.match(t, /input_player1_btn_x = "1"/); assert.match(t, /input_player4_btn_y = "9"/);
  assert.equal(PL.applyLayout(exe, 'mgba_libretro.dll', 'names').changed, false, 'idempotent');
  const r2 = PL.applyLayout(exe, 'mgba_libretro.dll', 'position');
  assert.ok(r2.removed); assert.ok(!fs.existsSync(rmp(d)));
});
test('a remap file the user made is never touched', () => {
  const { d, exe } = ra();
  fs.mkdirSync(path.dirname(rmp(d)), { recursive: true });
  fs.writeFileSync(rmp(d), 'input_player1_btn_a = "5"\n');
  assert.equal(PL.applyLayout(exe, 'mgba_libretro.dll', 'names').reason, 'user-file');
  assert.equal(PL.applyLayout(exe, 'mgba_libretro.dll', 'position').changed, false);
  assert.equal(fs.readFileSync(rmp(d), 'utf8'), 'input_player1_btn_a = "5"\n');
});
test('unknown core, odd names and custom remap folder write nothing', () => {
  const { d, exe } = ra('input_remapping_directory = "D:\\\\my\\\\remaps"\n');
  assert.equal(PL.applyLayout(exe, 'mgba_libretro.dll', 'names').reason, 'custom-remap-dir');
  const b = ra();
  assert.equal(PL.applyLayout(b.exe, 'nope_libretro.dll', 'names').reason, 'no-core-name');
  assert.equal(PL.applyLayout(b.exe, '../x.dll', 'names').reason, 'no-core-name');
  assert.ok(!fs.existsSync(path.join(d, 'config')));
});
