// OWNER: backend package B1 (storage, settings, migrations, backup).
const userData = () => process.env.GH_USERDATA || require('electron').app.getPath('userData'); // lazy: lets plain `node --test` load this module
const fs = require('fs');
const path = require('path');
const ctx = require('./ctx');
const { exists } = require('./util');

const SCHEMA_VERSION = 2; // v1.1 files have no schemaVersion; 2 = first versioned schema
const DATA = () => path.join(userData(), 'data.json');
const BAK = () => DATA() + '.bak';
const COVERS = () => path.join(userData(), 'covers');
const COVERS_AUTO = () => path.join(userData(), 'covers-auto');
const PLAYLISTS = () => path.join(userData(), 'playlists');
const BACKUPS = () => path.join(userData(), 'backups');
const KEEP_BACKUPS = 5;
const defaultSettings = () => ({
  lang: 'ar', bigPicture: false, bigPictureAuto: true, maxFps: false, coversDir: '', fullscreen: true, minimizeOnLaunch: true, theme: 'dark',
  emulators: {}, systems: {},
  b1: { autoBackup: true },
  doctor: {}, library: { watch: false, coversEnabled: true }, // coversEnabled defaults on (owner decision 2026-11-27)
  f3: { wizardDone: false }, // first-run wizard flag
});
function atomicWrite(file, text) { // tmp + rename: a kill mid-write leaves a partial .tmp, never a partial target
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, file);
}
// Compact JSON. The .bak is the PREVIOUS file, rotated only when that file still parses, so a bad
// write can never overwrite the good backup with the same bad state.
function saveNow() {
  ctx.store.schemaVersion = SCHEMA_VERSION;
  const text = JSON.stringify(ctx.store);
  try { const prev = fs.readFileSync(DATA(), 'utf8'); JSON.parse(prev); atomicWrite(BAK(), prev); } catch { /* no good previous file: keep the old .bak */ }
  atomicWrite(DATA(), text);
}
// The running app sets ctx.debounceSave so bursts of changes write once; tests and shutdown write at once.
let saveTimer = null;
function save() {
  if (!ctx.debounceSave) return saveNow();
  if (saveTimer) return;
  saveTimer = setTimeout(() => { saveTimer = null; try { saveNow(); } catch { /* retried on the next change */ } }, 400);
  if (saveTimer.unref) saveTimer.unref();
}
function flush() { if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; saveNow(); } }
// Pure: takes a parsed data.json object, returns it upgraded to the current schema.
function migrate(s) {
  if (!s || typeof s !== 'object') s = {};
  if (!s.schemaVersion) { // v1.1 -> 2: same shape (settings + meta), just stamp the version
    if (!s.settings || typeof s.settings !== 'object') s.settings = {};
    if (!s.meta || typeof s.meta !== 'object') s.meta = {};
    s.schemaVersion = SCHEMA_VERSION;
  }
  // Systems that no longer exist in the app: drop their leftover settings so nothing downstream
  // trips over an unknown id. Only settings keys are removed - the user's own files stay untouched.
  for (const id of ['gc', 'wii']) {
    if (s.settings.systems) delete s.settings.systems[id];
    if (s.settings.doctor && s.settings.doctor.enabled) delete s.settings.doctor.enabled[id];
  }
  if (s.settings.emulators) delete s.settings.emulators.dolphin;
  if (s.settings.graphics) delete s.settings.graphics.dolphin;
  // The old "all emulators" picker could write quality + 4x to every emulator at once (a state the
  // hardware-tuned seeder never produces, and too heavy for CPU-bound emulators like RPCS3/Eden).
  // Reset that exact signature back to the tuned defaults; anything else is the user's own choice.
  try {
    const G = require('../src/graphics');
    if (G.isLegacyAllQuality(s.settings.graphics)) {
      for (const [id, def] of Object.entries(G.HARDWARE_DEFAULTS)) s.settings.graphics[id] = Object.assign({}, def);
    }
  } catch { /* best effort */ }
  return s;
}
// If the installer created %USERPROFILE%\Games\<console> folders, use them when nothing is set yet.
function adoptDefaultFolders() {
  const root = path.join(process.env.USERPROFILE || require('os').homedir(), 'Games');
  const names = { atari: 'Atari 2600', genesis: 'Sega Genesis', ps1: 'PlayStation 1', ps2: 'PlayStation 2', ps3: 'PlayStation 3', psp: 'PSP', switch: 'Nintendo Switch' };
  const bios = { ps1: 'PlayStation 1/BIOS', ps2: 'PlayStation 2/BIOS', switch: 'Nintendo Switch/Firmware and Keys' };
  let changed = false;
  for (const [id, n] of Object.entries(names)) {
    const c = ctx.store.settings.systems[id] || (ctx.store.settings.systems[id] = {});
    if (!c.romsDir && exists(path.join(root, n))) { c.romsDir = path.join(root, n); changed = true; }
    if (bios[id] && !c.biosDir && exists(path.join(root, bios[id]))) { c.biosDir = path.join(root, bios[id]); changed = true; }
  }
  if (changed) save();
}
function load() {
  ctx.store.settings = defaultSettings(); ctx.store.meta = {};
  let s = null, fromBak = false;
  try { s = JSON.parse(fs.readFileSync(DATA(), 'utf8')); }
  catch { // missing or corrupt data.json: recover from the last good .bak
    try { s = JSON.parse(fs.readFileSync(BAK(), 'utf8')); fromBak = true; } catch { s = null; }
  }
  if (s) {
    const migrated = !s.schemaVersion;
    migrate(s);
    ctx.store.settings = { ...defaultSettings(), ...s.settings };
    ctx.store.meta = s.meta;
    ctx.store.schemaVersion = s.schemaVersion;
    if (fromBak || migrated) save(); // persist the recovery / migration immediately
  }
  adoptDefaultFolders();
  // Full edition: point settings at the emulators shipped inside the install folder. Only fills
  // entries the user has not configured; a Lite or upgraded install without the pack is a no-op.
  let dirty = false;
  try { dirty = require('./bundled').seed(ctx.store.settings).length > 0; } catch { /* best effort */ }
  // Strong-PC graphics defaults for emulators the user has never configured (his own values always win).
  try {
    const before = JSON.stringify(ctx.store.settings.graphics);
    const filled = require('./graphics-auto').seedDefaults(ctx.store.settings);
    if (filled.length || JSON.stringify(ctx.store.settings.graphics) !== before) dirty = true;
  } catch { /* seeding is best effort */ }
  if (dirty) save();
  // Hardware profile (low/mid/high): detection is async (getGPUInfo needs app ready), so it
  // runs after load and rewrites only seeded entries the user never touched (his own values
  // always win), then marks the one-time "your machine was profiled" note for the UI.
  try {
    require('./graphics-auto').applyHardwareProfile(ctx.store.settings, save).catch(() => {});
  } catch { /* best effort */ }
}
// Drops prototype-pollution keys at every depth before any merge.
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
function clean(o) {
  if (Array.isArray(o)) return o.map(clean);
  if (!o || typeof o !== 'object') return o;
  const r = {}; for (const [k, v] of Object.entries(o)) if (!BAD_KEYS.has(k)) r[k] = clean(v);
  return r;
}
function patchSettings(patch) {
  const s = ctx.store.settings;
  for (const [k, v] of Object.entries(clean(patch))) {
    if (k === 'clarity') {
      // A clarity level (HD / Balanced / SD) drives every emulator's automatic values, so the
      // per-emulator profile entries are dropped and follow the level again (same effect as the
      // old "all emulators" picker). Per-game manual settings and the TV mode stay untouched.
      const G = require('../src/graphics');
      if (G.CLARITY_LEVELS.includes(v)) {
        s.clarity = v;
        const gfx = s.graphics && typeof s.graphics === 'object' ? s.graphics : {};
        for (const id of Object.keys(gfx)) if (id !== 'display') delete gfx[id];
        s.graphics = gfx;
      } else delete s.clarity;
      continue;
    }
    if (k === 'screenFilter') {
      if (require('./screen-filter').FILTERS.includes(v)) s.screenFilter = v; else delete s.screenFilter;
      continue;
    }
    if (k === 'graphicsPerGame' || k === 'maxFpsGames') s[k] = (v && typeof v === 'object' && !Array.isArray(v)) ? v : {}; // replace, so removing a game's entry sticks
    else if (k === 'systems' || k === 'emulators') for (const [id, o] of Object.entries(v)) s[k][id] = { ...(s[k][id] || {}), ...o };
    else if (v && typeof v === 'object' && !Array.isArray(v) && s[k] && typeof s[k] === 'object' && !Array.isArray(s[k])) s[k] = { ...s[k], ...v }; // namespaced package settings merge
    else s[k] = v;
  }
  save();
}
// Back to first-run settings. The library (game folders, emulator paths, covers folder) and the
// first-run flag stay, so the library does not go empty; games, saves and per-game meta are never touched.
function resetSettings() {
  const old = ctx.store.settings || {};
  const fresh = defaultSettings();
  for (const k of ['systems', 'emulators', 'coversDir', 'hwProfile']) if (old[k] !== undefined) fresh[k] = old[k];
  fresh.f3 = { ...(fresh.f3 || {}), wizardDone: !!(old.f3 && old.f3.wizardDone) };
  ctx.store.settings = fresh;
  save();
}
function patchGame(id, patch) {
  const m = ctx.store.meta[id] || (ctx.store.meta[id] = {});
  const okType = { fav: 'boolean', hidden: 'boolean', hleMode: 'boolean', title: 'string', exe: 'string', cover: 'string' };
  for (const k of ['fav', 'title', 'hidden', 'exe', 'args', 'cover', 'hleMode']) {
    if (!(k in patch)) continue;
    const v = patch[k];
    if (k === 'args') { if (Array.isArray(v) && v.every((x) => typeof x === 'string')) m.args = v.slice(); else if (!v) delete m.args; }
    else if (typeof v === okType[k]) m[k] = v;
    else if (v == null || v === '') delete m[k];
  }
  if (typeof m.hleMode !== 'boolean') delete m.hleMode;
  for (const k of ['title', 'exe', 'cover']) if (!m[k]) delete m[k];
  if (!m.args || !m.args.length) delete m.args;
  save();
}
const stamp = () => new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
// Optional auto-backup on exit: snapshot into userData/backups, keep the last KEEP_BACKUPS.
function autoBackup() {
  if (ctx.store.settings.b1 && ctx.store.settings.b1.autoBackup === false) return null;
  ctx.store.schemaVersion = SCHEMA_VERSION;
  let file = path.join(BACKUPS(), `backup-${stamp()}.json`);
  for (let n = 2; exists(file); n++) file = path.join(BACKUPS(), `backup-${stamp()}-${n}.json`); // same-second snapshots stay distinct
  atomicWrite(file, JSON.stringify(ctx.store, null, 2));
  pruneBackups();
  return file;
}
function pruneBackups(keep = KEEP_BACKUPS) {
  let files;
  try { files = fs.readdirSync(BACKUPS()).filter(f => f.startsWith('backup-') && f.endsWith('.json')).sort(); } catch { return; }
  for (const f of files.slice(0, Math.max(0, files.length - keep))) { try { fs.unlinkSync(path.join(BACKUPS(), f)); } catch {} }
}
module.exports = { DATA, BAK, COVERS, COVERS_AUTO, PLAYLISTS, BACKUPS, SCHEMA_VERSION, KEEP_BACKUPS, load, save, saveNow, flush, migrate, patchSettings, resetSettings, patchGame, defaultSettings, autoBackup, pruneBackups, stamp };
