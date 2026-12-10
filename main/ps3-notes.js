// What a PS3 title gets from the wiki, for the detail dialog: every key the app seeds for that
// serial (main/ps3-config.js KNOWN_GAME_KEYS) with the wiki's own reason for it
// (KNOWN_GAME_NOTES), so the screen can show the reason under the setting. Read-only: nothing
// here writes a config or decides a value.
'use strict';
const cfg = require('./ps3-config');
const { arFor } = require('./ps3-note-ar');

// The export keeps wiki markup: templates, <code> tags, <br>, [[links]] and '''bold'''. None of
// that is prose, so it is rendered as plain words. The wording itself is never changed, and a
// note that carried markup is not dropped - only the markup tokens go.
function plain(note) {
  return String(note == null ? '' : note)
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/?code>/gi, '')
    .replace(/\{\{pr\|(\d+)\}\}/gi, 'PR $1')
    .replace(/\[\[[^\]|]*\|([^\]]*)\]\]/g, '$1')
    .replace(/\[\[([^\]]*)\]\]/g, '$1')
    .replace(/'''/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const ONOFF = { true: 'On', false: 'Off' };

// One row per seeded key, in the order the sections are written. `note` is the wiki reason and
// is empty when the wiki gives none: no hint rather than a guess. `noteAr` is filled only when
// an honest plain-words Arabic line exists for that exact note.
function rowsFor(serial) {
  if (!serial || typeof serial !== 'string') return [];
  const keys = cfg.KNOWN_GAME_KEYS[serial];
  if (!keys || typeof keys !== 'object') return [];
  const notes = cfg.KNOWN_GAME_NOTES[serial] || {};
  const rows = [];
  for (const [section, kv] of Object.entries(keys)) {
    if (!kv || typeof kv !== 'object') continue;
    for (const [key, value] of Object.entries(kv)) {
      const raw = typeof notes[key] === 'string' ? notes[key] : '';
      const v = String(value);
      rows.push({
        section,
        key,
        value: v,
        onoff: Object.prototype.hasOwnProperty.call(ONOFF, v) ? ONOFF[v] : '',
        note: plain(raw),
        noteAr: raw ? arFor(raw) : null,
      });
    }
  }
  return rows;
}

// Does this boot target have wiki-verified settings at all? The keys are keyed by SERIAL, so the
// path has to be resolved first - asking KNOWN_GAME_KEYS[bootPath] answers false for every game.
function hasSourceRow(boot) {
  if (!boot || typeof boot !== 'string') return false;
  let serial = null;
  try { serial = cfg.serialForBoot(boot); } catch { return false; }
  if (!serial) return false;
  const keys = cfg.KNOWN_GAME_KEYS[serial];
  return !!(keys && typeof keys === 'object' && Object.keys(keys).length);
}

module.exports = { rowsFor, plain, hasSourceRow };
