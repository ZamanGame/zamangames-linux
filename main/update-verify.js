// Post-update start verification for Linux (ported from the Windows 1.0.130 main/update-verify.js,
// adapted to the way this edition updates).
//
// On Windows the app swaps its own files through a helper that keeps resources\app.bak and waits for
// the new build to prove it started by writing a marker. On Linux there is no in-app install: the user
// replaces the AppImage (or the tarball tree) himself after the app downloaded and verified a release.
// So the same question is asked with what is available: when a verified download finishes we record the
// version it was for, and on the next start we compare it with the version that is actually running.
//
//   record + same version  -> the update landed: clear the record, log "matched".
//   record + other version -> the running build is not the one that was downloaded: log the reason,
//                             keep an update-failed.txt so it survives a crash, and report it once.
//   no record              -> normal start, nothing to do.
// A leftover failure file from an earlier run outranks everything and is reported the same way.
const fs = require('fs');
const path = require('path');

const RECORD = 'update-target.json';
const FAILED = 'update-failed.txt';

let LAST = { state: 'none', rolledBack: null };

function paths(userData) {
  return { record: path.join(userData, RECORD), failed: path.join(userData, FAILED) };
}

function readRecord(userData) {
  try {
    const j = JSON.parse(fs.readFileSync(paths(userData).record, 'utf8'));
    return j && typeof j.version === 'string' && j.version ? { version: j.version, at: j.at || null } : null;
  } catch { return null; }
}

// Written when a download finished and its checksum matched. That version is what the user is about to
// put in place, so it is the thing the next start is checked against.
function recordTarget(userData, version, now = new Date().toISOString()) {
  if (!userData || !version) return false;
  try {
    fs.mkdirSync(userData, { recursive: true });
    fs.writeFileSync(paths(userData).record, JSON.stringify({ version: String(version), at: now }));
    return true;
  } catch { return false; }
}

// Pure decision, unit-tested.
function decide({ record, failed, current }) {
  if (failed) return 'report-rollback';
  if (!record || !record.version) return 'none';
  if (String(record.version) === String(current)) return 'matched';
  return 'mismatch';
}

function rm(f) { try { fs.rmSync(f, { force: true }); } catch { /* none */ } }

// Runs once at startup, after the log exists. Never throws.
function onAppStart({ app, userData, log } = {}) {
  const say = (ev, o) => { try { (log || require('./applog').log)(ev, o); } catch { /* log only */ } };
  try {
    const dir = userData || (app && app.getPath ? app.getPath('userData') : null);
    if (!dir) { LAST = { state: 'none', rolledBack: null }; return LAST; }
    const p = paths(dir);
    const current = app && app.getVersion ? app.getVersion() : '0.0.0';
    const record = readRecord(dir);
    const failedExists = fs.existsSync(p.failed);
    const state = decide({ record, failed: failedExists, current });
    if (state === 'report-rollback') {
      let reason = 'unknown';
      try { reason = String(fs.readFileSync(p.failed, 'utf8')).trim().slice(0, 80) || 'unknown'; } catch { /* none */ }
      rm(p.failed); rm(p.record);
      LAST = { state, rolledBack: reason };
      say('update.rolledback', { reason, version: current, source: 'previous-run' });
      return LAST;
    }
    if (state === 'none') { LAST = { state, rolledBack: null }; return LAST; }
    if (state === 'matched') {
      rm(p.record);
      LAST = { state, rolledBack: null, version: current };
      say('update.verify', { step: 'matched', version: current });
      return LAST;
    }
    // mismatch: the build that is running is not the one that was downloaded and verified.
    const want = String(record.version);
    const reason = 'version_mismatch_want_' + want + '_ran_' + current;
    try { fs.writeFileSync(p.failed, reason); } catch { /* best effort */ }
    rm(p.record);
    LAST = { state, rolledBack: reason, want, ran: current };
    say('update.rolledback', { reason, want, ran: current });
    return LAST;
  } catch (e) {
    LAST = { state: 'error', rolledBack: null, why: String((e && e.message) || e).slice(0, 120) };
    say('update.verify', { step: 'error', why: LAST.why });
    return LAST;
  }
}

// What the UI asks for: was the last update reported as not landed? Reported once, then cleared.
function state(userData) {
  const out = { ...LAST };
  if (userData) rm(paths(userData).failed);
  return out;
}

module.exports = { onAppStart, decide, paths, recordTarget, readRecord, state, RECORD, FAILED };
