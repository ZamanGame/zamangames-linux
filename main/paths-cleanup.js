// Leftover sweep for Linux (ported from the Windows 1.0.130 main/paths-cleanup.js, adapted to the
// folders this edition actually creates). Runs once after startup settles.
//
// Rules that make it safe to run at every start:
//   * NOTHING IS DELETED. Every leftover is moved into <userData>/_cleanup-<date>/ and the log says where.
//   * Only things this app itself wrote and provably no longer reads are moved: a download work dir or
//     its helper script left in the temp folder by a crash, an old _legacy-<date> folder from a previous
//     sweep, and an update lock file whose process is gone.
//   * Anything that could hold something the user set by hand is only REPORTED, never moved: the kv .bak
//     fallback, a data.json, saves, states, a downloaded release the user may still want.
// Every decision is one line in the app log (event "paths.cleanup").
const fs = require('fs');
const os = require('os');
const path = require('path');

let LAST = [];

const DAY = 24 * 60 * 60 * 1000;
const TMP_MAX_AGE_DAYS = 1;      // a download work dir older than a day is from a crashed run
const LEGACY_MAX_AGE_DAYS = 30;  // a previous sweep's holding folder

function statOf(p) {
  try { const s = fs.statSync(p); return { dir: s.isDirectory(), bytes: s.isDirectory() ? null : s.size, mtimeMs: s.mtimeMs }; } catch { return null; }
}

function dirBytes(dir, limit = 20000) {
  let total = 0;
  const walk = (d, depth) => {
    if (depth > 6) return;
    let ents; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      if (limit-- <= 0) return;
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full, depth + 1);
      else { const s = statOf(full); if (s) total += s.bytes || 0; }
    }
  };
  walk(dir, 0);
  return total;
}

function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return !!(e && e.code === 'EPERM'); }
}

function userDataDir() {
  if (process.env.GH_USERDATA) return process.env.GH_USERDATA;
  try { const { app } = require('electron'); if (app && typeof app.getPath === 'function') return app.getPath('userData'); } catch { /* not under Electron */ }
  return null;
}

// What we would do, without doing it. Pure enough to unit-test: no clock of its own.
function plan({ tmpDir, userData, now = Date.now(), tmpMaxAgeDays = TMP_MAX_AGE_DAYS, legacyMaxAgeDays = LEGACY_MAX_AGE_DAYS } = {}) {
  const out = [];
  const stamp = new Date(now).toISOString().slice(0, 10);
  const dest = userData ? path.join(userData, '_cleanup-' + stamp) : null;
  const destFor = (p) => dest && path.join(dest, path.basename(path.dirname(p)) + '-' + path.basename(p));
  const ageDays = (ms) => Math.floor((now - ms) / DAY);

  // The temp folder: our own download work dirs and helper scripts from a run that crashed.
  if (tmpDir) {
    let ents = [];
    try { ents = fs.readdirSync(tmpDir, { withFileTypes: true }); } catch { ents = []; }
    for (const e of ents) {
      const name = e.name;
      const full = path.join(tmpDir, name);
      const isWork = e.isDirectory() && /^zg-update-/.test(name);
      const isScript = e.isFile() && /^zg-update-.*\.(cmd|sh)$/.test(name);
      if (!isWork && !isScript) continue;
      const s = statOf(full);
      if (!s) continue;
      const days = ageDays(s.mtimeMs);
      const kind = isWork ? 'tmp-update-dir' : 'tmp-update-script';
      if (days < tmpMaxAgeDays) {
        out.push({ path: full, kind, ageDays: days, action: 'keep', why: 'from a run that may still be going; a day has to pass before it counts as left behind' });
        continue;
      }
      out.push({
        path: full, kind, ageDays: days,
        bytes: isWork ? dirBytes(full) : s.bytes,
        action: dest ? 'move' : 'keep',
        dest: destFor(full),
        why: 'a download work folder or helper script this app left in the temp folder; nothing reads it after the run that made it',
      });
    }
  }

  if (userData) {
    // A previous sweep's holding folder, once it is old enough that nobody is looking for it.
    let ents = [];
    try { ents = fs.readdirSync(userData, { withFileTypes: true }); } catch { ents = []; }
    for (const e of ents) {
      const full = path.join(userData, e.name);
      const s = statOf(full);
      if (!s) continue;
      if (e.isDirectory() && /^_legacy-/.test(e.name)) {
        const days = ageDays(s.mtimeMs);
        if (days >= legacyMaxAgeDays) {
          out.push({ path: full, kind: 'legacy-dir', ageDays: days, bytes: dirBytes(full), action: dest ? 'move' : 'keep', dest: destFor(full), why: 'a holding folder from an older sweep, untouched for ' + days + ' days' });
        } else {
          out.push({ path: full, kind: 'legacy-dir', ageDays: days, action: 'keep', why: 'still recent: the user may be looking through it' });
        }
      }
      // An update lock whose process is gone. Reported, then released by the update flow itself;
      // moving it here keeps the next update check from waiting on a dead pid.
      if (e.isFile() && e.name === 'update.lock') {
        let pid = NaN;
        try { pid = parseInt(fs.readFileSync(full, 'utf8'), 10); } catch { pid = NaN; }
        if (pidAlive(pid)) out.push({ path: full, kind: 'update-lock', pid, action: 'keep', why: 'a live process holds the update lock' });
        else out.push({ path: full, kind: 'update-lock', pid: Number.isInteger(pid) ? pid : null, action: dest ? 'move' : 'keep', dest: destFor(full), why: 'update lock left behind by a process that is gone' });
      }
    }
    // Reported only: the kv .bak is the fallback that keeps a corrupt store from starting empty.
    for (const name of ['data.json.bak', 'data.bak.json']) {
      const full = path.join(userData, name);
      if (statOf(full)) out.push({ path: full, kind: 'kv-backup', action: 'keep', why: 'the fallback copy of the settings file; the app reads it when the main file is corrupt, so it stays' });
    }
  }
  return out;
}

function apply(items) {
  let moved = 0;
  for (const it of items) {
    if (it.action !== 'move' || !it.dest) continue;
    try {
      fs.mkdirSync(path.dirname(it.dest), { recursive: true });
      fs.renameSync(it.path, it.dest);
      it.action = 'moved'; moved++;
    } catch (e) {
      it.action = 'kept';
      it.why += ' (move failed: ' + String((e && e.code) || e) + ')';
    }
  }
  return moved;
}

// Run at startup, after the log exists. Never throws, never deletes.
function sweep(opts = {}) {
  const log = (ev, o) => { try { require('./applog').log(ev, o); } catch { /* log only */ } };
  try {
    const tmpDir = opts.tmpDir !== undefined ? opts.tmpDir : os.tmpdir();
    const userData = opts.userData !== undefined ? opts.userData : userDataDir();
    const items = plan({ tmpDir, userData, now: opts.now, tmpMaxAgeDays: opts.tmpMaxAgeDays, legacyMaxAgeDays: opts.legacyMaxAgeDays });
    const moved = opts.dryRun ? 0 : apply(items);
    LAST = items;
    for (const it of items) {
      log('paths.cleanup', {
        kind: it.kind, action: it.action, path: it.path,
        bytes: it.bytes == null ? '' : it.bytes,
        ageDays: it.ageDays == null ? '' : it.ageDays,
        to: it.action === 'moved' ? it.dest : '', why: it.why,
      });
    }
    if (!items.length) log('paths.cleanup', { kind: 'none', action: 'none', why: 'no leftover found in ' + [tmpDir, userData].filter(Boolean).join(' | ') });
    return { ok: true, items, moved };
  } catch (e) {
    log('paths.cleanup', { kind: 'error', action: 'none', why: String((e && e.message) || e).slice(0, 160) });
    return { ok: false, items: LAST, moved: 0 };
  }
}

// The same list as plain lines, for the report the user can read.
function lines() {
  if (!LAST.length) return ['leftovers: none found'];
  return LAST.map((it) => [it.kind, it.action, it.path, it.bytes != null ? it.bytes + 'B' : '', it.why].filter(Boolean).join(' | '));
}

module.exports = { sweep, plan, apply, lines, last: () => LAST, TMP_MAX_AGE_DAYS, LEGACY_MAX_AGE_DAYS };
