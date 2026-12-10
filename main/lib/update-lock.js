// U-05: one update at a time. A small lock file in userData holds the holder's PID; a lock
// whose PID is dead is stale and taken over. Covers the double-click / two-window /
// cancel-then-reclick races around update:dl:start.
const fs = require('fs');
const path = require('path');

const lockFile = (userData) => path.join(userData, 'update.lock');

function pidAlive(pid, killFn) {
  const kill = killFn || ((p, s) => process.kill(p, s));
  try { kill(pid, 0); return true; } catch (e) { return !!(e && e.code === 'EPERM'); } // EPERM = exists, not ours
}

// Returns { ok: true } after writing our pid, or { ok: false, reason: 'busy'|'io', pid? }.
function acquire(userData, pid = process.pid, killFn) {
  const f = lockFile(userData);
  try {
    const other = parseInt(fs.readFileSync(f, 'utf8'), 10);
    if (Number.isInteger(other) && other > 0 && other !== pid && pidAlive(other, killFn)) {
      return { ok: false, reason: 'busy', pid: other };
    }
  } catch { /* no lock file or unreadable: treat as stale */ }
  try {
    fs.mkdirSync(userData, { recursive: true });
    fs.writeFileSync(f, String(pid));
  } catch { return { ok: false, reason: 'io' }; }
  return { ok: true };
}

// Only the holder releases; never break another process's lock. Returns whether it released.
function release(userData, pid = process.pid) {
  const f = lockFile(userData);
  try {
    const cur = parseInt(fs.readFileSync(f, 'utf8'), 10);
    if (String(cur) !== String(pid)) return false;
    fs.rmSync(f, { force: true });
    return true;
  } catch { return false; }
}

module.exports = { lockFile, acquire, release, pidAlive };
