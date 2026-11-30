// OWNER: C-pads. SDL_GameControllerDB lookup (data/gamecontrollerdb.txt, zlib license,
// github.com/mdqinc/SDL_GameControllerDB) and translation of a pad's standard mapping
// into melonDS Joystick binding values. Pure module, no fs: main/pad-apply.js reads the
// db file and the melonDS config; tests run this under plain node.
//
// Why: melonDS reads RAW SDL joystick button indexes (qt_sdl/EmuInstanceInput.cpp
// joystickButtonDown -> SDL_JoystickGetButton), so a fixed "standard" binding table is
// wrong for many pads. The db maps each pad model's SDL GUID onto the standard
// gamecontroller layout, which lets us recover the correct raw indexes for the pad the
// user actually plugged in. The Gamepad API id carries the USB vendor/product
// ("... Vendor: 054c Product: 09cc") and the db GUID embeds the same vendor/product
// little-endian at hex chars 8-15 (SDL_JoystickGetGUID: bus, crc, vid, pid, version).
'use strict';
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root && typeof root === 'object') root.ZGGcDb = api;
}(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this), function () {

  function padVidPid(idString) {
    const m = /Vendor:\s*([0-9a-f]{4})[\s\S]*?Product:\s*([0-9a-f]{4})/i.exec(String(idString || ''));
    return m ? { vid: m[1].toLowerCase(), pid: m[2].toLowerCase() } : null;
  }

  function le(hex4) { return hex4.slice(2, 4) + hex4.slice(0, 2); }

  // First Windows-platform db entry whose GUID matches the pad's vendor/product.
  function findMapping(dbText, idString) {
    const vp = padVidPid(idString);
    if (!vp) return null;
    const key = le(vp.vid) + le(vp.pid);
    for (const line of String(dbText || '').split(/\r?\n/)) {
      if (!line || line[0] === '#') continue;
      const guid = line.slice(0, line.indexOf(','));
      // Vendor is always at chars 8-11; product sits at 12-15 on Bluetooth GUIDs and at
      // 16-19 on USB GUIDs (USB carries an extra zero word: ...4c05 0000 cc09...).
      if (guid.length < 20 || guid.slice(8, 12) !== key.slice(0, 4)) continue;
      if (guid.slice(12, 16) !== key.slice(4) && guid.slice(16, 20) !== key.slice(4)) continue;
      if (!/platform:Windows/i.test(line)) continue;
      return line;
    }
    return null;
  }

  // "a:b2,b:b1,dpup:h0.1,lefttrigger:a2,..." -> { a: 'b2', ... }
  function parseFields(mappingLine) {
    const out = {};
    const parts = String(mappingLine || '').split(',');
    for (const part of parts.slice(2)) {
      const i = part.indexOf(':');
      if (i > 0) out[part.slice(0, i)] = part.slice(i + 1);
    }
    return out;
  }

  // melonDS binding value (EmuInstanceInput.cpp joystickButtonDown):
  //   button bN  -> N
  //   hat hN.D   -> 0x100 | (N<<4) | D   (D: 1 up, 2 right, 4 down, 8 left)
  //   -1         -> unmapped
  // Axis-mapped inputs return null: a DS button needs a digital source, and guessing an
  // axis direction is worse than leaving the key unwritten.
  function bindValue(field) {
    if (!field) return null;
    let m = /^b(\d+)$/.exec(field);
    if (m) return parseInt(m[1], 10);
    m = /^h(\d+)\.(\d+)$/.exec(field);
    if (m) return 0x100 | (parseInt(m[1], 10) << 4) | parseInt(m[2], 10);
    return null;
  }

  // Nintendo DS face layout is A=right, B=bottom, X=top, Y=left; the standard
  // gamecontroller layout names positions by the Xbox labels (a=bottom, b=right, ...).
  // Map by POSITION so any db-mapped pad matches the real DS layout.
  const MELONDS_FROM_CONTROLLER = {
    A: 'b', B: 'a', X: 'y', Y: 'x',
    L: 'leftshoulder', R: 'rightshoulder',
    Select: 'back', Start: 'start',
    Up: 'dpup', Down: 'dpdown', Left: 'dpleft', Right: 'dpright',
  };

  // { A: 2, B: 1, ..., Up: 257, ... } for melonDS.toml [Joystick], or null when the pad
  // is unknown to the db or any of the 12 inputs is axis-mapped (never write a guess).
  function melondsBindings(dbText, idString) {
    const line = findMapping(dbText, idString);
    if (!line) return null;
    const fields = parseFields(line);
    const out = {};
    for (const [dsKey, ctl] of Object.entries(MELONDS_FROM_CONTROLLER)) {
      const v = bindValue(fields[ctl]);
      if (v == null) return null;
      out[dsKey] = v;
    }
    return out;
  }

  return { padVidPid, findMapping, parseFields, bindValue, melondsBindings, MELONDS_FROM_CONTROLLER };
}));
