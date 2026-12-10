// PS3 (RPCS3) first-launch config seeding + per-game tuned configs.
//
// Problem: every other seed (graphics-apply, perf-apply) only edits keys RPCS3 has
// ALREADY written, and RPCS3 only writes config.yml after its first run - so the very
// first game launch always ran on factory defaults (slow Safe SPU block size, the
// shader-interpreter mode, no tier tuning). That first launch is exactly the one new
// users judge the app on ("Minecraft ran at 4 FPS").
//
// Solution: when config.yml does NOT exist yet, write a sparse YAML with only the keys
// we own (same sparse shape as the per-game configs RPCS3 itself writes; cfg nodes fall
// back to built-in defaults for absent keys). Once RPCS3 has written its own full
// config, we never create or replace it - mergeYaml takes over from there.
//
// Per-game: titles with wiki-verified setting deviations get config/custom_configs/
// config_<TITLEID>.yml (path shape verified in rpcs3/Emu/system_utils.cpp:
// get_custom_config_path). A file we did not write (no marker comment) is the user's
// own custom config and is never touched.
const fs = require('fs');
const path = require('path');
const G = require('../src/graphics');
const { SPECS } = require('./perf-apply');
const sfo = require('./ps3-sfo');

const MARKER = '# zaman-games: managed per-game config';

// Per-title deviations verified on the RPCS3 wiki (each entry cites its page).
// Minecraft (wiki.rpcs3.net/index.php?title=Minecraft): "Framelimit: Off - makes the
// game run above 60 FPS without increasing game speed". Menus are framerate-tied there,
// so this is the ONLY key we set; everything else stays RPCS3 default.
const KNOWN_GAME_KEYS = {
  'BLES01976': { 'Video': { 'Frame limit': 'Off' } }, // Minecraft (EU disc)
  'BLUS31426': { 'Video': { 'Frame limit': 'Off' } }, // Minecraft (US disc)
  'NPEB01899': { 'Video': { 'Frame limit': 'Off' } }, // Minecraft (EU PSN)
  'NPUB31419': { 'Video': { 'Frame limit': 'Off' } }, // Minecraft (US PSN)
  'NPJB00549': { 'Video': { 'Frame limit': 'Off' } }, // Minecraft (JP PSN)
  // WWE 2K17: the RPCS3 wiki page's only deviation from defaults is "Write color buffers | On |
  // Fixes visual issues in-game". Per game only, never global. Owner's report 2026-12-06: red
  // characters in WWE 2K17.
  'BLUS31599': { 'Video': { 'Write Color Buffers': 'true' } },
};

// The wiki table (main/ps3-wiki-configs.js, generated from the RPCS3 wiki, each entry citing its page)
// adds every other title. Wiki-sourced, NOT verified on anyone's hardware. The hand-written entries
// above are applied last, so they win on a clash. KNOWN_TITLES also covers titles whose only wiki
// answer is "runs on defaults" - those write no per-game file.
const WIKI = require('./ps3-wiki-configs').ENTRIES;
const GAMETDB_ONLY = require('./ps3-wiki-configs').GAMETDB_ONLY;
const MANUAL_GAME_KEYS = JSON.parse(JSON.stringify(KNOWN_GAME_KEYS));
const KNOWN_TITLES = {};
// The wiki's own reason for a seeded setting, keyed by the setting label, so the UI can say why a game
// wants it. Empty for a row the wiki gives no reason for: nothing is written here the page did not say.
const KNOWN_GAME_NOTES = {};
for (const e of WIKI) for (const serial of e.serials) {
  KNOWN_TITLES[serial] = { title: e.title, url: e.url };
  if (Object.keys(e.keys).length) KNOWN_GAME_KEYS[serial] = JSON.parse(JSON.stringify(e.keys));
  if (e.notes && Object.keys(e.notes).length) KNOWN_GAME_NOTES[serial] = Object.assign({}, e.notes);
}
for (const e of GAMETDB_ONLY) for (const serial of e.serials) KNOWN_TITLES[serial] = { title: e.title, url: null };
for (const [serial, keys] of Object.entries(MANUAL_GAME_KEYS)) KNOWN_GAME_KEYS[serial] = keys;

// Hardware tier -> the defaults table main/graphics-auto.js seeds from (kept in sync by
// the shared G.* tables themselves).
const TIER_DEFAULTS = { high: G.HARDWARE_DEFAULTS, mid: G.HARDWARE_DEFAULTS_IGPU, low: G.HARDWARE_DEFAULTS_LOW };

function sparseYaml(sections) {
  let out = '';
  for (const [sec, keys] of Object.entries(sections)) {
    const ks = Object.entries(keys);
    if (!ks.length) continue;
    out += (out ? '\n' : '') + sec + ':\n' + ks.map(([k, v]) => '  ' + k + ': ' + v).join('\n') + '\n';
  }
  return out;
}

// Write the first-launch config.yml for RPCS3 when none exists. choice mirrors the
// launcher's graphics choice ({profile, multiplier, smooth, display}); when absent,
// the hardware-tier defaults are used so a fresh user still gets a tuned first boot.
// Perf keys (SPU Block Size, loop detection, Relaxed ZCULL) come from perf-apply's own
// SPECS table, filtered to the tier - one source of truth for the cited defaults.
function ensureSparseConfig(exe, opts = {}) {
  try {
    if (!exe) return { ok: false, reason: 'no-exe' };
    return ensureSparseConfigAt(path.dirname(exe), opts);
  } catch (e) { return { ok: false, reason: String(e && e.message || e) }; }
}

// Same sparse seed for the RetroArch RPCS3 core: on Windows the core keeps config.yml in
// <RetroArch system>/rpcs3/config/ (docs.libretro.com/library/rpcs3, "On Windows,
// config.yml and vfs.yml are in a config/ subfolder of system/rpcs3/").
function ensureSparseConfigForCore(raSystemDir, opts = {}) {
  try {
    if (!raSystemDir) return { ok: false, reason: 'no-system-dir' };
    return ensureSparseConfigAt(path.join(raSystemDir, 'rpcs3', 'config'), opts);
  } catch (e) { return { ok: false, reason: String(e && e.message || e) }; }
}

function ensureSparseConfigAt(dir, opts = {}) {
  try {
    const cfg = path.join(dir, 'config.yml');
    if (fs.existsSync(cfg)) return { ok: true, seeded: false, reason: 'exists' };
    const tier = TIER_DEFAULTS[opts.tier] ? opts.tier : 'high';
    const d = TIER_DEFAULTS[tier].rpcs3 || { profile: 'performance', multiplier: 1 };
    const c = opts.choice || {};
    const profile = G.PROFILES.includes(c.profile) ? c.profile : d.profile;
    const multiplier = c.multiplier || d.multiplier;
    const built = G.build('rpcs3', profile, multiplier, c.smooth, c.display || { mode: 'widescreen' });
    const sections = { [built.section]: { ...built.keys }, ...(built.extraSections || {}) };
    for (const spec of SPECS) {
      if (spec.emu !== 'rpcs3' || !spec.tiers.includes(tier)) continue;
      sections[spec.section] = sections[spec.section] || {};
      sections[spec.section][spec.key] = spec.to;
    }
    fs.mkdirSync(dir, { recursive: true });
    require('./lib/atomic-write').writeFileAtomic(cfg, sparseYaml(sections));
    return { ok: true, seeded: true, file: cfg, profile, tier };
  } catch (e) { return { ok: false, reason: String(e && e.message || e) }; }
}

// ---- PS3 game serial from an ISO (needed for the per-game config file name) ----
// Standard ISO9660: primary volume descriptor at sector 16, root directory record at
// byte 156, directory records walked down /PS3_GAME/PARAM.SFO, then the SFO's TITLE_ID
// (e.g. "BLES01976"). Everything is bounds-checked; any deviation returns null.
// Iterate the records of one directory's data buffer (records are buffer-relative;
// each record carries its own child extent/length for the next fd read).
function dirRecords(buf) {
  const out = [];
  let off = 0;
  while (off + 34 <= buf.length) {
    const rl = buf[off];
    if (rl === 0) { off = Math.ceil((off + 1) / 2048) * 2048; continue; } // zero padding to the next sector
    if (off + rl > buf.length) break;
    const flags = buf[off + 25];
    const nameLen = buf[off + 32];
    if (off + 33 + nameLen > buf.length) break;
    const name = buf.toString('ascii', off + 33, off + 33 + nameLen).replace(/;1$/, '');
    out.push({ name, isDir: (flags & 2) !== 0, off });
    off += rl;
  }
  return out;
}

function serialFromSfo(buf, off, maxLen) {
  if (off + 20 > buf.length || off + 20 > off + maxLen) return null;
  { const mg = buf.readUInt32LE(off); if (mg !== 0x46535000 && mg !== 0x46534600) return null; } // real "\0PSF" magic, plus the old constant
  const keyStart = buf.readUInt32LE(off + 8);
  const dataStart = buf.readUInt32LE(off + 12);
  const count = buf.readUInt32LE(off + 16);
  if (count > 500) return null;
  for (let i = 0; i < count; i++) {
    const e = off + 20 + i * 16;
    if (e + 16 > buf.length) return null;
    const kOff = off + keyStart + buf.readUInt16LE(e);
    const dLen = buf.readUInt32LE(e + 4);
    const dOff = off + dataStart + buf.readUInt32LE(e + 12);
    if (kOff + 9 > buf.length || dOff + dLen > buf.length) continue;
    if (buf.toString('ascii', kOff, kOff + 8) === 'TITLE_ID') {
      const id = buf.toString('ascii', dOff, dOff + Math.min(dLen, 10)).replace(/\0.*$/, '');
      return /^[A-Z]{4}\d{5}$/.test(id) ? id : null;
    }
  }
  return null;
}

// The TITLE_ID a boot target really is, resolved the way the file on disk is laid out: an ISO by its
// ISO9660 record, a PS3_GAME folder by its PARAM.SFO, an installed game by its own folder name. The
// wiki tables are keyed by SERIAL, so asking them with a path answers false for every game.
function serialForBoot(bootPath) {
  try {
    if (!bootPath || typeof bootPath !== 'string') return null;
    if (/\.iso$/i.test(bootPath)) return serialFromIso(bootPath);
    const up = (n) => String(n).toUpperCase();
    const base = up(path.basename(bootPath));
    const dir = path.dirname(bootPath);
    let r = null;
    if (base === 'PS3_DISC.SFB') r = sfo.sfoFromDir(dir);
    else if (base === 'PARAM.SFO') r = up(path.basename(dir)) === 'PS3_GAME' ? sfo.sfoFromDir(path.dirname(dir)) : sfo.sfoFromInstalledDir(dir);
    else if (fs.statSync(bootPath).isDirectory()) r = sfo.sfoFromDir(bootPath) || sfo.sfoFromInstalledDir(bootPath);
    return r && r.titleId ? r.titleId : null;
  } catch { return null; }
}

function serialFromIso(isoPath) {
  let fd;
  try {
    if (!/\.iso$/i.test(String(isoPath || ''))) return null;
    const st = fs.statSync(isoPath);
    if (!st.isFile() || st.size < 20 * 2048) return null;
    fd = fs.openSync(isoPath, 'r');
    const head = Buffer.alloc(18 * 2048); // PVD (sector 16) + root dir extent candidates
    if (fs.readSync(fd, head, 0, head.length, 0) < head.length) return null;
    const pvd = 16 * 2048;
    if (head[pvd] !== 1 || head.toString('ascii', pvd + 1, pvd + 6) !== 'CD001') return null;
    const root = pvd + 156;
    // Root's extent may live past the head buffer on huge path tables; read dir data on demand.
    const readDir = (rec) => {
      const len = rec.readUInt32LE(10); const lba = rec.readUInt32LE(2);
      if (len > 2 * 1024 * 1024) return null; // sanity cap
      const b = Buffer.alloc(Math.ceil(len / 2048) * 2048);
      if (fs.readSync(fd, b, 0, b.length, lba * 2048) < len) return null;
      return b;
    };
    const rootBuf = readDir(head.subarray(root));
    if (!rootBuf) return null;
    const ps3game = dirRecords(rootBuf).find((r) => r.isDir && r.name === 'PS3_GAME');
    if (!ps3game) return null;
    const gameBuf = readDir(rootBuf.subarray(ps3game.off));
    if (!gameBuf) return null;
    const sfo = dirRecords(gameBuf).find((r) => !r.isDir && r.name === 'PARAM.SFO');
    if (!sfo) return null;
    const sfoLen = gameBuf.readUInt32LE(sfo.off + 10);
    if (sfoLen > 1024 * 1024) return null;
    const sfoBuf = Buffer.alloc(sfoLen);
    if (fs.readSync(fd, sfoBuf, 0, sfoLen, gameBuf.readUInt32LE(sfo.off + 2) * 2048) < sfoLen) return null;
    return serialFromSfo(sfoBuf, 0, sfoLen);
  } catch { return null; }
  finally { if (fd != null) try { fs.closeSync(fd); } catch {} }
}

// Write (or refresh our own) per-game custom config for a known title. Never touches a
// custom config the user made himself in RPCS3 (no marker).
function writePerGameConfig(exe, serial, extra) {
  if (!exe) return { ok: false, reason: 'unknown-title' };
  return writePerGameConfigAt(path.join(path.dirname(exe), 'config', 'custom_configs'), serial, extra);
}

// The core mirrors the standalone layout under <RetroArch system>/rpcs3/.
function writePerGameConfigForCore(raSystemDir, serial, extra) {
  if (!raSystemDir) return { ok: false, reason: 'unknown-title' };
  return writePerGameConfigAt(path.join(raSystemDir, 'rpcs3', 'config', 'custom_configs'), serial, extra);
}

// Sections for a user-picked per-game quality tier (fast / balanced / better = performance /
// balanced / quality). Same build() the global config uses, plus the tier perf keys.
function tierSections(choice, tier) {
  const c = choice || {};
  if (!G.PROFILES.includes(c.profile)) return null;
  const d = (TIER_DEFAULTS[tier] || TIER_DEFAULTS.high).rpcs3 || { multiplier: 1 };
  const built = G.build('rpcs3', c.profile, c.multiplier || d.multiplier, c.smooth, c.display || { mode: 'widescreen' });
  const sections = { [built.section]: { ...built.keys }, ...(built.extraSections || {}) };
  for (const spec of SPECS) {
    if (spec.emu !== 'rpcs3' || !spec.tiers.includes(tier || 'high')) continue;
    sections[spec.section] = sections[spec.section] || {};
    sections[spec.section][spec.key] = spec.to;
  }
  return sections;
}

function mergeSections(a, b) {
  const out = {};
  for (const src of [a || {}, b || {}]) for (const [sec, keys] of Object.entries(src)) out[sec] = Object.assign(out[sec] || {}, keys);
  return out;
}

function writePerGameConfigAt(dir, serial, extra) {
  try {
    const keys = mergeSections(extra, KNOWN_GAME_KEYS[serial]);
    if (!Object.keys(keys).length) {
      // No tier and no known title any more: remove a config we wrote earlier (never a user's own).
      const old = path.join(dir, 'config_' + serial + '.yml');
      try { if (fs.existsSync(old) && fs.readFileSync(old, 'utf8').startsWith(MARKER)) fs.unlinkSync(old); } catch { /* best effort */ }
      return { ok: false, reason: 'unknown-title' };
    }
    const file = path.join(dir, 'config_' + serial + '.yml');
    if (fs.existsSync(file)) {
      const cur = fs.readFileSync(file, 'utf8');
      if (!cur.startsWith(MARKER)) return { ok: true, changed: false, reason: 'user-config' };
    }
    fs.mkdirSync(dir, { recursive: true });
    require('./lib/atomic-write').writeFileAtomic(file, MARKER + '\n' + sparseYaml(keys));
    return { ok: true, changed: true, file, serial };
  } catch (e) { return { ok: false, reason: String(e && e.message || e) }; }
}

// Full per-game path for a launch: ISO -> serial -> (known title ? custom config : nothing).
function applyForGame(exe, bootPath, opts = {}) {
  const serial = serialFromIso(bootPath);
  if (!serial) return { ok: false, reason: 'no-serial' };
  const r = writePerGameConfig(exe, serial, opts.perGame ? tierSections(opts.choice, opts.tier) : null);
  return { ...r, serial };
}

// Same for the RetroArch RPCS3 core's mirrored layout.
function applyForGameCore(raSystemDir, bootPath, opts = {}) {
  const serial = serialFromIso(bootPath);
  if (!serial) return { ok: false, reason: 'no-serial' };
  const r = writePerGameConfigForCore(raSystemDir, serial, opts.perGame ? tierSections(opts.choice, opts.tier) : null);
  return { ...r, serial };
}

// ---- DualShock 4 as Player 1 on first launch (standalone RPCS3) ----
// RPCS3's Player 1 handler defaults to Null (pad_config.h: cfg_player player1{..., pad_handler::null}),
// so a fresh install has no working controller until Gamepad Settings is used. Sources (RPCS3 master):
// handler name "DualShock 4" (pad_config_types.cpp), device name "DS4 Pad #<n>" (ds4_pad_handler.cpp
// m_name_string), button names and default mapping (ds4_pad_handler.cpp button_list/init_config), file
// <config>/input_configs/global/Default.yml (system_utils.cpp + pad_config.cpp fallback). Written only when
// that file does not exist, so RPCS3's own or the user's input config is never replaced.
const DS4_PAD = {
  'Left Stick Left': 'LS X-', 'Left Stick Down': 'LS Y-', 'Left Stick Right': 'LS X+', 'Left Stick Up': 'LS Y+',
  'Right Stick Left': 'RS X-', 'Right Stick Down': 'RS Y-', 'Right Stick Right': 'RS X+', 'Right Stick Up': 'RS Y+',
  Start: 'Options', Select: 'Share', 'PS Button': 'PS Button', Square: 'Square', Cross: 'Cross', Circle: 'Circle', Triangle: 'Triangle',
  Left: 'Left', Down: 'Down', Right: 'Right', Up: 'Up', R1: 'R1', R2: 'R2', R3: 'R3', L1: 'L1', L2: 'L2', L3: 'L3',
  'Left Stick Deadzone': 40, 'Right Stick Deadzone': 40, 'Left Stick Anti-Deadzone': 33, 'Right Stick Anti-Deadzone': 33,
};
function ds4InputYaml() {
  const cfg = Object.entries(DS4_PAD).map(([k, v]) => '    ' + k + ': ' + v).join('\n');
  return 'Player 1 Input:\n  Handler: DualShock 4\n  Device: "DS4 Pad #1"\n  Config:\n' + cfg + '\n';
}
function ensureDs4Input(exe) {
  try {
    if (!exe) return { ok: false, reason: 'no-exe' };
    const dir = path.join(path.dirname(exe), 'config', 'input_configs', 'global');
    const file = path.join(dir, 'Default.yml');
    if (fs.existsSync(file)) return { ok: true, seeded: false, reason: 'exists' };
    fs.mkdirSync(dir, { recursive: true });
    require('./lib/atomic-write').writeFileAtomic(file, ds4InputYaml());
    return { ok: true, seeded: true, file };
  } catch (e) { return { ok: false, reason: String(e && e.message || e) }; }
}

module.exports = { serialForBoot, KNOWN_TITLES, KNOWN_GAME_NOTES, ensureDs4Input, ds4InputYaml, tierSections, ensureSparseConfig, ensureSparseConfigForCore, ensureSparseConfigAt, serialFromIso, writePerGameConfig, writePerGameConfigForCore, applyForGame, applyForGameCore, KNOWN_GAME_KEYS, MARKER, sparseYaml };
