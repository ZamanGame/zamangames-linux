// OWNER: 1.3.2 first-run walkthrough fixes. Pure helpers shared by the renderer and the
// unit tests: wizard device multi-select without stale-state races, sidebar system
// visibility, bidi-safe file path splitting, and the make-folders toast decision.
// Pure module: no Electron, no DOM, no I/O. In Node it is a CommonJS module
// (require('../src/ux')); in the renderer the same file exposes window.ZGUx.
'use strict';
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root && typeof root === 'object') root.ZGUx = api;
}(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this), function () {

  // Toggle one device in the wizard selection. `current` must be the caller's own latest
  // selection, never a re-read of asynchronously-saved settings: settings patches land
  // over IPC, so rapid clicks that re-read settings compute from stale state and silently
  // drop picks (the 1.3.1 wizard race). The result keeps the canonical DEVICE_IDS order.
  function toggleDevice(current, id, deviceIds) {
    const cur = Array.isArray(current) ? current : [];
    const has = cur.includes(id);
    return (deviceIds || []).filter((x) => (x === id ? !has : cur.includes(x)));
  }

  // Sidebar: show a system when it has games, or when the user picked it in the wizard.
  // The wizard copy promises "هجهّزلك اللي يخصّهم وأخبّي الباقي"; showing every system
  // with a 0 count broke that promise. Systems with games always stay visible so a
  // scanned library never loses an entry, whatever the pick list says.
  function navSystems(systems, counts, picked) {
    const c = counts || {}, p = new Set(Array.isArray(picked) ? picked : []);
    return (systems || []).filter((s) => (c[s.id] || 0) > 0 || p.has(s.id));
  }

  // Split a file path into the directory part (kept LTR by the caller) and the basename
  // (isolated in <bdi> by the caller) so Arabic filenames render in their natural order
  // instead of the bidi algorithm scattering the number and extension around them.
  function splitPath(p) {
    p = String(p == null ? '' : p);
    const i = Math.max(p.lastIndexOf('/'), p.lastIndexOf('\\'));
    return i < 0 ? { dir: '', base: p } : { dir: p.slice(0, i + 1), base: p.slice(i + 1) };
  }

  // Which toast (i18n key) the "make my folders" button should show for a result;
  // null when it worked. A canceled native picker used to say nothing at all.
  function treeToastKey(r) {
    if (r && r.ok) return null;
    return r && r.canceled ? 'f3wTreeCancel' : 'f3wTreeFail';
  }

  // Next settings.doctor.enabled map after one toggle. The whole map is sent on every
  // change because settings patches merge shallowly at the namespace level: sending only
  // the toggled key would drop the other systems' flags.
  function nextEnabledMap(current, id, on) {
    const m = { ...(current || {}) };
    m[id] = !!on;
    return m;
  }

  // Search normalization shared by the library grid and big-picture mode: lowercase,
  // NFKD, strip Arabic diacritics/tatweel, unify alef (أإآ→ا), yeh (ى→ي) and teh
  // marbuta (ة→ه) so "سونيك" finds "سونىك"-style spellings and "العاب" finds "ألعاب".
  function normSearch(s) {
    return String(s || '').toLowerCase().normalize('NFKD')
      .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
      .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه');
  }

  // Latin digits 0-9 in every language (decided with the user).
  // Dates already go through toLocaleString('ar-EG-u-nu-latn'); this covers hand-built counts.
  function numAr(n, lang) {
    return lang === 'en' ? String(n) : Number(n).toLocaleString('ar-EG-u-nu-latn');
  }

  // One "3h 25m" duration for the grid, library list, detail page and big picture;
  // each used to carry its own copy, and all of them rendered Latin digits in Arabic.
  function fmtDuration(sec, lang, hoursUnit, minutesUnit) {
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
    if (!sec) return numAr(0, lang) + minutesUnit;
    return h ? `${numAr(h, lang)}${hoursUnit} ${numAr(m, lang)}${minutesUnit}` : `${numAr(Math.max(m, 1), lang)}${minutesUnit}`;
  }

  return { toggleDevice, navSystems, splitPath, treeToastKey, nextEnabledMap, normSearch, numAr, fmtDuration };
}));
