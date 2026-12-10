// Background update check while the app is closed (owner 2026-12-07 23:01 on Windows: he wants to hear
// about a release without opening the app). The Linux edition uses a systemd --user timer: no root, no
// install step, and it runs the same binary with --check-updates at login and every fifteen minutes.
// When systemctl is missing or the user session has no systemd, it falls back to an XDG autostart entry,
// which checks once at login; the log says which of the two is in place so the difference is never silent.
//
// The unit points at the .AppImage file itself when the app runs from one (process.execPath is a path
// inside the temporary mount and is gone after the run), which is what makes the cadence survive.
const fs = require('fs');
const os = require('os');
const path = require('path');

const UNIT = 'zamangames-update-check';
const EVERY_MINUTES = 15;

function paths(home) {
  const cfg = path.join(home || os.homedir(), '.config');
  return {
    service: path.join(cfg, 'systemd', 'user', UNIT + '.service'),
    timer: path.join(cfg, 'systemd', 'user', UNIT + '.timer'),
    autostart: path.join(cfg, 'autostart', UNIT + '.desktop'),
  };
}

// systemd splits ExecStart on spaces, so a path with a space has to be quoted.
const q = (p) => '"' + String(p == null ? '' : p).replace(/"/g, '\\"') + '"';

function serviceUnit(exe) {
  if (!exe) throw new Error('exe required');
  return [
    '[Unit]',
    'Description=Zaman Games update check',
    '',
    '[Service]',
    'Type=oneshot',
    'ExecStart=' + q(exe) + ' --check-updates',
    'Nice=10',
    '',
  ].join('\n');
}

function timerUnit(minutes = EVERY_MINUTES) {
  return [
    '[Unit]',
    'Description=Zaman Games update check every ' + minutes + ' minutes',
    '',
    '[Timer]',
    'OnStartupSec=1min',
    'OnUnitActiveSec=' + minutes + 'min',
    'AccuracySec=1min',
    'Persistent=false',
    '',
    '[Install]',
    'WantedBy=timers.target',
    '',
  ].join('\n');
}

function desktopEntry(exe) {
  return [
    '[Desktop Entry]',
    'Type=Application',
    'Name=Zaman Games update check',
    'Comment=Checks for a new Zaman Games release once at login',
    'Exec=' + q(exe) + ' --check-updates',
    'Terminal=false',
    'NoDisplay=true',
    'X-GNOME-Autostart-enabled=true',
    '',
  ].join('\n');
}

function run(o, args) {
  return new Promise((resolve) => {
    const spawn = o.spawn || require('child_process').execFile;
    try {
      spawn(o.systemctl || 'systemctl', args, { timeout: 15000 }, (err, stdout, stderr) => {
        resolve({ ok: !err, code: err && typeof err.code === 'number' ? err.code : err ? 1 : 0, out: String(stdout || ''), err: String(stderr || '') });
      });
    } catch (e) { resolve({ ok: false, code: 1, out: '', err: String((e && e.message) || e) }); }
  });
}

const writeFile = (f, text) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };

// Register the timer (or the autostart fallback). Idempotent: writing the same units and enabling an
// already-enabled timer changes nothing, so this can run at every start.
async function register(o = {}) {
  const exe = o.exe || process.env.APPIMAGE || process.execPath;
  const p = paths(o.home);
  try {
    writeFile(p.service, serviceUnit(exe));
    writeFile(p.timer, timerUnit(o.everyMinutes));
  } catch (e) {
    return { ok: false, error: 'write_failed', why: String((e && e.message) || e) };
  }
  const reload = await run(o, ['--user', 'daemon-reload']);
  const enable = reload.ok ? await run(o, ['--user', 'enable', '--now', UNIT + '.timer']) : reload;
  if (enable.ok) {
    // A leftover autostart entry from an earlier fallback would double the checks; the timer is better.
    try { fs.rmSync(p.autostart, { force: true }); } catch { /* none */ }
    return { ok: true, mode: 'timer', name: UNIT };
  }
  // No usable systemd user session: check once at login instead of every fifteen minutes.
  try { writeFile(p.autostart, desktopEntry(exe)); }
  catch (e) { return { ok: false, error: 'write_failed', why: String((e && e.message) || e) }; }
  return { ok: true, mode: 'autostart', name: UNIT, why: (enable.err || enable.out || 'systemctl failed').slice(0, 160) };
}

async function unregister(o = {}) {
  const p = paths(o.home);
  await run(o, ['--user', 'disable', '--now', UNIT + '.timer']);
  for (const f of [p.service, p.timer, p.autostart]) { try { fs.rmSync(f, { force: true }); } catch { /* none */ } }
  await run(o, ['--user', 'daemon-reload']);
  return { ok: true };
}

async function status(o = {}) {
  const p = paths(o.home);
  const installed = fs.existsSync(p.timer) || fs.existsSync(p.autostart);
  const r = await run(o, ['--user', 'is-active', UNIT + '.timer']);
  return {
    ok: true,
    registered: installed,
    mode: fs.existsSync(p.timer) ? 'timer' : fs.existsSync(p.autostart) ? 'autostart' : 'none',
    active: String(r.out || '').trim() === 'active',
  };
}

// Called once at startup: make sure the background check exists, and log which mode it ended up in.
async function ensure(o = {}) {
  const log = o.log || (() => {});
  const s = await status(o);
  if (s.registered) { log('update-task.present', { mode: s.mode, active: s.active }); return s; }
  const r = await register(o);
  log('update-task.register', r);
  return r;
}

module.exports = { UNIT, EVERY_MINUTES, paths, serviceUnit, timerUnit, desktopEntry, register, unregister, status, ensure };
