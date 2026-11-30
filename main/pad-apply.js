// Applies gamepad presets (src/pad-presets.js, citations in docs/CONTROLLERS.md) to
// emulator configs so a connected pad plays with no manual setup. Safety rules mirror
// graphics-apply: only seeds what the emulator's defaults leave dead, NEVER overwrites
// an existing input config or a key the user set, and never throws into the launch path.
const fs = require('fs');
const path = require('path');
const PP = require('../src/ui/pad-profiles');
const PRESETS = require('../src/pad-presets');
const GCDB = require('../src/gc-db');
const { findConfig, mergeIni } = require('./graphics-apply');

// Gamepad API id string -> pad family (xbox / ps3 / ps4 / ps5 / nintendo / generic).
function familyForPadId(idString) {
  const profile = PP.findProfile(idString);
  return PRESETS.familyForProfileId(profile && profile.id);
}

// RPCS3: fresh installs give Player 1 the keyboard; a pad does nothing until the user
// opens Gamepad Settings (see src/pad-presets.js for the citation). Seed the global
// input profile with the right handler. A file whose Player 1 is still the Keyboard
// handler is the untouched factory default and gets replaced; a user who configured
// any real pad keeps his config, byte for byte.
function seedRpcs3(exe, family) {
  try {
    const yml = path.join(path.dirname(exe), 'input_configs', 'global', 'Default.yml');
    const hadFile = fs.existsSync(yml);
    if (hadFile) {
      const cur = fs.readFileSync(yml, 'utf8');
      const p1 = cur.split(/\r?\nPlayer [2-7] Input:/)[0];
      const anyPad = /Handler:\s*(?!Keyboard\b|Null\b)(XInput|MMJoystick|SDL|DualShock|DualSense|evdev)/.test(cur);
      if (!/Handler:\s*Keyboard/.test(p1) || anyPad) return { ok: true, changed: false, reason: 'exists' };
    }
    fs.mkdirSync(path.dirname(yml), { recursive: true });
    require('./lib/atomic-write').writeFileAtomic(yml, PRESETS.buildRpcs3DefaultYml(family));
    return { ok: true, changed: true, file: yml, handler: PRESETS.RPCS3_HANDLER[family] || PRESETS.RPCS3_HANDLER.generic, replacedKeyboardDefault: hadFile };
  } catch (e) { return { ok: false, reason: 'error', message: String(e && e.message || e) }; }
}

// RetroArch on Windows defaults to the XInput joypad driver, which never sees a
// PlayStation/Switch/generic pad. Seed input_joypad_driver = "sdl2" for those families,
// add-only: if the key is already in retroarch.cfg (user or RetroArch itself), leave it.
// Multi-pad: also seed input_autodetect_enable = "true" (the RetroArch default, verified
// in the official retroarch.cfg) for every family, so extra pads map themselves on
// plug-in. Per-port input_playerN_joypad_index keys are NEVER written: they pin pads to
// Windows enumeration order, which changes on replug - autoconfig is the hot-plug-safe
// assignment. For Xbox pads (driver already correct) only an existing cfg is touched.
function seedRetroarch(exe, family, seed) {
  const driver = PRESETS.retroarchJoypadDriver(family);
  try {
    let cfg = findConfig(exe, 'retroarch.cfg');
    if (!cfg && seed && driver) {
      cfg = path.join(path.dirname(exe), 'retroarch.cfg');
      fs.writeFileSync(cfg, '');
    }
    if (!cfg) return { ok: false, reason: 'config_not_found' };
    const keys = { input_autodetect_enable: 'true' };
    if (driver) keys.input_joypad_driver = driver;
    const old = fs.readFileSync(cfg, 'utf8');
    const out = mergeIni(old, null, keys, true, { addOnly: true });
    if (out === old) return { ok: true, changed: false, file: cfg, reason: driver ? 'exists' : 'xbox_default_ok' };
    require('./lib/atomic-write').writeFileAtomic(cfg, out);
    return { ok: true, changed: true, file: cfg, driver: driver || null };
  } catch (e) { return { ok: false, reason: 'error', message: String(e && e.message || e) }; }
}

// melonDS: all Joystick.* bindings default to unmapped (qt_sdl/Config.cpp), and melonDS
// reads raw SDL button indexes, so the correct binding depends on the pad MODEL. The
// bundled SDL_GameControllerDB gives the raw indexes for the pad's standard layout;
// src/gc-db.js translates them into melonDS values. Config file: melonDS.toml next to
// the exe (official Windows builds are PORTABLE - qt_sdl/CMakeLists.txt option PORTABLE
// ON), or inside a 'portable' subfolder when the user made one (qt_sdl/main.cpp
// pathInit). Add-only as everywhere here; a pad with no db entry or an axis-mapped input
// seeds nothing (never write a guess).
function seedMelonds(exe, padId) {
  try {
    const exeDir = path.dirname(exe);
    const db = fs.readFileSync(path.join(__dirname, '..', 'third-party', 'sdl-gamecontrollerdb', 'gamecontrollerdb.txt'), 'utf8');
    const bindings = GCDB.melondsBindings(db, padId);
    if (!bindings) return { ok: true, changed: false, reason: 'pad_unknown_to_db' };
    const portableDir = path.join(exeDir, 'portable');
    const cfg = path.join(fs.existsSync(portableDir) ? portableDir : exeDir, 'melonDS.toml');
    const old = fs.existsSync(cfg) ? fs.readFileSync(cfg, 'utf8') : '';
    const out = mergeIni(old, 'Joystick', bindings, false, { addOnly: true });
    if (out === old) return { ok: true, changed: false, file: cfg, reason: 'exists' };
    require('./lib/atomic-write').writeFileAtomic(cfg, out);
    return { ok: true, changed: true, file: cfg };
  } catch (e) { return { ok: false, reason: 'error', message: String(e && e.message || e) }; }
}

// exeByEmu: { rpcs3: 'C:\\...\\rpcs3.exe', ... } for the emulators that are installed.
// opts.padId: the Gamepad API id string, needed for melonDS' per-model bindings.
// Returns per-emulator outcomes; missing emulators are simply absent from the result.
function applyPadPresets(family, exeByEmu, opts = {}) {
  const out = {};
  if (!PRESETS.FAMILIES.includes(family)) family = 'generic';
  if (exeByEmu && exeByEmu.rpcs3) out.rpcs3 = seedRpcs3(exeByEmu.rpcs3, family);
  if (exeByEmu && exeByEmu.retroarch) out.retroarch = seedRetroarch(exeByEmu.retroarch, family, opts.seed);
  if (exeByEmu && exeByEmu.melonds && opts.padId) out.melonds = seedMelonds(exeByEmu.melonds, opts.padId);
  return out;
}

module.exports = { familyForPadId, seedRpcs3, seedRetroarch, seedMelonds, applyPadPresets };
