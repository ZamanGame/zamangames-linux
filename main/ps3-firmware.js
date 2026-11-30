'use strict';
// PS3 firmware import helper. The app never downloads, hosts or links firmware or keys.
// The user picks a PS3UPDAT.PUP they already own; RPCS3 installs it itself (--installfw).
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const PUP_MAGIC = Buffer.from('SCEUF'); // PUP header magic
const MIN_PUP_BYTES = 100 * 1024 * 1024; // real firmware is ~190MB+; guards against wrong files

function checkPupFile(file) {
  if (!file || typeof file !== 'string') return { ok: false, code: 'no-file' };
  let st;
  try { st = fs.statSync(file); } catch { return { ok: false, code: 'missing' }; }
  if (!st.isFile()) return { ok: false, code: 'not-a-file' };
  if (!/\.pup$/i.test(file)) return { ok: false, code: 'not-pup' };
  if (st.size < MIN_PUP_BYTES) return { ok: false, code: 'too-small' };
  const fd = fs.openSync(file, 'r');
  try {
    const b = Buffer.alloc(PUP_MAGIC.length);
    fs.readSync(fd, b, 0, b.length, 0);
    if (!b.equals(PUP_MAGIC)) return { ok: false, code: 'bad-header' };
  } finally { fs.closeSync(fd); }
  return { ok: true, code: 'ok', size: st.size };
}

// RPCS3 writes the installed version to dev_flash/vsh/etc/version.txt
function readInstalled(rpcs3Dir) {
  const flash = path.join(rpcs3Dir || '', 'dev_flash');
  const ver = path.join(flash, 'vsh', 'etc', 'version.txt');
  const hasSys = fs.existsSync(path.join(flash, 'sys'));
  let version = null;
  try {
    const m = /release:(\d+\.\d+)/.exec(fs.readFileSync(ver, 'utf8'));
    version = m ? m[1] : null;
  } catch { /* not installed */ }
  return { installed: hasSys && !!version, version };
}

// Status for the needs page. Never includes a download target.
function getStatus(rpcs3Dir) {
  const s = readInstalled(rpcs3Dir);
  return s.installed
    ? { state: 'ok', version: s.version }
    : { state: 'missing', action: 'import-own-firmware' };
}

function installWithRpcs3(rpcs3Exe, pupFile, { spawnFn = spawn, timeoutMs = 10 * 60 * 1000 } = {}) {
  const c = checkPupFile(pupFile);
  if (!c.ok) return Promise.resolve({ ok: false, code: c.code });
  return new Promise((resolve) => {
    let done = false;
    const fin = (r) => { if (!done) { done = true; clearTimeout(t); resolve(r); } };
    const p = spawnFn(rpcs3Exe, ['--installfw', pupFile], { stdio: 'ignore' });
    const t = setTimeout(() => { try { p.kill(); } catch {} fin({ ok: false, code: 'timeout' }); }, timeoutMs);
    p.on('error', () => fin({ ok: false, code: 'spawn-failed' }));
    p.on('exit', (code) => fin(code === 0 ? { ok: true, code: 'ok' } : { ok: false, code: 'rpcs3-exit-' + code }));
  });
}

// Full flow: validate -> RPCS3 installs -> verify installed state.
async function importFirmware({ rpcs3Exe, rpcs3Dir, pupFile, spawnFn }) {
  const r = await installWithRpcs3(rpcs3Exe, pupFile, { spawnFn });
  if (!r.ok) return r;
  const s = readInstalled(rpcs3Dir);
  return s.installed ? { ok: true, code: 'ok', version: s.version } : { ok: false, code: 'verify-failed' };
}

// ---- libretro core flow ----
// The rpcs3 core owns no --installfw: per docs.libretro.com/library/rpcs3/ it looks for the PUP as
// system/rpcs3/PS3UPDAT.PUP (or system/PS3UPDAT.PUP, system/rpcs3/firmware/PS3UPDAT.PUP) and installs
// it the first time content loads. Everything the core reads/writes lives in system/rpcs3/, laid out
// the standalone way, so readInstalled() works unchanged on that folder.
function coreDir(raSystemDir) { return path.join(raSystemDir || '', 'rpcs3'); }

// Validate + copy the user's own PUP into the core's staging path. Never downloads anything.
function stageForCore(raSystemDir, pupFile) {
  const c = checkPupFile(pupFile);
  if (!c.ok) return { ok: false, code: c.code };
  const dst = path.join(coreDir(raSystemDir), 'PS3UPDAT.PUP');
  try {
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    if (!fs.existsSync(dst)) fs.copyFileSync(pupFile, dst);
    return { ok: true, code: 'staged', file: dst };
  } catch (e) { return { ok: false, code: 'copy-failed', error: String(e && e.message || e) }; }
}

// Boot-readiness under the core: installed firmware, or a staged PUP (first boot installs it, slowly).
function coreReady(raSystemDir) {
  const inst = readInstalled(coreDir(raSystemDir));
  if (inst.installed) return { ready: true, installed: true, version: inst.version };
  let staged = false;
  try { staged = fs.statSync(path.join(coreDir(raSystemDir), 'PS3UPDAT.PUP')).size >= MIN_PUP_BYTES; } catch { /* not staged */ }
  return staged ? { ready: true, staged: true } : { ready: false };
}

// Wiring sketch (main/ipc): ipcMain.handle('ps3fw:status', (_e, dir) => getStatus(dir));
//   ipcMain.handle('ps3fw:import', async () => { const f = await dialog.showOpenDialog({filters:[{name:'PS3 firmware',extensions:['pup']}],properties:['openFile']}); ... importFirmware(...) });
module.exports = { checkPupFile, readInstalled, getStatus, installWithRpcs3, importFirmware, stageForCore, coreReady, coreDir, PUP_MAGIC, MIN_PUP_BYTES };
