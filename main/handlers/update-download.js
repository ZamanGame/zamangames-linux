// IPC for the one-click update: update:dl:start (only ever invoked by the user's
// click after the consent dialog), update:dl:status, update:dl:cancel,
// update:dl:install (Windows only; the user already confirmed the install).
// Progress goes to the invoking window as 'update:dl-progress' events.
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');
const ud = require('../update-download');
const lock = require('../lib/update-lock');

const status = { state: 'idle', pct: 0, error: null, version: null, setup: null, portable: null };
let controller = null;
let workDir = null;

const cleanup = () => { if (workDir) { try { fs.rmSync(workDir, { recursive: true, force: true }); } catch { /* none */ } workDir = null; } };

// Portable swap script (Windows cmd). Pure text so it can be unit-tested on any OS.
// Fixes vs v1.0.12: user folders are excluded by FULL path (a bare "Data" name also matched
// resources\app\data, case-insensitively, so the app data was never updated); locked files retry
// briefly instead of 30 s x 1M; resources\app is backed up first and restored if the copy fails,
// then the old version is started again so a failed update never leaves a half-new install.
function buildPortableScript({ pid, appDir, exeDir, workDir }) {
  const esc = (x) => String(x).replace(/%/g, '%%'); // a literal percent in a path must not start a variable in a batch file
  exeDir = esc(exeDir); appDir = esc(appDir); workDir = esc(workDir); pid = String(pid).replace(/[^0-9]/g, '');
  const app = exeDir + '\\resources\\app', bak = exeDir + '\\resources\\app.bak';
  return [
    '@echo off',
    'chcp 65001 >nul', // the file is UTF-8; without this cmd reads it as the ANSI codepage and garbles non-Latin install paths
    'setlocal',
    'set "PID=' + pid + '"',
    ':wait',
    'tasklist /FI "PID eq %PID%" /FO CSV /NH | findstr /C:"\\"%PID%\\"" >nul',
    'if not errorlevel 1 (timeout /t 1 /nobreak >nul & goto wait)',
    'rd /s /q "' + bak + '" 2>nul',
    'robocopy "' + app + '" "' + bak + '" /MIR /R:2 /W:1 /NFL /NDL /NJH /NJS >nul',
    'robocopy "' + appDir + '" "' + exeDir + '" /E /R:2 /W:1 /NFL /NDL /NJH /NJS /XD "' + exeDir + '\\Data" "' + exeDir + '\\Emulators" "' + exeDir + '\\BIOS" >nul',
    'if errorlevel 8 goto failed',
    'robocopy "' + appDir + '\\resources\\app" "' + app + '" /MIR /R:2 /W:1 /NFL /NDL /NJH /NJS >nul', // mirror only resources\\app so files removed in the new version do not pile up (it is backed up above)
    'if errorlevel 8 goto failed',
    'rd /s /q "' + bak + '" 2>nul',
    'start "" "' + exeDir + '\\ZamanGames.exe"',
    'rd /s /q "' + workDir + '" 2>nul',
    'del "%~f0"',
    'exit /b 0',
    ':failed',
    'robocopy "' + bak + '" "' + app + '" /MIR /R:2 /W:1 /NFL /NDL /NJH /NJS >nul',
    'start "" "' + exeDir + '\\ZamanGames.exe"',
    'exit /b 1',
  ];
}

exports.register = (ipcMain) => {
  const { app } = require('electron');

  ipcMain.handle('update:dl:status', () => ({ ...status }));

  ipcMain.handle('update:dl:cancel', () => {
    if (controller) controller.abort();
    return true;
  });

  ipcMain.handle('update:dl:start', async (e) => {
    if (status.state === 'downloading' || status.state === 'verifying') return { ok: false, error: 'busy' };
    // U-05: one update at a time across windows and processes too, not only in this one. The lock
    // file holds our pid; a lock whose process is gone is stale and taken over.
    let lockDir = null;
    try { lockDir = app.getPath('userData'); } catch { lockDir = null; }
    if (lockDir) {
      const got = lock.acquire(lockDir);
      if (!got.ok) return { ok: false, error: got.reason === 'busy' ? 'busy' : 'lock_failed' };
    }
    try {
      return await startDownload(e);
    } finally {
      if (lockDir) { try { lock.release(lockDir); } catch { /* best effort */ } }
    }
  });

  // The download itself, kept separate so the lock above is released on every path out.
  async function startDownload(e) {
    cleanup();
    workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zg-update-'));
    controller = new AbortController();
    Object.assign(status, { state: 'downloading', pct: 0, error: null, version: null, setup: null, portable: null });
    const send = (o) => { try { e.sender.send('update:dl-progress', o); } catch { /* window gone */ } };
    const r = await ud.run(workDir, (stage, pct) => {
      const st = stage === 'download' ? 'downloading' : stage === 'verify' || stage === 'fetch' ? 'verifying' : 'ready';
      Object.assign(status, { state: st === 'ready' ? 'ready' : st, pct: pct || 0 });
      send({ state: status.state, pct: status.pct });
    }, { current: app.getVersion(), edition: require('../edition').current() }, controller.signal);
    controller = null;
    if (!r.ok) {
      const wasCancel = r.error === 'cancelled';
      Object.assign(status, { state: wasCancel ? 'idle' : 'error', pct: 0, error: wasCancel ? null : r.error });
      cleanup();
      send({ state: status.state, pct: 0, error: status.error });
      return r;
    }
    Object.assign(status, { state: 'ready', pct: 100, version: r.version, setup: r.setup || null, portable: r.portable ? { appDir: r.appDir, exe: r.exe } : null });
    // The download is verified: remember which version it is, so the next start can check whether that
    // build is really the one running (main/update-verify.js). Best effort, never blocks the result.
    try { require('../update-verify').recordTarget(app.getPath('userData'), r.version); } catch { /* none */ }
    send({ state: 'ready', pct: 100, version: r.version });
    return { ok: true, version: r.version };
  }

  ipcMain.handle('update:dl:install', () => {
    if (status.state !== 'ready' || process.platform !== 'win32') {
      if (status.state !== 'ready') return { ok: false, error: 'not_ready' };
      return { ok: false, error: 'windows_only' };
    }
    // Portable edition: swap the app tree in place via a helper cmd that waits for this
    // process to exit, copies the new build over the install dir (user folders Data/,
    // Emulators/ and BIOS/ are excluded, same preserve list as the NSIS hooks), then
    // relaunches ZamanGames.exe. The running exe is locked, so the app cannot copy itself.
    if (status.portable) {
      const exe = status.portable.exe;
      if (!exe || !fs.existsSync(exe)) return { ok: false, error: 'not_ready' };
      const exeDir = path.dirname(process.execPath);
      const script = path.join(os.tmpdir(), 'zg-update-' + Date.now() + '.cmd');
      const lines = buildPortableScript({ pid: process.pid, appDir: status.portable.appDir, exeDir, workDir });
      try { fs.writeFileSync(script, lines.join('\r\n')); } catch { return { ok: false, error: 'spawn_failed' }; }
      try {
        cp.spawn('cmd.exe', ['/c', script], { detached: true, stdio: 'ignore' }).unref();
      } catch { return { ok: false, error: 'spawn_failed' }; }
      status.state = 'installing';
      setTimeout(() => app.quit(), 400);
      return { ok: true };
    }
    if (!status.setup || !fs.existsSync(status.setup)) return { ok: false, error: 'not_ready' };
    try {
      cp.spawn(status.setup, ['/S'], { detached: true, stdio: 'ignore' }).unref();
    } catch { return { ok: false, error: 'spawn_failed' }; }
    status.state = 'installing';
    setTimeout(() => app.quit(), 400);
    return { ok: true };
  });
};
exports.buildPortableScript = buildPortableScript;
