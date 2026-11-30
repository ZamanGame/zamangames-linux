// OWNER: C1. Gamepad profiles: detects the controller model from its Gamepad API id string
// and supplies a sane default action map per family, plus fallback maps for pads the
// browser exposes with a NON-standard mapping. Pure logic; exported for unit tests
// (tests/pad-profiles.test.js) and attached to window.PadProfiles in the renderer.
// Works with the F4 input layer (src/ui/input.js): maps use its ACTIONS and layout ids.
(function (root) {
  'use strict';

  // Same action set as the F4 input layer.
  const ACTIONS = ['confirm', 'back', 'play', 'fav', 'prev', 'next', 'search', 'menu'];

  // W3C "standard" mapping button indexes, reused by most families.
  const STD = { confirm: 0, back: 1, play: 2, fav: 3, prev: 4, next: 5, search: 8, menu: 9 };
  // Nintendo physical layout (A right, B bottom): confirm and back swap.
  const NINTENDO = { ...STD, confirm: 1, back: 0, play: 3, fav: 2 };

  // Fallback maps for pads reported WITHOUT the standard mapping (pad.mapping !== 'standard'
  // or a known raw-driver layout). Verified against common raw reports; users can still
  // remap anything in the pad setup screen, these are only starting points.
  // DualShock 3 raw (classic sixad-style report): Select=0 L3=1 R3=2 Start=3 Up=4 Right=5
  // Down=6 Left=7 L2=8 R2=9 L1=10 R1=11 Triangle=12 Circle=13 Cross=14 Square=15 PS=16.
  // NOTE: face buttons land on indexes 12-15, which the F4 input layer's sanitizer treats
  // as dpad and drops. See docs/CONTROLLERS.md (DS3 section) for the limitation.
  const DS3_RAW = { confirm: 14, back: 13, play: 12, fav: 15, prev: 10, next: 11, search: 0, menu: 3 };
  // Switch Pro over raw Bluetooth HID on some stacks (Y=0 B=1 A=2 X=3 L=4 R=5 ZL=6 ZR=7 -=8 +=9).
  const SWITCHPRO_RAW = { confirm: 2, back: 1, play: 3, fav: 0, prev: 4, next: 5, search: 8, menu: 9 };

  const PROFILES = [
    {
      id: 'dualsense', family: 'ps', label: { ar: 'دوال سينس (بلايستيشن 5)', en: 'DualSense (PS5)' },
      match: /dualsense|054c:0ce6|054c.*0ce6|0ce6/i,
      note: { ar: 'وصّله بـ USB أو بلوتوث. في المشغّلات اختار SDL أو XInput حسب البرنامج.', en: 'USB or Bluetooth. Pick SDL or XInput in emulators depending on the app.' },
    },
    {
      id: 'dualshock4', family: 'ps', label: { ar: 'دوال شوك 4 (بلايستيشن 4)', en: 'DualShock 4 (PS4)' },
      match: /dualshock ?4|wireless controller.*054c|054c.*(09cc|05c4|0ba0)|09cc|05c4|0ba0/i,
      note: { ar: 'بتشتغل على طول في ويندوز بـ USB أو بلوتوث.', en: 'Works out of the box on Windows over USB or Bluetooth.' },
    },
    {
      id: 'dualshock3', family: 'ps', label: { ar: 'دوال شوك 3 (بلايستيشن 3)', en: 'DualShock 3 (PS3)' },
      match: /dualshock ?3|sixaxis|playstation\(r\)3|054c.*0268|0268/i,
      fallback: { when: 'nonstandard', map: DS3_RAW },
      note: { ar: 'في ويندوز محتاج برنامج تعريف زي DsHidMini. من غيره الأزرار ممكن تيجي بترتيب مختلف وتحتاج تغيّرها.', en: 'Needs a driver like DsHidMini on Windows. Without one the buttons may appear in a raw order; remap if needed.' },
    },
    {
      id: 'xbox360', family: 'xbox', label: { ar: 'إكس بوكس 360', en: 'Xbox 360' },
      match: /xbox 360|045e.*(028e|028f|02a1)/i,
    },
    {
      id: 'xboxone', family: 'xbox', label: { ar: 'إكس بوكس ون', en: 'Xbox One' },
      match: /xbox one|045e.*(02d1|02dd|02e0|02ea|02ff)/i,
    },
    {
      id: 'xboxseries', family: 'xbox', label: { ar: 'إكس بوكس سيريس', en: 'Xbox Series X|S' },
      match: /xbox series|045e.*(0b12|0b13|0b20)/i,
    },
    {
      id: 'xbox', family: 'xbox', label: { ar: 'دراع إكس بوكس', en: 'Xbox controller' },
      match: /xbox|xinput|045e/i,
    },
    {
      id: 'switchpro', family: 'nintendo', label: { ar: 'دراع سويتش برو', en: 'Switch Pro Controller' },
      match: /pro controller|switch pro|057e.*2009|2009/i,
      fallback: { when: 'nonstandard', map: SWITCHPRO_RAW },
      note: { ar: 'زراري A وB عكس إكس بوكس، والإعداد الأصلي واخد ده في حسابه.', en: 'A/B sit opposite to Xbox; the default map already accounts for that.' },
    },
    {
      id: 'playstation', family: 'ps', label: { ar: 'دراع بلايستيشن', en: 'PlayStation controller' },
      match: /054c|playstation|sony/i,
    },
    {
      id: 'nintendo', family: 'nintendo', label: { ar: 'دراع نينتندو', en: 'Nintendo controller' },
      match: /nintendo|057e|joy-?con/i,
    },
  ];

  const GENERIC = {
    id: 'generic', family: 'generic', label: { ar: 'دراع عادي', en: 'Generic gamepad' },
    note: { ar: 'مش عارف الدراع ده. جرّبه في شاشة التجربة وغيّر أي زرار مش بيشتغل صح.', en: 'Unknown pad. Use the test screen and remap any button that does not do what you expect.' },
  };

  const FAMILY_LAYOUT = { xbox: 'xbox', ps: 'ps', nintendo: 'xbox', generic: 'xbox' };
  const FAMILY_MAP = { xbox: STD, ps: STD, nintendo: NINTENDO, generic: STD };

  function findProfile(idString) {
    const s = String(idString || '');
    if (s) for (const p of PROFILES) if (p.match.test(s)) return p;
    // Exact-name fallback: SDL_GameControllerDB (src/ui/pad-db.js) by vendor:product.
    const db = root.PadDb && root.PadDb.lookup ? root.PadDb.lookup(s) : '';
    if (db) return { id: 'db', family: 'generic', label: { ar: db, en: db }, dbName: true };
    return GENERIC;
  }

  function sanitizeMap(m) {
    const out = { ...STD };
    if (m && typeof m === 'object') for (const a of ACTIONS) if (Number.isInteger(m[a]) && m[a] >= 0 && m[a] < 32) out[a] = m[a];
    return out;
  }

  // Resolve everything the UI needs for a connected pad.
  // idString: Gamepad.id. mapping: Gamepad.mapping ('' or 'standard').
  // Returns { profile, layout, map, nonstandard, usingFallback }.
  function resolve(idString, mapping) {
    const profile = findProfile(idString);
    // W3C: mapping is 'standard' or '' (unknown). An empty string means NON-standard.
  const nonstandard = !!idString && mapping !== undefined && mapping !== null && mapping !== 'standard';
    const base = FAMILY_MAP[profile.family] || STD;
    let map = { ...base }, usingFallback = false;
    if (nonstandard && profile.fallback && profile.fallback.map) { map = { ...profile.fallback.map }; usingFallback = true; }
    return { profile, layout: FAMILY_LAYOUT[profile.family] || 'xbox', map: sanitizeMap(map), nonstandard, usingFallback };
  }

  // Human-readable name for a button index on a resolved profile (Xbox letters / PS symbols).
  const BTN = {
    xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'LS', 'RS', 'D-Up', 'D-Down', 'D-Left', 'D-Right'],
    ps: ['Cross', 'Circle', 'Square', 'Triangle', 'L1', 'R1', 'L2', 'R2', 'Share', 'Options', 'L3', 'R3', 'D-Up', 'D-Down', 'D-Left', 'D-Right'],
  };
  function buttonLabel(layout, idx) { return (BTN[layout] || BTN.xbox)[idx] || ('#' + idx); }

  const api = { ACTIONS, STD, NINTENDO, PROFILES, GENERIC, findProfile, resolve, sanitizeMap, buttonLabel, FAMILY_LAYOUT, FAMILY_MAP };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  root.PadProfiles = api;
})(typeof window !== 'undefined' ? window : globalThis);
