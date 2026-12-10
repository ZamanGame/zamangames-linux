// Leftover emulator processes from a run that ended badly (Linux port of the Windows stale-emu helper).
//
// The Windows log (2026-12-06 19:05) showed an RPCS3 from an earlier run still holding the core's P2P
// port, and the new core dying three seconds in with EADDRINUSE. The same can happen on Linux: the app
// is closed or crashes while an emulator keeps running, and the next launch fights it for the port, the
// audio device and the save files.
//
// Linux has no taskkill by image name, and killing anything called "retroarch" would be wrong: the user
// may have their own RetroArch open. So a stray is only a process that
//   * is not one of our live sessions, and
//   * runs the emulator binary this app launched (its cmdline points at our own path),
// and it is stopped with SIGTERM - the same signal the stop button sends - never SIGKILL.
const fs = require('fs');
const path = require('path');

// Read one process's argv from /proc/<pid>/cmdline. Injectable for tests.
function cmdlineOf(pid, read) {
  try {
    const raw = read ? read(pid) : fs.readFileSync('/proc/' + pid + '/cmdline', 'utf8');
    return String(raw || '').split('\0').filter(Boolean);
  } catch { return null; }
}

function pidList(procDir, readdir) {
  try {
    const names = readdir ? readdir(procDir) : fs.readdirSync(procDir);
    return names.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n > 0);
  } catch { return []; }
}

// Strays: our own emulator binary, not a live session. `exePath` is the binary we launch; `running`
// is a Set/array of pids our session table owns.
function findStray(opts = {}) {
  const exePath = String(opts.exePath || '');
  if (!exePath) return [];
  const exeName = path.basename(exePath);
  const live = new Set((opts.running || []).map(Number));
  const self = process.pid;
  const out = [];
  for (const pid of pidList(opts.procDir || '/proc', opts.readdir)) {
    if (pid === self || live.has(pid)) continue;
    const argv = cmdlineOf(pid, opts.readCmdline);
    if (!argv || !argv.length) continue;
    // The exact binary we launched, and nothing else: not the user's own RetroArch installed
    // somewhere else (same file name, different path) and not a process that merely mentions it.
    if (path.basename(argv[0]) !== exeName) continue;
    if (argv[0] !== exePath) continue;
    out.push({ pid, cmdline: argv.join(' ').slice(0, 200) });
  }
  return out;
}

// Stop them: SIGTERM first, and the caller decides whether to escalate after the emulator had time to
// write its saves. Returns what was found and what the signal was accepted for.
function killStray(opts = {}) {
  const found = findStray(opts);
  const kill = opts.kill || ((pid, sig) => process.kill(pid, sig));
  const killed = [];
  for (const s of found) {
    try { kill(s.pid, 'SIGTERM'); killed.push(s.pid); } catch { /* already gone, or not ours */ }
  }
  return { found: found.map((s) => s.pid), killed };
}

module.exports = { findStray, killStray, cmdlineOf };
