const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { ensureStealthConfig, RETROARCH_STEALTH_CFG } = require('../main/emulators');

function fakeRa() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zg-stealth-'));
  const exe = path.join(dir, 'retroarch.exe'); fs.writeFileSync(exe, '');
  return { dir, exe };
}

test('stealth: every key lands on a fresh retroarch.cfg', () => {
  const { dir, exe } = fakeRa();
  assert.equal(ensureStealthConfig(exe, { env: {} }), true);
  const txt = fs.readFileSync(path.join(dir, 'retroarch.cfg'), 'utf8');
  for (const [k, tuned] of RETROARCH_STEALTH_CFG) assert.ok(txt.includes(k + ' = "' + tuned + '"'), k);
});

test('stealth: RetroArch defaults are replaced, user edits win', () => {
  const { dir, exe } = fakeRa();
  fs.writeFileSync(path.join(dir, 'retroarch.cfg'),
    'menu_enable_widgets = "true"\nrgui_show_start_screen = "false"\n');
  ensureStealthConfig(exe, { env: {} });
  const txt = fs.readFileSync(path.join(dir, 'retroarch.cfg'), 'utf8');
  assert.ok(txt.includes('menu_enable_widgets = "false"'), 'default replaced');
  const keep = txt.match(/rgui_show_start_screen = "([^"]*)"/); assert.equal(keep[1], 'false', 'his own choice kept');
});

test('stealth: menu language is forced to English, always (owner decision 2026-11-28)', () => {
  const { dir, exe } = fakeRa();
  const cfgp = path.join(dir, 'retroarch.cfg');
  // fresh config: the key lands, so OS-locale auto-detect never applies
  ensureStealthConfig(exe, { env: {} });
  assert.ok(fs.readFileSync(cfgp, 'utf8').includes('user_language = "0"'), 'seeded on fresh cfg');
  // a previously seeded Arabic value is overwritten
  fs.writeFileSync(cfgp, 'user_language = "16"\nvideo_fullscreen = "true"\n');
  ensureStealthConfig(exe, { env: {} });
  let txt = fs.readFileSync(cfgp, 'utf8');
  assert.ok(txt.includes('user_language = "0"') && !txt.includes('"16"'), 'Arabic seed overwritten');
  assert.ok(txt.includes('video_fullscreen = "true"'), 'other keys untouched');
  // a deliberate user edit cannot revert it either: forced on every launch
  fs.writeFileSync(cfgp, 'user_language = "5"\n');
  ensureStealthConfig(exe, { env: {} });
  txt = fs.readFileSync(cfgp, 'utf8');
  assert.ok(txt.includes('user_language = "0"'), 'user edit overridden by design');
});

test('stealth: the launcher applies it for retroarch launches and hides the console window', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'main', 'launcher.js'), 'utf8');
  assert.ok(/eff\.emulator === 'retroarch'\) emu\.ensureStealthConfig/.test(src.replace(/\n/g, ' ')), 'stealth applied');
  assert.ok(!src.includes('windowsHide: false'), 'console window hidden on every launch');
});
