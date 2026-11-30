// PlayStation-family consoles: the DS4 button with the same label must act as that button in game.
// RetroPad ids follow libretro (B bottom = Cross, A right = Circle, Y left = Square, X top = Triangle).
const test = require('node:test'); const assert = require('node:assert'); const fs = require('fs'); const path = require('path');
const PL = require('../main/pad-layout'); const PRESETS = require('../src/pad-presets');
const PS = ['ps1', 'ps2', 'ps3', 'psp'];
test('no swap layout is ever applied to PlayStation systems', () => { for (const s of PS) assert.ok(!PL.LAYOUT_SYSTEMS.includes(s), s); });
test('PS4 pad uses a driver that sees it, Xbox keeps the default', () => {
  assert.ok(PRESETS.retroarchJoypadDriver('ps4')); assert.ok(!PRESETS.retroarchJoypadDriver('xbox'));
});
const dir = process.env.ZG_RA_AUTOCONFIG || '/tmp/zt/ZamanGames-Windows-v1.0.24-test4/resources/Emulators/RetroArch/autoconfig';
const rd = (f) => Object.fromEntries(fs.readFileSync(f, 'utf8').split(/\r?\n/).map((l) => /^(\w+)\s*=\s*"(.*)"/.exec(l)).filter(Boolean).map((m) => [m[1], m[2]]));
test('bundled DS4 and Xbox autoconfig put Cross/Circle/Square/Triangle on the matching RetroPad buttons', { skip: !fs.existsSync(dir) }, () => {
  const ds4 = rd(path.join(dir, 'sdl2', 'PS4 Controller.cfg'));
  assert.deepStrictEqual([ds4.input_b_btn_label, ds4.input_a_btn_label, ds4.input_y_btn_label, ds4.input_x_btn_label], ['Cross', 'Circle', 'Square', 'Triangle']);
  const xb = rd(path.join(dir, 'sdl2', 'Xbox One Wireless Controller.cfg'));
  assert.deepStrictEqual([xb.input_b_btn_label, xb.input_a_btn_label, xb.input_y_btn_label, xb.input_x_btn_label], ['A', 'B', 'X', 'Y']);
});
