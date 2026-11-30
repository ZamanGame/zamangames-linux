// PS3 controller polish (docs/PS3-1.4.5.md G4): a pad plays with zero setup.
// Xbox pads match the bundled xinput autoconfig profiles under RetroArch's default
// joypad driver; PlayStation pads get input_joypad_driver = "sdl2" seeded by
// main/pad-apply.js (family detection in src/pad-presets.js) and match the sdl2
// profiles. Nothing ever writes per-player binds globally, which would override
// autoconfigs (retroarch.default.cfg: explicit input_playerN_* binds take priority).
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');

const PACK = path.join(__dirname, '..', 'build', 'full-emulators', 'RetroArch', 'RetroArch-Win64');
const packHere = fs.existsSync(path.join(PACK, 'autoconfig'));

test('bundled autoconfig profiles parse for Xbox and PlayStation pads', { skip: !packHere }, () => {
  const ac = path.join(PACK, 'autoconfig');
  const read = (d, f) => fs.readFileSync(path.join(ac, d, f), 'utf8');
  const xboxFile = fs.readdirSync(path.join(ac, 'xinput')).find((f) => /Xbox (One|360|Series)/.test(f));
  assert.ok(xboxFile, 'an Xbox profile ships in xinput/');
  const xbox = read('xinput', xboxFile);
  assert.ok(/input_driver = "xinput"/.test(xbox), xboxFile + ' matches the xinput driver');
  assert.ok(/input_vendor_id = "\d+"/.test(xbox) && /input_product_id = "\d+"/.test(xbox), xboxFile + ' carries USB ids');
  for (const f of ['PS4 Controller.cfg', 'PS5 Controller.cfg']) {
    const txt = read('sdl2', f);
    assert.ok(/input_driver = "sdl2"/.test(txt), f + ' matches the sdl2 driver pad-apply seeds');
    assert.ok(/input_vendor_id = "\d+"/.test(txt) && /input_product_id = "\d+"/.test(txt), f + ' carries USB ids');
  }
  assert.ok(fs.readdirSync(path.join(ac, 'dinput')).length > 0, 'dinput fallback profiles ship');
  assert.ok(fs.readdirSync(path.join(ac, 'hid')).length > 0, 'hid profiles ship');
});

test('the shipped retroarch defaults keep pad autodetect on and autoconfig dir untouched', { skip: !packHere }, () => {
  const def = fs.readFileSync(path.join(PACK, 'retroarch.default.cfg'), 'utf8');
  // Only commented defaults: no active line disables autodetect or relocates the
  // autoconfig dir, so RetroArch's built-in default (:\autoconfig, next to the exe) applies.
  const active = def.split(/\r?\n/).filter((l) => l && !l.startsWith('#'));
  assert.ok(!active.some((l) => /^input_autodetect_enable\s*=\s*false/.test(l)), 'autodetect stays on');
  assert.ok(!active.some((l) => /^joypad_autoconfig_dir\s*=/.test(l)), 'autoconfig dir keeps the default');
});

test('no code writes per-player RetroArch input binds that would override autoconfigs', () => {
  const root = path.join(__dirname, '..');
  const files = [];
  for (const d of ['main', 'src']) for (const f of fs.readdirSync(path.join(root, d))) if (f.endsWith('.js')) files.push(path.join(d, f));
  for (const f of files) {
    const src = fs.readFileSync(path.join(root, f), 'utf8');
    assert.ok(!/input_player\d+_\w+_(btn|axis)/.test(src), f + ' writes per-player binds');
  }
});
