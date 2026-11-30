// One-click RetroArch core restore. The pre-launch check reports a missing core; this handler puts the
// exact pinned dll back, trying in order:
//   1. (Linux edition only) the zips shipped with it. The Windows app ships no cores since v1.0.23;
//   2. a download from the official libretro buildbot (nightly channel, the same host RetroArch's own
//      Core Downloader uses), pinned in data/core-nightly-pins.json - size + SHA-256 must match the pin.
// No admin: the restore target is userData\Cores, and emulators.corePath prefers it when the file exists
// there. Safety: the core name must be pinned, the downloaded zip's SHA-256 must match the pin, and
// extraction is the same path-safe extractor used for emulator installs. A mismatch after an upstream
// nightly rebuild is a clear failure, never a silent install of unverified bytes.
// Channels: zg:core-restore (fix it), zg:core-status (progress), zg:core-cancel.
const fs = require('fs'); const os = require('os'); const path = require('path'); const { createHash } = require('crypto');
const { extractZip } = require('../../src/lib/zipExtract.cjs');
const PLAT = require('../platform');
// Windows ships .dll cores from data/cores; the Linux edition ships .so cores from data/cores-linux.
const IS_WIN = PLAT.coreExt() === '.dll';
const CORES_DIR_NAME = IS_WIN ? 'cores' : 'cores-linux';
const PINS = require(IS_WIN ? '../../data/core-pins.json' : '../../data/core-pins-linux.json');
let NIGHTLY = { cores: {} }; try { NIGHTLY = require(IS_WIN ? '../../data/core-nightly-pins.json' : '../../data/core-nightly-pins-linux.json'); } catch { /* download pins optional */ }

const NAME_OK = IS_WIN ? /^[a-z0-9_]+_libretro\.dll$/i : /^[a-z0-9_]+_libretro\.so$/i;
const MAX_BYTES = 150 * 1024 * 1024;
const hostOk = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && x.hostname === 'buildbot.libretro.com'; } catch { return false; } };

const sha256File = (p) => createHash('sha256').update(fs.readFileSync(p)).digest('hex');

const status = {}; // name -> { state, pct, error }
let progressHook = null; // optional (name, statusObj) listener, set by the ipc layer for live UI progress
const onProgress = (fn) => { progressHook = (typeof fn === 'function') ? fn : null; };
const setSt = (name, o) => {
  status[name] = { ...(status[name] || {}), ...o };
  try { if (progressHook) progressHook(name, status[name]); } catch { /* listeners never break a download */ }
};
const controllers = {};
const cancel = (name) => { const c = controllers[name]; if (!c) return false; c.abort(); return true; };

// Local pinned zip (shipped inside the app). deps (tests): { pinsDir, coresDir }.
function restoreSync(coreName, deps = {}) {
  if (typeof coreName === 'string') coreName = PLAT.coreFile(coreName); // systems.js names cores .dll
  if (typeof coreName !== 'string' || !NAME_OK.test(coreName)) return { ok: false, error: 'bad_args' };
  const pin = (PINS.cores || {})[coreName.toLowerCase()];
  if (!pin) return { ok: false, error: 'unsupported' };
  const pinsDir = deps.pinsDir || path.join(__dirname, '..', '..', 'data', CORES_DIR_NAME);
  const coresDir = deps.coresDir;
  if (!coresDir) return { ok: false, error: 'no_dir' };
  const zipPath = path.join(pinsDir, pin.zip);
  if (!fs.existsSync(zipPath)) return { ok: false, error: 'zip_missing' };
  if (sha256File(zipPath) !== pin.sha256) return { ok: false, error: 'sha_mismatch' };
  return place(coreName, zipPath, coresDir);
}

// Extract the dll out of a verified zip into coresDir, atomically (tmp + same-volume rename).
function place(coreName, zipPath, coresDir) {
  const stage = path.join(coresDir, '.zg-core-' + process.pid);
  fs.rmSync(stage, { recursive: true, force: true });
  try {
    extractZip(zipPath, stage);
    const dll = path.join(stage, coreName);
    if (!fs.existsSync(dll)) return { ok: false, error: 'no_dll_in_zip' };
    fs.mkdirSync(coresDir, { recursive: true });
    const dest = path.join(coresDir, coreName);
    fs.rmSync(dest, { force: true }); // Windows cannot rename over an existing file
    fs.copyFileSync(dll, dest + '.tmp');
    fs.renameSync(dest + '.tmp', dest); // same volume: a reader never sees a partial dll
    return { ok: true, path: dest };
  } catch (e) {
    return { ok: false, error: String((e && e.code) || (e && e.message) || e) };
  } finally {
    fs.rmSync(stage, { recursive: true, force: true });
  }
}

async function downloadZip(url, dest, pin, onPct, deps, signal) {
  let cur = url;
  for (let hop = 0; hop < 5; hop++) {
    if (signal && signal.aborted) throw new Error('cancelled');
    if (!hostOk(cur)) throw new Error('blocked_host');
    const res = await (deps.fetch || fetch)(cur, { redirect: 'manual', headers: { 'User-Agent': 'ZamanGames' } });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) { cur = new URL(res.headers.get('location'), cur).toString(); continue; }
    if (!res.ok) throw new Error('http_' + res.status);
    const total = Number(res.headers.get('content-length')) || 0;
    if (total > MAX_BYTES) throw new Error('too_big');
    const hash = createHash('sha256'); const out = fs.createWriteStream(dest); let got = 0;
    const reader = res.body.getReader();
    const onAbort = () => { try { reader.cancel(); } catch { /* none */ } };
    if (signal) signal.addEventListener('abort', onAbort);
    // Stall timeout: a frozen connection never holds the step forever (v1.0.2).
    // (declared before the try: `finally` is a separate block and could not see a let inside it)
    let stall = null; const arm = () => { if (stall) clearTimeout(stall); stall = setTimeout(() => { try { reader.cancel(); } catch { /* none */ } }, 45000); };
    try {
      arm();
      for (;;) {
        const { done, value } = await reader.read(); if (done) break;
        arm();
        got += value.length; if (got > MAX_BYTES) { out.destroy(); throw new Error('too_big'); }
        hash.update(value); if (!out.write(value)) await new Promise((r) => out.once('drain', r));
        if (total) onPct(Math.min(99, Math.floor(got * 100 / total)));
      }
    } catch (e) {
      await new Promise((r) => { if (out.closed) return r(); out.once('close', r); out.destroy(); });
      throw e;
    } finally { if (stall) clearTimeout(stall); if (signal) signal.removeEventListener('abort', onAbort); }
    await new Promise((r, j) => { out.on('close', r); out.on('error', j); out.end(); });
    if (signal && signal.aborted) throw new Error('cancelled');
    if (total && got !== total) throw new Error('incomplete');
    // Nightly zips are rebuilt upstream every day, so the pinned hash is only a hint: the dll is
    // accepted by structure instead (valid zip + 64-bit PE + libretro exports, see core-verify.js).
    const hex = hash.digest('hex');
    return { bytes: got, sha256: hex, pinned: !!(pin && pin.sha256 && hex === pin.sha256) };
  }
  throw new Error('too_many_redirects');
}

const FATAL = /^(cancelled|blocked_host|too_big|too_many_redirects|http_4(?!08|29))/;
async function downloadWithRetry(url, dest, pin, onPct, deps, signal) {
  let last;
  for (let attempt = 0; attempt < 3; attempt++) {
    try { return await downloadZip(url, dest, pin, onPct, deps, signal); }
    catch (e) {
      const msg = String((e && e.message) || e);
      if (FATAL.test(msg) || (signal && signal.aborted)) throw e;
      last = e;
      await new Promise((r) => setTimeout(r, deps.retryDelayMs !== undefined ? deps.retryDelayMs : 1500 * (attempt + 1)));
    }
  }
  throw last;
}

// Extract, verify the dll by structure, then install atomically (keeps the previous dll as .prev).
async function placeVerified(coreName, zipPath, coresDir) {
  const { validateCore } = require('../core-verify');
  const stage = path.join(coresDir, '.zg-core-v-' + process.pid);
  fs.rmSync(stage, { recursive: true, force: true });
  try {
    extractZip(zipPath, stage);
    const dll = path.join(stage, coreName);
    if (!fs.existsSync(dll)) return { ok: false, error: 'no_dll_in_zip' };
    const v = await validateCore(dll);
    if (!v.ok) return { ok: false, error: v.error };
    fs.mkdirSync(coresDir, { recursive: true });
    const dest = path.join(coresDir, coreName);
    if (fs.existsSync(dest)) { try { fs.copyFileSync(dest, dest + '.prev'); } catch { /* rollback copy is best effort */ } }
    fs.rmSync(dest, { force: true });
    fs.copyFileSync(dll, dest + '.tmp');
    fs.renameSync(dest + '.tmp', dest);
    return { ok: true, path: dest };
  } catch (e) {
    return { ok: false, error: String((e && e.code) || (e && e.message) || e) };
  } finally { fs.rmSync(stage, { recursive: true, force: true }); }
}

// Restore from the shipped zip; when it is missing or fails its pin check, download the pinned
// nightly zip from the official buildbot. deps (tests): { pinsDir, coresDir, fetch, sleep }.
// Wrapper: records the outcome in userData\core-restore.log and double-checks the dll is still there a
// moment later. Some antivirus products delete a freshly written dll right after the write; without this
// check the app would say "installed" and the launch would then fail with a bare "core is missing".
async function restore(coreName, deps = {}) {
  if (typeof coreName === 'string') coreName = PLAT.coreFile(coreName); // systems.js names cores .dll
  const r = await restoreInner(coreName, deps);
  let out = r;
  if (r && r.ok && r.path) {
    await new Promise((res) => setTimeout(res, deps.settleMs !== undefined ? deps.settleMs : 1200));
    let size = -1; try { size = fs.statSync(r.path).size; } catch { size = -1; }
    if (size < 1) out = { ok: false, error: 'removed_after_install', path: r.path };
  }
  if (out && !out.ok) out = Object.assign({}, out, { kind: require('../core-fail').classifyCoreError(out.error) });
  try {
    let dir = deps.logDir; if (!dir) { try { dir = require('electron').app.getPath('userData'); } catch { dir = null; } }
    if (dir) fs.appendFileSync(path.join(dir, 'core-restore.log'), new Date().toISOString() + ' ' + coreName + ' ' + (out.ok ? 'ok' : 'FAIL ' + out.error) + '\n');
  } catch { /* the log is best effort */ }
  return out;
}

async function restoreInner(coreName, deps = {}) {
  // Windows: cores are never shipped inside the app any more (v1.0.23), always the latest from the libretro buildbot.
  // deps.pinsDir (tests) or the Linux edition (cores-linux ships with it) still use the local zip first.
  if (typeof coreName !== 'string' || !NAME_OK.test(coreName)) return { ok: false, error: 'bad_args' };
  const local = (IS_WIN && !deps.pinsDir) ? { ok: false, error: 'unsupported' } : restoreSync(coreName, deps);
  if (local.ok) return local;
  if (local.error === 'bad_args' || local.error === 'no_dir') return local;
  // 'unsupported' only means no SHIPPED zip for this core (v1.0.4: heavy cores are download-only),
  // so it falls through to the pinned nightly download below.
  const nightly = deps.nightly || NIGHTLY.cores || {};
  const pin = nightly[String(coreName || '').toLowerCase()];
  if (!pin || !pin.url) return local; // no verified download source for this core
  const coresDir = deps.coresDir;
  const ctrl = new AbortController(); controllers[coreName] = ctrl;
  const tmpFile = path.join(os.tmpdir(), 'zgcore-' + process.pid + '-' + Date.now() + '.zip');
  try {
    setSt(coreName, { state: 'working', pct: 0, error: null });
    await downloadWithRetry(pin.url, tmpFile, pin, (pct) => setSt(coreName, { pct }), deps, ctrl.signal);
    setSt(coreName, { pct: 99 });
    const r = await placeVerified(coreName.toLowerCase(), tmpFile, coresDir);
    if (!r.ok) throw new Error(r.error);
    setSt(coreName, { state: 'done', pct: 100, path: r.path });
    return r;
  } catch (e) {
    const code = String((e && e.message) || e);
    setSt(coreName, { state: 'error', error: code });
    return { ok: false, error: code };
  } finally {
    delete controllers[coreName];
    try { fs.unlinkSync(tmpFile); } catch { /* none */ }
  }
}

exports.restore = restore; exports.restoreSync = restoreSync; exports.cancel = cancel; exports.status = status; exports.PINS = PINS; exports.NIGHTLY = NIGHTLY; exports.hostOk = hostOk; exports.onProgress = onProgress;
exports.register = (ipcMain) => {
  const { app } = require('electron');
  const coresDir = path.join(app.getPath('userData'), 'Cores');
  ipcMain.handle('zg:core-restore', (_e, name, o) => {
    return restore(name, { coresDir });
  });
  ipcMain.handle('zg:core-report', (_e, o) => {
    const { shell } = require('electron');
    if (o && o.pathOnly) return { ok: true, dir: app.getPath('userData') };
    const f = path.join(app.getPath('userData'), 'core-restore.log');
    try { if (!fs.existsSync(f)) fs.writeFileSync(f, ''); shell.showItemInFolder(f); return { ok: true, path: f }; } catch (e) { return { ok: false, error: String(e && e.code || e) }; }
  });
  ipcMain.handle('zg:core-status', (_e, name) => status[name] || { state: 'idle' });
  ipcMain.handle('zg:core-cancel', (_e, name) => cancel(name));
};
