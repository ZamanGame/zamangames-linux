// Gamepad auto-detect + per-emulator presets (src/pad-presets.js + main/pad-apply.js):
// pad family detection from Gamepad.id, RPCS3 handler profile seeded once, RetroArch
// joypad driver seeded add-only, and Xenia's portable/Documents config resolution.
const test = require('node:test'); const assert = require('node:assert'); const fs = require('fs'); const os = require('os'); const path = require('path');
const PRESETS = require('../src/pad-presets');
const padApply = require('../main/pad-apply');
const { mergeIni, seedDirFor } = require('../main/graphics-apply');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'zg-pads-'));

test('pad family detection from real Gamepad.id strings', () => {
  assert.equal(padApply.familyForPadId('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)'), 'ps5');
  assert.equal(padApply.familyForPadId('Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)'), 'ps4');
  assert.equal(padApply.familyForPadId('PLAYSTATION(R)3 Controller (STANDARD GAMEPAD Vendor: 054c Product: 0268)'), 'ps3');
  assert.equal(padApply.familyForPadId('Xbox 360 Controller (XInput STANDARD GAMEPAD Vendor: 045e Product: 028e)'), 'xbox');
  assert.equal(padApply.familyForPadId('Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)'), 'nintendo');
  assert.equal(padApply.familyForPadId('Some Random USB Joystick'), 'generic');
  assert.equal(padApply.familyForPadId(''), 'generic');
});

test('RPCS3 handler per family and the minimal profile text', () => {
  assert.equal(PRESETS.buildRpcs3DefaultYml('ps4'), 'Player 1 Input:\n  Handler: DualShock 4\n');
  assert.equal(PRESETS.buildRpcs3DefaultYml('ps5'), 'Player 1 Input:\n  Handler: DualSense\n');
  assert.equal(PRESETS.buildRpcs3DefaultYml('xbox'), 'Player 1 Input:\n  Handler: XInput\n');
  assert.equal(PRESETS.buildRpcs3DefaultYml('nintendo'), 'Player 1 Input:\n  Handler: SDL\n');
  assert.equal(PRESETS.buildRpcs3DefaultYml('whatever'), 'Player 1 Input:\n  Handler: SDL\n');
});

test('RetroArch joypad driver: only non-Xbox families move to sdl2', () => {
  assert.equal(PRESETS.retroarchJoypadDriver('xbox'), null);
  for (const f of ['ps3', 'ps4', 'ps5', 'nintendo', 'generic']) assert.equal(PRESETS.retroarchJoypadDriver(f), 'sdl2', f);
});

test('mergeIni addOnly: existing keys are preserved, missing keys are inserted', () => {
  const t = 'input_joypad_driver = "xinput"\nvideo_fullscreen = "true"\n';
  const out = mergeIni(t, null, { input_joypad_driver: 'sdl2' }, true, { addOnly: true });
  assert.strictEqual(out, t, 'user value must win');
  const out2 = mergeIni('video_fullscreen = "true"\n', null, { input_joypad_driver: 'sdl2' }, true, { addOnly: true });
  assert.ok(out2.includes('input_joypad_driver = "sdl2"'), out2);
  // default behaviour unchanged: without addOnly the key is replaced
  assert.ok(mergeIni(t, null, { input_joypad_driver: 'sdl2' }, true).includes('"sdl2"'));
});

test('seedRpcs3 writes the profile once and never overwrites a configured one', () => {
  const d = tmp(); const exe = path.join(d, 'rpcs3.exe'); fs.writeFileSync(exe, 'x');
  const r = padApply.seedRpcs3(exe, 'ps4');
  assert.ok(r.ok && r.changed, JSON.stringify(r));
  const yml = path.join(d, 'input_configs', 'global', 'Default.yml');
  assert.strictEqual(fs.readFileSync(yml, 'utf8'), 'Player 1 Input:\n  Handler: DualShock 4\n');
  fs.writeFileSync(yml, 'Player 1 Input:\n  Handler: XInput\n  Device: My Pad\n'); // user's own config
  const r2 = padApply.seedRpcs3(exe, 'ps5');
  assert.ok(r2.ok && !r2.changed);
  assert.ok(fs.readFileSync(yml, 'utf8').includes('My Pad'), 'user config untouched');
});

test("seedRpcs3 replaces RPCS3's untouched keyboard-only Player 1 default", () => {
  const d = tmp(); const exe = path.join(d, 'rpcs3.exe'); fs.writeFileSync(exe, 'x');
  const yml = path.join(d, 'input_configs', 'global', 'Default.yml');
  fs.mkdirSync(path.dirname(yml), { recursive: true });
  fs.writeFileSync(yml, 'Player 1 Input:\n  Handler: Keyboard\nPlayer 2 Input:\n  Handler: Null\n');
  const r = padApply.seedRpcs3(exe, 'ps4');
  assert.ok(r.ok && r.changed && r.replacedKeyboardDefault, JSON.stringify(r));
  assert.strictEqual(fs.readFileSync(yml, 'utf8'), 'Player 1 Input:\n  Handler: DualShock 4\n');
});

test('seedRpcs3 keeps a keyboard Player 1 when another player was configured', () => {
  const d = tmp(); const exe = path.join(d, 'rpcs3.exe'); fs.writeFileSync(exe, 'x');
  const yml = path.join(d, 'input_configs', 'global', 'Default.yml');
  fs.mkdirSync(path.dirname(yml), { recursive: true });
  fs.writeFileSync(yml, 'Player 1 Input:\n  Handler: Keyboard\nPlayer 2 Input:\n  Handler: DualShock 4\n');
  const r = padApply.seedRpcs3(exe, 'ps4');
  assert.ok(r.ok && !r.changed, 'someone configured a pad: nothing is touched');
});

test('seedRetroarch: add-only sdl2 + autodetect for PS pads, autodetect-only for Xbox', () => {
  const d = tmp(); const exe = path.join(d, 'retroarch.exe'); fs.writeFileSync(exe, 'x');
  fs.writeFileSync(path.join(d, 'retroarch.cfg'), 'video_fullscreen = "false"\n');
  const r = padApply.seedRetroarch(exe, 'ps4', false);
  assert.ok(r.ok && r.changed, JSON.stringify(r));
  const cfg1 = fs.readFileSync(path.join(d, 'retroarch.cfg'), 'utf8');
  assert.ok(cfg1.includes('input_joypad_driver = "sdl2"'));
  assert.ok(cfg1.includes('input_autodetect_enable = "true"'));
  // Xbox keeps the correct default driver; an existing cfg still gains autodetect for multi-pad
  const d2 = tmp(); const exe2 = path.join(d2, 'retroarch.exe'); fs.writeFileSync(exe2, 'x');
  fs.writeFileSync(path.join(d2, 'retroarch.cfg'), 'video_fullscreen = "false"\n');
  const r2 = padApply.seedRetroarch(exe2, 'xbox', false);
  assert.ok(r2.ok && r2.changed && r2.driver === null, JSON.stringify(r2));
  const cfg2 = fs.readFileSync(path.join(d2, 'retroarch.cfg'), 'utf8');
  assert.ok(cfg2.includes('input_autodetect_enable = "true"'));
  assert.ok(!cfg2.includes('input_joypad_driver'));
  assert.ok(!padApply.seedRetroarch(exe2, 'xbox', false).changed); // second run is a no-op
  // an existing driver choice (user set dinput) is never touched
  fs.writeFileSync(path.join(d, 'retroarch.cfg'), 'input_joypad_driver = "dinput"\n');
  const r3 = padApply.seedRetroarch(exe, 'ps4', false);
  const cfg3 = fs.readFileSync(path.join(d, 'retroarch.cfg'), 'utf8');
  assert.ok(cfg3.includes('"dinput"'));
  assert.ok(!cfg3.includes('"sdl2"'));
  // never pins per-port pad indices (hot-plug unsafe)
  assert.ok(!cfg1.includes('input_player1_joypad_index'));
});

test('seedDirFor: Xenia follows portable.txt, else Documents\\Xenia', () => {
  const d = tmp(); const exe = path.join(d, 'xenia.exe'); fs.writeFileSync(exe, 'x');
  const r = { seedDir: '', portableMarker: 'portable.txt', documentsSubdir: 'Xenia' };
  const home = os.homedir();
  assert.strictEqual(seedDirFor(exe, r), path.join(home, 'Documents', 'Xenia'));
  fs.writeFileSync(path.join(d, 'portable.txt'), '');
  assert.strictEqual(seedDirFor(exe, r), d);
  // emulators without the marker keep their exe-relative layout
  assert.strictEqual(seedDirFor(exe, { seedDir: 'inis' }), path.join(d, 'inis'));
});

test('applyPadPresets covers installed emulators only and returns outcomes', () => {
  const d = tmp(); const exe = path.join(d, 'rpcs3.exe'); fs.writeFileSync(exe, 'x');
  const out = padApply.applyPadPresets('ps5', { rpcs3: exe }, { seed: true });
  assert.ok(out.rpcs3 && out.rpcs3.changed);
  assert.ok(!out.retroarch, 'no retroarch exe, no entry');
  const out2 = padApply.applyPadPresets('bogus-family', { rpcs3: exe });
  assert.ok(out2.rpcs3, 'unknown family falls back to generic without throwing');
});

// --- melonDS per-model bindings (src/gc-db.js + main/pad-apply.js seedMelonds) ---
const GCDB = require('../src/gc-db');
const DBTEXT = fs.readFileSync(path.join(__dirname, '..', 'third-party', 'sdl-gamecontrollerdb', 'gamecontrollerdb.txt'), 'utf8');

test('gc-db: vendor/product extracted and db entry found for the big pad families', () => {
  assert.deepStrictEqual(GCDB.padVidPid('Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)'), { vid: '054c', pid: '09cc' });
  assert.equal(GCDB.padVidPid('no ids here'), null);
  for (const [name, id] of Object.entries({
    ds4: 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)',
    dualsense: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)',
    x360: 'Xbox 360 Controller (XInput STANDARD GAMEPAD Vendor: 045e Product: 028e)',
    switchpro: 'Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)',
  })) assert.ok(GCDB.findMapping(DBTEXT, id), name);
});

test('gc-db: melonDS values follow the pad model and the DS face layout', () => {
  const ds4 = GCDB.melondsBindings(DBTEXT, 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)');
  assert.deepStrictEqual(ds4, { A: 2, B: 1, X: 3, Y: 0, L: 4, R: 5, Select: 8, Start: 9, Up: 0x101, Down: 0x104, Left: 0x108, Right: 0x102 });
  const x360 = GCDB.melondsBindings(DBTEXT, 'Xbox 360 Controller (XInput STANDARD GAMEPAD Vendor: 045e Product: 028e)');
  assert.equal(x360.B, 0, 'xbox bottom button (a:b0) is DS B');
  assert.equal(x360.A, 1, 'xbox right button (b:b1) is DS A');
  assert.equal(GCDB.melondsBindings(DBTEXT, 'Totally Unknown Pad'), null);
  assert.equal(GCDB.melondsBindings(DBTEXT, ''), null);
});

test('seedMelonds writes [Joystick] add-only, honors a portable dir, skips unknown pads', () => {
  const d = tmp(); const exe = path.join(d, 'melonDS.exe'); fs.writeFileSync(exe, 'x');
  const id = 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)';
  const r = padApply.seedMelonds(exe, id);
  assert.ok(r.ok && r.changed, JSON.stringify(r));
  const cfg = fs.readFileSync(path.join(d, 'melonDS.toml'), 'utf8');
  assert.ok(cfg.includes('[Joystick]') && cfg.includes('A = 2') && cfg.includes('Up = 257'), cfg);
  const r2 = padApply.seedMelonds(exe, id);
  assert.ok(r2.ok && !r2.changed, 'second run is a no-op');
  // user's own choice wins
  fs.writeFileSync(path.join(d, 'melonDS.toml'), '[Joystick]\nA = 9\n');
  const r3 = padApply.seedMelonds(exe, id);
  assert.ok(fs.readFileSync(path.join(d, 'melonDS.toml'), 'utf8').includes('A = 9'));
  // portable subfolder takes the config instead
  fs.mkdirSync(path.join(d, 'portable'));
  const r4 = padApply.seedMelonds(exe, id);
  assert.ok(r4.file.endsWith(path.join('portable', 'melonDS.toml')), r4.file);
  // unknown pad: nothing written
  fs.rmSync(path.join(d, 'portable'), { recursive: true });
  fs.rmSync(path.join(d, 'melonDS.toml'));
  const r5 = padApply.seedMelonds(exe, 'Totally Unknown Pad');
  assert.ok(r5.ok && !r5.changed && r5.reason === 'pad_unknown_to_db');
  assert.ok(!fs.existsSync(path.join(d, 'melonDS.toml')));
});

// --- Emulator UI language seeding (main/lang-apply.js) ---
const langApply = require('../main/lang-apply');

test('lang-apply seeds Arabic add-only and only when the app is Arabic', () => {
  const d = tmp();
  // PCSX2: fresh install, no config -> inis/PCSX2.ini seeded with [UI] Language
  const pcsx2 = path.join(d, 'pcsx2-qt.exe'); fs.writeFileSync(pcsx2, 'x');
  const r = langApply.applyLangPreset('pcsx2', pcsx2, 'ar');
  assert.ok(r.ok && r.changed && r.seeded, JSON.stringify(r));
  const ini = fs.readFileSync(path.join(d, 'inis', 'PCSX2.ini'), 'utf8');
  assert.ok(ini.includes('[UI]') && ini.includes('Language = ar-SA'), ini);
  // add-only: a user's English choice is never touched
  fs.writeFileSync(path.join(d, 'inis', 'PCSX2.ini'), '[UI]\nLanguage = en-US\n');
  const r2 = langApply.applyLangPreset('pcsx2', pcsx2, 'ar');
  assert.ok(r2.ok && !r2.changed);
  assert.ok(fs.readFileSync(path.join(d, 'inis', 'PCSX2.ini'), 'utf8').includes('en-US'));
  // app in English: nothing written anywhere
  fs.rmSync(path.join(d, 'inis'), { recursive: true, force: true });
  const r3 = langApply.applyLangPreset('pcsx2', pcsx2, 'en');
  assert.ok(r3.ok && !r3.changed && r3.reason === 'app_not_arabic');
  assert.ok(!fs.existsSync(path.join(d, 'inis')));
});

test('lang-apply covers PPSSPP with its own layout; RetroArch is deliberately not seeded', () => {
  const d = tmp();
  const ppsspp = path.join(d, 'PPSSPPWindows64.exe'); fs.writeFileSync(ppsspp, 'x');
  const r = langApply.applyLangPreset('ppsspp', ppsspp, 'ar');
  assert.ok(r.ok && r.changed);
  assert.ok(fs.readFileSync(path.join(d, 'memstick', 'PSP', 'SYSTEM', 'ppsspp.ini'), 'utf8').includes('Language = ar_AE'));
  // RetroArch: no Arabic seeding here - its menu language is forced to English in
  // ensureStealthConfig (garbled Arabic glyphs, owner decision 2026-11-28)
  const ra = path.join(d, 'retroarch.exe'); fs.writeFileSync(ra, 'x');
  assert.deepStrictEqual(langApply.applyLangPreset('retroarch', ra, 'ar').reason, 'unsupported');
  assert.ok(!fs.existsSync(path.join(d, 'retroarch.cfg')), 'lang-apply never writes retroarch.cfg');
  // unsupported emulators are a clean no-op
  assert.deepStrictEqual(langApply.applyLangPreset('xenia', ra, 'ar').reason, 'unsupported');
});
