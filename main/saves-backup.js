// OWNER: helper G. Automatic backup of the user's OWN save files and save states, per emulator.
// Plain folders only (no zip, no dependency) so the backup folder can be copied to a stick or another PC.
// Layout:  <root>/<stamp>-<kind>/manifest.json  and  <root>/<stamp>-<kind>/<emuId>/<label>/...
// kind: auto | manual | pre-restore. Rotation keeps the newest `keep` of auto+manual, and 3 of pre-restore.
// Never deletes anything in an emulator folder, never touches BIOS, firmware, keys or ROMs.
// All Windows inputs (exe path, env, Documents folder) are injectable so tests run anywhere.
const fs = require('fs');
const path = require('path');
const os = require('os');

const DEFAULTS = { enabled: true, keep: 10, dir: '', weekly: true };
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const MIN_KEEP = 2, MAX_KEEP = 50;
const PRE_RESTORE_KEEP = 3;

// Save locations. Roots and portable switches are from the official docs:
//  DuckStation  portable.txt|settings.ini next to the exe, else Documents\DuckStation
//               https://github.com/stenzek/duckstation/blob/a86eabc1/src/core/host.cpp (Host::Internal::ShouldUsePortableMode)
//  PCSX2        portable.txt|portable.ini next to the exe, else Documents\PCSX2   https://pcsx2.net/docs/post/general/
//  PPSSPP       installed.txt rules for the Memory Stick folder   https://www.ppsspp.org/docs/getting-started/save-data-and-storage-windows/
//  RPCS3        <rpcs3 folder>\dev_hdd0\home\00000001\savedata   https://rpcs3.net/quickstart
//  Eden         a `user` folder in the working directory wins, else %AppData%\eden   https://git.eden-emu.dev/eden-emu/eden/src/branch/master/docs/user/Basics.md
//  RetroArch    saves and states folders next to retroarch.exe by default (retroarch.cfg can override: see retroarchDirs)
// Subfolder names under those roots that the official pages do not spell out (memcards, savestates, sstates, nand/user/save,
// RetroArch saves/states) follow each emulator's own layout; they are flagged `sure:false` and shown to the user as "مش متأكد".
const has = (p) => { try { return fs.existsSync(p); } catch { return false; } };
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const readText = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return null; } };

function env(o) {
  const e = o.env || process.env;
  const home = o.home || e.USERPROFILE || os.homedir();
  return { home, docs: o.docs || path.join(home, 'Documents'), appData: o.appData || e.APPDATA || path.join(home, 'AppData', 'Roaming') };
}

// Returns [{ label, dir, sure }] for dirs that exist right now.
function locations(emuId, exePath, o = {}) {
  const { docs, appData } = env(o);
  const exeDir = exePath ? path.dirname(exePath) : '';
  const out = [];
  const add = (label, dir, sure = true) => { if (dir && isDir(dir)) out.push({ label, dir, sure }); };
  switch (emuId) {
    case 'duckstation': {
      const portable = exeDir && has(path.join(exeDir, 'portable.txt')); // official docs: portable.txt only
      const root = portable ? exeDir : path.join(docs, 'DuckStation');
      add('memcards', path.join(root, 'memcards'), false); add('savestates', path.join(root, 'savestates'), false);
      break;
    }
    case 'pcsx2': {
      const portable = exeDir && (has(path.join(exeDir, 'portable.txt')) || has(path.join(exeDir, 'portable.ini')));
      const root = portable ? exeDir : path.join(docs, 'PCSX2');
      add('memcards', path.join(root, 'memcards'), false); add('sstates', path.join(root, 'sstates'), false);
      break;
    }
    case 'ppsspp': {
      let root = null;
      const inst = exeDir ? readText(path.join(exeDir, 'installed.txt')) : null;
      if (inst === null) root = exeDir ? path.join(exeDir, 'memstick') : null;
      else if (inst.trim() === '') root = path.join(docs, 'PPSSPP');
      else root = inst.trim().split(/\r?\n/)[0].trim();
      if (root) { add('SAVEDATA', path.join(root, 'PSP', 'SAVEDATA')); add('PPSSPP_STATE', path.join(root, 'PSP', 'PPSSPP_STATE')); }
      break;
    }
    case 'rpcs3': {
      if (exeDir) add('savedata', path.join(exeDir, 'dev_hdd0', 'home', '00000001', 'savedata'));
      break;
    }
    case 'eden': {
      const local = exeDir ? path.join(exeDir, 'user') : '';
      const root = isDir(local) ? local : path.join(appData, 'eden');
      add('save', path.join(root, 'nand', 'user', 'save'), false);
      break;
    }
    case 'retroarch': {
      const d = retroarchDirs(exeDir);
      add('saves', d.saves, false); add('states', d.states, false);
      break;
    }
    default: break;
  }
  return out;
}

// retroarch.cfg lines look like: savefile_directory = "default" (default = next to the exe) or an absolute path.
function retroarchDirs(exeDir) {
  const res = { saves: path.join(exeDir || '', 'saves'), states: path.join(exeDir || '', 'states') };
  const cfg = exeDir ? readText(path.join(exeDir, 'retroarch.cfg')) : null;
  if (!cfg) return res;
  const pick = (key, fallback) => {
    const m = cfg.match(new RegExp('^\\s*' + key + '\\s*=\\s*"([^"]*)"', 'm'));
    if (!m) return fallback;
    const v = m[1].trim();
    if (!v || v === 'default') return fallback;
    return path.isAbsolute(v) ? v : fallback; // relative values stay on the default
  };
  return { saves: pick('savefile_directory', res.saves), states: pick('savestate_directory', res.states) };
}

const EMU_IDS = ['duckstation', 'pcsx2', 'ppsspp', 'rpcs3', 'eden', 'retroarch'];

// melonDS, DeSmuME and mGBA write battery saves next to the ROM file itself, not into an
// emulator folder (melonDS <rom>.sav, DeSmuME <rom>.dsv, mGBA <rom>.sav/.srm). Those are
// collected per game from the library list (opts.games), one exact sidecar per ROM - never
// a folder sweep, so a big ROM directory is never copied.
// Keyed by SYSTEM id: the DS system may run on the melonDS core or a user-pointed standalone
// and each writes its own sidecar extension; we simply pick up whichever exists.
const ROM_SAVE_EXTS = { ds: ['.sav', '.dsv'], gba: ['.sav', '.srm'] };
let _systems = null;
function systemEmu(sysId) {
  if (!_systems) { try { _systems = require('../src/systems').SYSTEMS || []; } catch { _systems = []; } }
  const s = _systems.find((x) => x.id === sysId);
  return s && s.emulator;
}

// ---------- files ----------
function listFiles(dir, base = dir, out = [], depth = 0) {
  if (depth > 12) return out;
  let ents; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of ents) {
    const full = path.join(dir, e.name);
    if (e.isSymbolicLink()) continue; // never follow links out of the save folder
    if (e.isDirectory()) listFiles(full, base, out, depth + 1);
    else if (e.isFile()) { try { const st = fs.statSync(full); out.push({ rel: path.relative(base, full), size: st.size, mtime: Math.floor(st.mtimeMs) }); } catch {} }
  }
  return out;
}

// Fingerprint of everything we would copy. Same fingerprint as the newest snapshot = nothing new to keep.
function fingerprint(sources) {
  const lines = [];
  for (const s of sources) {
    if (s.file) { try { const st = fs.statSync(s.file); lines.push(`${s.emu}/${s.label}/${s.file}|${st.size}|${Math.floor(st.mtimeMs)}`); } catch {} continue; }
    for (const f of listFiles(s.dir)) lines.push(`${s.emu}/${s.label}/${f.rel}|${f.size}|${f.mtime}`);
  }
  lines.sort();
  return require('crypto').createHash('sha1').update(lines.join('\n')).digest('hex');
}

function collect(emulatorPathFn, o = {}) {
  const sources = [];
  for (const emu of o.emus || EMU_IDS) {
    let exe = null; try { exe = emulatorPathFn(emu); } catch {}
    if (!exe) continue;
    for (const l of locations(emu, exe, o)) sources.push({ emu, ...l });
  }
  if (Array.isArray(o.games)) {
    for (const g of o.games) {
      if (!g || typeof g.path !== 'string' || !path.isAbsolute(g.path)) continue;
      const emu = systemEmu(g.system);
      const exts = ROM_SAVE_EXTS[g.system];
      if (!emu || !exts) continue;
      const base = g.path.replace(/\.[^.\\/]+$/, '');
      for (const ext of exts) {
        for (const cand of [base + ext, base + ext.toUpperCase()]) {
          try { if (fs.statSync(cand).isFile()) { sources.push({ emu, label: 'rom-saves', file: cand, from: path.dirname(cand), sure: true }); break; } } catch { /* not there */ }
        }
      }
    }
  }
  return sources;
}

// ---------- backup root, snapshots ----------
function defaultRoot(o = {}) {
  const { docs } = env(o);
  return path.join(docs, 'Zaman Games', 'Saves Backup');
}
const stampOf = (d = new Date()) => {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
};
const NAME_RE = /^(\d{8}-\d{6})-(auto|manual|pre-restore|weekly)$/;

function readManifest(dir) { try { return JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')); } catch { return null; } }

function listSnapshots(root) {
  let names; try { names = fs.readdirSync(root); } catch { return []; }
  const out = [];
  for (const n of names) {
    const m = NAME_RE.exec(n);
    if (!m || !isDir(path.join(root, n))) continue;
    const man = readManifest(path.join(root, n));
    if (!man) continue;
    out.push({ id: n, stamp: m[1], kind: m[2], at: man.at, emus: Object.keys(man.emus || {}), files: man.files || 0, bytes: man.bytes || 0, fingerprint: man.fingerprint });
  }
  return out.sort((a, b) => b.id.localeCompare(a.id));
}

const clampKeep = (k) => Math.max(MIN_KEEP, Math.min(MAX_KEEP, Math.floor(Number(k)) || DEFAULTS.keep));

function rotate(root, keep) {
  keep = clampKeep(keep);
  const snaps = listSnapshots(root);
  const normal = snaps.filter(s => s.kind !== 'pre-restore');
  const pre = snaps.filter(s => s.kind === 'pre-restore');
  const doomed = [...normal.slice(keep), ...pre.slice(PRE_RESTORE_KEEP)];
  for (const s of doomed) { try { fs.rmSync(path.join(root, s.id), { recursive: true, force: true }); } catch {} }
  try { // leftovers of an interrupted backup, older than a minute
    for (const n of fs.readdirSync(root)) {
      const p = path.join(root, n);
      if (n.endsWith('.partial') && Date.now() - fs.statSync(p).mtimeMs > 60000) fs.rmSync(p, { recursive: true, force: true });
    }
  } catch {}
  return doomed.length;
}

// opts: { root, keep, kind, emulatorPath(emuId), emus, now, force, + env overrides }
// Delete snapshots the user chose: one (id), all older than N days (olderThanDays), or all. Only folders that
// match the snapshot name pattern AND have a manifest are ever touched, so a custom folder with other files is safe.
function removeSnapshots({ root, id, olderThanDays, all, now } = {}) {
  if (!root) return { ok: false, error: 'no_root' };
  const snaps = listSnapshots(root);
  let doomed = [];
  if (id) doomed = snaps.filter((x) => x.id === String(id));
  else if (all === true) doomed = snaps;
  else if (Number.isFinite(Number(olderThanDays)) && Number(olderThanDays) >= 1) {
    const cut = (now || Date.now()) - Number(olderThanDays) * 86400000;
    doomed = snaps.filter((x) => { const t = Date.parse(x.at); return Number.isFinite(t) && t < cut; });
  } else return { ok: false, error: 'bad_args' };
  let removed = 0, bytes = 0;
  for (const x of doomed) {
    try { fs.rmSync(path.join(root, x.id), { recursive: true, force: true }); removed++; bytes += x.bytes || 0; } catch { /* locked: skip */ }
  }
  return { ok: true, removed, bytes };
}

function backup(opts) {
  const root = opts.root || defaultRoot(opts);
  const kind = ['manual', 'pre-restore', 'weekly'].includes(opts.kind) ? opts.kind : 'auto';
  const sources = collect(opts.emulatorPath, opts);
  if (!sources.length) return { ok: true, skipped: 'no_saves', root };
  const fp = fingerprint(sources);
  const last = listSnapshots(root).find(s => s.kind !== 'pre-restore');
  if (!opts.force && last && last.fingerprint === fp) return { ok: true, skipped: 'unchanged', root, id: last.id };
  const id = `${stampOf(opts.now)}-${kind}`;
  const tmp = path.join(root, id + '.partial');
  const final = path.join(root, id);
  if (has(final)) return { ok: true, skipped: 'same_second', root, id };
  const man = { app: 'Zaman Games', schema: 1, at: (opts.now || new Date()).toISOString(), kind, fingerprint: fp, emus: {}, files: 0, bytes: 0 };
  try {
    fs.mkdirSync(tmp, { recursive: true });
    for (const s of sources) {
      if (s.file) {
        const st = fs.statSync(s.file);
        const stored = require('crypto').createHash('sha1').update(s.from).digest('hex').slice(0, 8) + '__' + path.basename(s.file);
        const dest = path.join(tmp, s.emu, s.label, stored);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.copyFileSync(s.file, dest);
        (man.romSaves || (man.romSaves = {}))[`${s.emu}/${s.label}/${stored}`] = s.from;
        man.files++; man.bytes += st.size;
        continue;
      }
      for (const f of listFiles(s.dir)) {
        const dest = path.join(tmp, s.emu, s.label, f.rel);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.copyFileSync(path.join(s.dir, f.rel), dest);
        man.files++; man.bytes += f.size;
      }
      (man.emus[s.emu] || (man.emus[s.emu] = {}))[s.label] = { from: s.dir };
    }
    fs.writeFileSync(path.join(tmp, 'manifest.json'), JSON.stringify(man, null, 2));
    fs.renameSync(tmp, final);
  } catch (e) {
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
    return { ok: false, error: 'write_failed', detail: String(e.code || e.message || e), root };
  }
  const removed = rotate(root, opts.keep);
  return { ok: true, id, files: man.files, bytes: man.bytes, emus: Object.keys(man.emus), removed, root };
}

// Restore one snapshot (id from listSnapshots). Takes a pre-restore snapshot of the current saves first.
// Copies files back into the folders where each emulator keeps them now (recorded folder as fallback). Never deletes.
function restore(opts) {
  const root = opts.root || defaultRoot(opts);
  const id = String(opts.id || '');
  if (!NAME_RE.test(id)) return { ok: false, error: 'bad_id' };
  const dir = path.join(root, id);
  const man = readManifest(dir);
  if (!man || !man.emus) return { ok: false, error: 'snapshot_not_found' };
  if (opts.running && opts.running.length) return { ok: false, error: 'emulator_running' };
  const pre = backup({ ...opts, root, kind: 'pre-restore', force: true });
  if (pre && pre.ok === false) return { ok: false, error: 'safety_copy_failed' };
  let files = 0; const emus = [];
  for (const [emu, labels] of Object.entries(man.emus)) {
    if (opts.emus && !opts.emus.includes(emu)) continue;
    let exe = null; try { exe = opts.emulatorPath(emu); } catch {}
    const current = exe ? locations(emu, exe, opts) : [];
    for (const label of Object.keys(labels)) {
      const src = path.join(dir, emu, label);
      if (!isDir(src)) continue;
      const now = current.find(c => c.label === label);
      const dest = now ? now.dir : labels[label].from;
      if (!dest || !path.isAbsolute(dest)) continue;
      for (const f of listFiles(src)) {
        const to = path.join(dest, f.rel);
        if (path.relative(dest, to).startsWith('..')) continue;
        try { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(path.join(src, f.rel), to); files++; } catch {}
      }
      if (!emus.includes(emu)) emus.push(emu);
    }
  }
  if (man.romSaves && typeof man.romSaves === 'object') {
    for (const [stored, fromDir] of Object.entries(man.romSaves)) {
      if (opts.emus && !opts.emus.includes(stored.split('/')[0])) continue;
      const src = path.join(dir, stored);
      const name = stored.split('__').pop();
      const to = fromDir && path.isAbsolute(fromDir) && name ? path.join(fromDir, name) : null;
      if (!to || path.relative(fromDir, to).startsWith('..')) continue;
      try { if (fs.statSync(src).isFile()) { fs.mkdirSync(fromDir, { recursive: true }); fs.copyFileSync(src, to); files++; } } catch {}
    }
  }
  return { ok: true, files, emus, safety: pre && pre.id };
}

// ---------- config + status ----------
function normalizeConfig(c) {
  c = c && typeof c === 'object' ? c : {};
  return { enabled: typeof c.enabled === 'boolean' ? c.enabled : DEFAULTS.enabled, keep: clampKeep(c.keep), dir: typeof c.dir === 'string' ? c.dir : '', weekly: typeof c.weekly === 'boolean' ? c.weekly : DEFAULTS.weekly };
}
function status(cfg, emulatorPathFn, o = {}) {
  const c = normalizeConfig(cfg);
  const root = c.dir || defaultRoot(o);
  const emus = {};
  for (const s of collect(emulatorPathFn, o)) (emus[s.emu] || (emus[s.emu] = [])).push({ label: s.label, sure: s.sure });
  const snaps = listSnapshots(root).map(({ fingerprint: _f, ...s }) => s);
  return { ok: true, config: c, root, found: emus, snapshots: snaps };
}

// Automatic runs: only when enabled, and at most one per minGapMs.
let lastAuto = 0;
// The cheap half of autoRun: decide whether a backup is due and claim the slot. No file work, so a
// caller that copies on a worker thread (main/lib/saves-backup-async.js) never touches the UI thread.
function autoDue(cfg, o = {}) {
  const c = normalizeConfig(cfg);
  if (!c.enabled) return { due: false, skipped: 'disabled' };
  const gap = o.minGapMs == null ? 10 * 60 * 1000 : o.minGapMs;
  const t = Date.now();
  if (t - lastAuto < gap) return { due: false, skipped: 'too_soon' };
  lastAuto = t;
  return { due: true, root: c.dir || undefined, keep: c.keep };
}

function autoRun(cfg, emulatorPathFn, o = {}) {
  const d = autoDue(cfg, o);
  if (!d.due) return { ok: true, skipped: d.skipped };
  return backup({ ...o, root: d.root || defaultRoot(o), keep: d.keep, kind: 'auto', emulatorPath: emulatorPathFn });
}
const _resetAuto = () => { lastAuto = 0; };

// Weekly cadence: due when enabled+weekly and the newest real snapshot is a week
// old or more (or none exists). An unchanged fingerprint still skips the copy, so
// a quiet week costs one fingerprint check, not a snapshot.
function weeklyDue(cfg, o = {}) {
  const c = normalizeConfig(cfg);
  if (!c.enabled || !c.weekly) return false;
  const now = o.now ? new Date(o.now).getTime() : Date.now();
  const last = listSnapshots(c.dir || defaultRoot(o)).find(s => s.kind !== 'pre-restore');
  if (!last || !last.at) return true;
  const at = Date.parse(last.at);
  return !isFinite(at) || now - at >= WEEK_MS;
}
function weeklyRun(cfg, emulatorPathFn, o = {}) {
  const c = normalizeConfig(cfg);
  if (!weeklyDue(c, o)) return { ok: true, skipped: 'not_due' };
  return backup({ ...o, root: c.dir || defaultRoot(o), keep: c.keep, kind: 'weekly', emulatorPath: emulatorPathFn });
}

module.exports = { removeSnapshots, locations, retroarchDirs, EMU_IDS, backup, restore, listSnapshots, rotate, status, autoDue, autoRun, weeklyDue, weeklyRun, normalizeConfig, defaultRoot, fingerprint, collect, clampKeep, DEFAULTS, WEEK_MS, _resetAuto };
