// OWNER: C-pads. Per-emulator gamepad presets: given the detected pad family, which
// emulator config gets seeded so a connected pad plays with NO manual setup.
// Pure module (no Electron, no fs): main/pad-apply.js does the file work, the renderer
// reports pad ids (src/ui/pad-setup.js), and tests run it under plain node.
//
// Only seeds where the emulator's own defaults leave a pad dead, and only with keys
// verified in upstream source (docs/CONTROLLERS.md has the full citations):
// - RPCS3: a fresh install assigns Player 1 to the KEYBOARD; a gamepad does nothing
//   until the user opens Gamepad Settings (Emu/Io/pad_config.cpp cfg_input::load:
//   "Input configuration empty. Adding default keyboard pad handler"). Writing a
//   one-line input profile selecting the right handler is enough: each handler's
//   init_config fills the correct button mapping itself (Input/ds4_pad_handler.cpp).
// - RetroArch on Windows: the default joypad driver is XInput (configuration.c
//   JOYPAD_DEFAULT_DRIVER), which never sees a PlayStation/Switch/generic pad.
//   Switching it to "sdl2" makes those pads work via SDL's built-in mappings and the
//   autoconfig profiles bundled with the official package; autodetect is on by default
//   (config.def.h DEFAULT_INPUT_AUTODETECT_ENABLE true). Xbox pads stay on XInput.
//
// Verified to work out of the box (nothing seeded): PCSX2 (SDL source on by default,
// Input/InputManager.cpp GetInputSourceDefaultEnabled), DuckStation (default port 1
// AnalogController + SDL source, core/settings.h), PPSSPP (bundled gamecontrollerdb.txt,
// SDL/SDLJoystick.cpp), Flycast (bundled gamecontrollerdb.txt, core/sdl/sdl.cpp),
// Xenia (hid = "any" creates ALL drivers - XInput and SDL - app/xenia_main.cc
// Factory::CreateAll; an SDL-served PS pad is picked up when XInput finds nothing,
// hid/input_system.cc).
'use strict';
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root && typeof root === 'object') root.ZGPadPresets = api;
}(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this), function () {

  // Pad families the presets distinguish. Profile ids come from src/ui/pad-profiles.js.
  const FAMILIES = ['xbox', 'ps3', 'ps4', 'ps5', 'nintendo', 'generic'];

  const PROFILE_TO_FAMILY = {
    dualsense: 'ps5',
    dualshock4: 'ps4',
    dualshock3: 'ps3',
    playstation: 'generic', // unknown Sony model: the generic SDL path is the safe choice
    xbox360: 'xbox', xboxone: 'xbox', xboxseries: 'xbox', xbox: 'xbox',
    switchpro: 'nintendo', nintendo: 'nintendo',
    generic: 'generic', db: 'generic',
  };
  function familyForProfileId(profileId) { return PROFILE_TO_FAMILY[profileId] || 'generic'; }

  // RPCS3 pad handler enum strings (Emu/Io/pad_config_types.cpp fmt_class_string<pad_handler>).
  // SDL is the fallback that maps any pad SDL recognizes; XInput only sees Xbox pads.
  const RPCS3_HANDLER = {
    xbox: 'XInput',
    ps3: 'DualShock 3',
    ps4: 'DualShock 4',
    ps5: 'DualSense',
    nintendo: 'SDL',
    generic: 'SDL',
  };

  // Minimal global input profile. Only the handler is set: device defaults to the handler
  // name (RPCS3's auto-select convention, Emu/Io/pad_config.h cfg_player::device) and the
  // handler's init_config supplies the correct default button mapping at runtime.
  function buildRpcs3DefaultYml(family) {
    const handler = RPCS3_HANDLER[family] || RPCS3_HANDLER.generic;
    return 'Player 1 Input:\n  Handler: ' + handler + '\n';
  }

  // RetroArch: which joypad driver to seed for this family, or null to leave the file
  // alone (Xbox pads are best on the Windows-default XInput driver).
  function retroarchJoypadDriver(family) { return family === 'xbox' ? null : 'sdl2'; }

  // Emulators this feature seeds today, and why the rest need nothing or wait.
  // melonDS: every Joystick.* binding defaults to unmapped (qt_sdl/Config.cpp) and it
  // reads raw SDL button indexes, so we translate the connected pad's SDL_GameControllerDB
  // entry (bundled, data/gamecontrollerdb.txt) into correct per-model bindings.
  const SEEDED = ['rpcs3', 'retroarch', 'melonds'];
  const VERIFIED_AUTO = ['pcsx2', 'duckstation', 'ppsspp', 'flycast', 'xenia', 'mgba', 'stella'];
  // Not yet verified in upstream source; never touched until they are.
  const PENDING_AUDIT = ['azahar', 'eden', 'desmume', 'play'];

  const SOURCES = [
    'https://raw.githubusercontent.com/RPCS3/rpcs3/master/rpcs3/Emu/Io/pad_config.cpp',
    'https://raw.githubusercontent.com/RPCS3/rpcs3/master/rpcs3/Emu/Io/pad_config.h',
    'https://raw.githubusercontent.com/RPCS3/rpcs3/master/rpcs3/Emu/Io/pad_config_types.cpp',
    'https://raw.githubusercontent.com/RPCS3/rpcs3/master/rpcs3/Input/ds4_pad_handler.cpp',
    'https://raw.githubusercontent.com/RPCS3/rpcs3/master/rpcs3/Emu/system_utils.cpp',
    'https://raw.githubusercontent.com/libretro/RetroArch/master/configuration.c',
    'https://raw.githubusercontent.com/libretro/RetroArch/master/config.def.h',
    'https://raw.githubusercontent.com/PCSX2/pcsx2/master/pcsx2/Input/InputManager.cpp',
    'https://raw.githubusercontent.com/stenzek/duckstation/master/src/core/settings.h',
    'https://raw.githubusercontent.com/hrydgard/ppsspp/master/SDL/SDLJoystick.cpp',
    'https://raw.githubusercontent.com/flyinghead/flycast/master/core/sdl/sdl.cpp',
    'https://raw.githubusercontent.com/xenia-project/xenia/master/src/xenia/app/xenia_main.cc',
    'https://raw.githubusercontent.com/xenia-project/xenia/master/src/xenia/hid/input_system.cc',
    'https://raw.githubusercontent.com/melonDS-emu/melonDS/master/src/frontend/qt_sdl/Config.cpp',
    'https://raw.githubusercontent.com/melonDS-emu/melonDS/master/src/frontend/qt_sdl/EmuInstanceInput.cpp',
    'https://raw.githubusercontent.com/melonDS-emu/melonDS/master/src/frontend/qt_sdl/main.cpp',
    'https://raw.githubusercontent.com/mGBA-emu/mgba/master/src/platform/sdl/sdl-events.c',
    'https://stella-emu.github.io/faq.html',
    'https://raw.githubusercontent.com/mdqinc/SDL_GameControllerDB/master/gamecontrollerdb.txt',
  ];

  return { FAMILIES, PROFILE_TO_FAMILY, familyForProfileId, RPCS3_HANDLER, buildRpcs3DefaultYml, retroarchJoypadDriver, SEEDED, VERIFIED_AUTO, PENDING_AUDIT, SOURCES };
}));
