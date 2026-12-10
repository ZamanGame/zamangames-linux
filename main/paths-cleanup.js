// Leftover sweep for Linux. Owner decision 2026-12-10 12:14 and 12:15 (relayed by the parent):
// leftovers that are no longer needed are DELETED, not moved, and nothing old is left behind. An
// earlier build moved them into a holding folder; that folder then sat on the disk forever, which
// is what this replaces. One age rule for everything: 24 hours.
//
// What may be deleted, and nothing else:
//   * a download work folder this app left in the temp folder (/tmp/zg-update-*) at least 24h old;
//   * a helper script this app left there (/tmp/zg-update-*.cmd|sh) at least 24h old;
//   * a holding folder from an older build (_cleanup-<date> or _legacy-<date>) at least 24h old;
//   * an update lock file whose process is gone (update.lock inside userData).
// What is never deleted: the kv .bak fallback (reported only), and anything that does not match one
// of those patterns to the letter - saves, states, playlists, configs, a downloaded release the user
// may still want. Nothing younger than 24h is ever touched, so a download running right now is safe.
// The one thing that stays on purpose is the kv .bak: it is not old data, it is the live fallback.
//
// Every deletion is one line in the log with the full path and the reason; a failure (permissions)
// is logged as "kept" with the reason and never stops the app. Deletion goes through
// main/lib/safe-delete.js, which refuses a path that is not strictly inside its root.
const fs = require('fs');
const os = require('os');
const path = require('path');

let LAST = [];

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const MIN_AGE_HOURS = 24; // nothing is touched before a day has passed; a download running now is safe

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
function plan({ tmpDir, userData, now = Date.now(), minAgeHours = MIN_AGE_HOURS } = {}) {
  const out = [];
  const ageHours = (ms) => Math.floor((now - ms) / HOUR);

  // The temp folder: our own download work folders and helper scripts from a run that is over.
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
      const hours = ageHours(s.mtimeMs);
      const kind = isWork ? 'tmp-update-dir' : 'tmp-update-script';
      if (hours < minAgeHours) {
        out.push({ path: full, kind, root: tmpDir, ageHours: hours, action: 'keep', why: 'younger than a day: a download may still be running' });
        continue;
      }
      out.push({
        path: full, kind, root: tmpDir, ageHours: hours,
        bytes: isWork ? dirBytes(full) : s.bytes,
        action: 'delete',
        why: 'a download work folder or helper script this app left in the temp folder ' + hours + ' hours ago; nothing reads it after the run that made it',
      });
    }
  }

  if (userData) {
    let ents = [];
    try { ents = fs.readdirSync(userData, { withFileTypes: true }); } catch { ents = []; }
    for (const e of ents) {
      const full = path.join(userData, e.name);
      const s = statOf(full);
      if (!s) continue;
      // A holding folder from an older build that moved leftovers instead of deleting them.
      if (e.isDirectory() && (/^_cleanup-/.test(e.name) || /^_legacy-/.test(e.name))) {
        const hours = ageHours(s.mtimeMs);
        if (hours >= minAgeHours) {
          out.push({ path: full, kind: 'holding-dir', root: userData, ageHours: hours, bytes: dirBytes(full), action: 'delete', why: 'a holding folder from an older build, ' + hours + ' hours old; this build deletes leftovers instead of keeping them' });
        } else {
          out.push({ path: full, kind: 'holding-dir', root: userData, ageHours: hours, action: 'keep', why: 'younger than a day: the user may still be looking through it' });
        }
      }
      // An update lock whose process is gone.
      if (e.isFile() && e.name === 'update.lock') {
        let pid = NaN;
        try { pid = parseInt(fs.readFileSync(full, 'utf8'), 10); } catch { pid = NaN; }
        if (pidAlive(pid)) out.push({ path: full, kind: 'update-lock', root: userData, pid, action: 'keep', why: 'a live process holds the update lock' });
        else out.push({ path: full, kind: 'update-lock', root: userData, pid: Number.isInteger(pid) ? pid : null, action: 'delete', why: 'update lock left behind by a process that is gone' });
      }
    }
    // Reported only: the kv .bak is the fallback that keeps a corrupt store from starting empty.
    for (const name of ['data.json.bak', 'data.bak.json']) {
      const full = path.join(userData, name);
      if (statOf(full)) out.push({ path: full, kind: 'kv-backup', root: userData, action: 'keep', why: 'the fallback copy of the settings file; the app reads it when the main file is corrupt, so it stays' });
    }
  }
  return out;
}

// Carry out the planned deletions. A failure is logged on the item, never thrown.
function apply(items) {
  let deleted = 0, bytes = 0;
  const safe = require('./lib/safe-delete');
  for (const it of items) {
    if (it.action !== 'delete') continue;
    try {
      // safe-delete refuses a path that is not strictly inside the root, and the root itself.
      safe.rmInside(it.root, it.path);
      it.action = 'deleted'; deleted++;
      bytes += it.bytes || 0;
    } catch (e) {
      it.action = 'kept';
      it.why += ' (delete failed: ' + String((e && e.code) || (e && e.message) || e) + ')';
    }
  }
  return { deleted, bytes };
}

// Run at startup, after the log exists. Never throws.
function sweep(opts = {}) {
  const log = (ev, o) => { try { require('./applog').log(ev, o); } catch { /* log only */ } };
  try {
    const tmpDir = opts.tmpDir !== undefined ? opts.tmpDir : os.tmpdir();
    const userData = opts.userData !== undefined ? opts.userData : userDataDir();
    const items = plan({ tmpDir, userData, now: opts.now, minAgeHours: opts.minAgeHours });
    const r = opts.dryRun ? { deleted: 0, bytes: 0 } : apply(items);
    LAST = items;
    for (const it of items) {
      log('paths.cleanup', {
        kind: it.kind, action: it.action, path: it.path,
        bytes: it.bytes == null ? '' : it.bytes,
        ageHours: it.ageHours == null ? '' : it.ageHours,
        why: it.why,
      });
    }
    const kept = items.filter((i) => i.action !== 'deleted').length;
    if (items.length) {
      // One line the user actually reads in the log page; the per-item lines above carry the detail.
      log('paths.cleanup.summary', {
        deleted: r.deleted, kept, freed: r.bytes,
        freedMb: Math.round((r.bytes / (1024 * 1024)) * 10) / 10,
      });
      // And one plain line for whatever is still on the disk, with the reason it stays.
      const leftKinds = [...new Set(items.filter((i) => i.action !== 'deleted').map((i) => i.kind))];
      if (leftKinds.length) {
        log('paths.cleanup.left', {
          kinds: leftKinds.join(','),
          why: leftKinds.includes('kv-backup')
            ? 'the settings .bak stays on purpose: it is the live fallback the app reads when the main settings file is corrupt, not old data'
            : 'younger than a day: it may belong to something still running',
        });
      }
    } else {
      log('paths.cleanup', { kind: 'none', action: 'none', why: 'no leftover found in ' + [tmpDir, userData].filter(Boolean).join(' | ') });
    }
    return { ok: true, items, deleted: r.deleted, bytes: r.bytes, kept };
  } catch (e) {
    log('paths.cleanup', { kind: 'error', action: 'none', why: String((e && e.message) || e).slice(0, 160) });
    return { ok: false, items: LAST, deleted: 0, bytes: 0 };
  }
}

// The same list as plain lines, for a report the user can read.
function lines() {
  if (!LAST.length) return ['leftovers: none found'];
  return LAST.map((it) => [it.kind, it.action, it.path, it.bytes != null ? it.bytes + 'B' : '', it.why].filter(Boolean).join(' | '));
}

module.exports = { sweep, plan, apply, lines, last: () => LAST, MIN_AGE_HOURS };
