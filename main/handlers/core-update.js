// Automatic core updates. He opens RetroArch and finds old cores; the app now keeps them current
// itself. On app start (and at most once every 24h) every core the app knows (data/core-nightly-pins.json)
// that is INSTALLED - in userData\Cores or next to the detected RetroArch - is refreshed from the
// official libretro buildbot nightly channel (the same source RetroArch's own Core Downloader uses).
// Verification: HTTPS + host allowlist + the pinned zip shape (valid zip, the dll inside). The pin's
// sha256 is the snapshot we verified at release time; nightly upstream rebuilds change it, so the
// update path verifies the NEW zip by extracting and comparing dll bytes with the installed one
// (identical = already current, nothing written), then replaces atomically. No BIOS/firmware/keys.
// Progress is streamed to the renderer (zg:core-update-progress); failures surface as one clear
// toast with a one-click retry (zg:core-update-retry). Read-only on settings; never touches user data.
const fs = require('fs'); const os = require('os'); const path = require('path'); const { createHash } = require('crypto');
const { extractZip } = require('../../src/lib/zipExtract.cjs');
let NIGHTLY = { cores: {} }; try { NIGHTLY = require('../../data/core-nightly-pins.json'); } catch { /* pins optional */ }

const NAME_OK = /^[a-z0-9_]+_libretro\.dll$/i;
const MAX_BYTES = 400 * 1024 * 1024; // largest core zip today is ~35 MB; generous headroom for growth
const DAY_MS = 24 * 60 * 60 * 1000;
const hostOk = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && x.hostname === 'buildbot.libretro.com'; } catch { return false; } };
const sha256File = (p) => createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const stateFile = (userData) => path.join(userData, 'core-updates.json');
const readState = (userData) => { try { return JSON.parse(fs.readFileSync(stateFile(userData), 'utf8')); } catch { return {}; } };
const writeState = (userData, s) => { try { const t = stateFile(userData) + '.tmp'; fs.writeFileSync(t, JSON.stringify(s)); fs.renameSync(t, stateFile(userData)); } catch { /* best effort */ } };

const status = { state: 'idle', updated: [], failed: [], checked: 0, total: 0, current: null, pct: 0 };
const setSt = (o) => Object.assign(status, o);
const send = (win, ch) => { try { if (win && !win.isDestroyed()) win.webContents.send(ch, { ...status }); } catch { /* window gone */ } };

async function fetchOnce(url, dest, onPct, deps) {
  if (!hostOk(url)) throw new Error('blocked_host');
  let have = 0; try { have = fs.statSync(dest).size; } catch { have = 0; }
  const headers = { 'User-Agent': 'ZamanGames' }; if (have > 0) headers.Range = 'bytes=' + have + '-';
  const res = await (deps.fetch || fetch)(url, { redirect: 'follow', headers });
  if (!res.ok && res.status !== 206) throw new Error('http_' + res.status);
  const resumed = res.status === 206 && have > 0;
  if (!resumed) have = 0;
  const len = Number(res.headers.get('content-length')) || 0;
  const total = len ? len + have : 0;
  if (total > MAX_BYTES) throw new Error('too_big');
  const out = fs.createWriteStream(dest, { flags: resumed ? 'a' : 'w' }); let got = have;
  const reader = res.body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read(); if (done) break;
      got += value.length; if (got > MAX_BYTES) throw new Error('too_big');
      if (!out.write(value)) await new Promise((r) => out.once('drain', r));
      if (total) onPct(Math.min(99, Math.floor(got * 100 / total)));
    }
  } finally { await new Promise((r) => { out.on('close', r); out.on('error', r); out.end(); }); }
  if (total && got !== total) throw new Error('incomplete');
  return got;
}
const FATAL = /^(blocked_host|too_big|http_4(?!08|29))/;
async function fetchZip(url, dest, onPct, deps) {
  fs.rmSync(dest, { force: true });
  let last;
  for (let i = 0; i < 4; i++) {
    try { return await fetchOnce(url, dest, onPct, deps); }
    catch (e) {
      last = e; if (FATAL.test(String((e && e.message) || e))) break;
      await new Promise((r) => setTimeout(r, deps.retryDelayMs !== undefined ? deps.retryDelayMs : 2000 * (i + 1)));
    }
  }
  throw last;
}

// Update every installed copy of every pinned core found in coresDirs. Returns {updated, failed, skipped}.
// deps (tests): { fetch, sleep, now, state } - state overrides the persisted throttle/ledger object.
async function run(coresDirs, userData, opts = {}) {
  const deps = opts.deps || {};
  const st = deps.state || readState(userData);
  const now = deps.now ? deps.now() : Date.now();
  if (!opts.force && st.auto === false) return { skipped: 'off', ...status };
  if (!opts.force && st.lastRun && now - st.lastRun < DAY_MS) return { skipped: 'recent', ...status };
  const names = Object.keys(NIGHTLY.cores || {}).filter((n) => NAME_OK.test(n));
  // Only cores actually installed somewhere: never download a core the user does not have.
  const targets = [];
  for (const dir of coresDirs) {
    if (!dir) continue;
    let files = []; try { files = fs.readdirSync(dir); } catch { continue; }
    for (const n of names) if (files.some((f) => f.toLowerCase() === n)) targets.push({ name: n, dir });
  }
  setSt({ state: 'working', updated: [], failed: [], checked: 0, total: targets.length, current: null, pct: 0 });
  send(opts.win, 'zg:core-update-progress');
  const updated = [], failed = [];
  for (const t of targets) {
    const pin = NIGHTLY.cores[t.name];
    const tmp = path.join(os.tmpdir(), 'zgupd-' + process.pid + '-' + Date.now() + '.zip');
    const stage = path.join(os.tmpdir(), 'zgupd-x-' + process.pid + '-' + Date.now());
    try {
      setSt({ current: t.name, pct: 0 }); send(opts.win, 'zg:core-update-progress');
      await fetchZip(pin.url, tmp, (pct) => { setSt({ pct }); send(opts.win, 'zg:core-update-progress'); }, deps);
      fs.mkdirSync(stage, { recursive: true });
      extractZip(tmp, stage);
      const dll = path.join(stage, t.name);
      if (!fs.existsSync(dll)) throw new Error('no_dll_in_zip');
      const dest = path.join(t.dir, t.name);
      const { validateCore } = require('../core-verify');
      const v = await validateCore(dll);
      if (!v.ok) throw new Error(v.error);
      const newSha = sha256File(dll);
      if (st.bad && st.bad[t.name] === newSha) { st[t.name] = { sha256: newSha, at: now, skipped: 'known_bad' }; continue; }
      if (fs.existsSync(dest) && sha256File(dest) === newSha) { /* already current */ }
      else {
        if (fs.existsSync(dest)) { try { fs.copyFileSync(dest, dest + '.prev'); } catch { /* rollback copy best effort */ } }
        fs.rmSync(dest, { force: true }); // Windows cannot rename over an existing file
        fs.copyFileSync(dll, dest + '.tmp');
        fs.renameSync(dest + '.tmp', dest); // same volume: a reader never sees a partial dll
        updated.push(t.name);
      }
      st[t.name] = { sha256: newSha, at: now };
    } catch (e) {
      failed.push({ name: t.name, error: String((e && e.message) || e) });
    } finally {
      try { fs.unlinkSync(tmp); } catch { /* none */ }
      fs.rmSync(stage, { recursive: true, force: true });
      setSt({ checked: status.checked + 1 }); send(opts.win, 'zg:core-update-progress');
    }
  }
  st.lastRun = now;
  if (!deps.state) writeState(userData, st);
  setSt({ state: failed.length ? 'error' : 'done', updated, failed, current: null, pct: 100 });
  send(opts.win, 'zg:core-update-progress');
  send(opts.win, 'zg:core-update-done');
  return { updated, failed, checked: targets.length };
}

// Roll a core back to the copy kept before its last update (used when a new core fails to start).
function rollback(dir, name) {
  const dest = path.join(dir, name), prev = dest + '.prev';
  if (!NAME_OK.test(name) || !fs.existsSync(prev)) return false;
  fs.rmSync(dest, { force: true }); fs.copyFileSync(prev, dest); fs.rmSync(prev, { force: true });
  return true;
}
// Called by the launcher when a game died at startup. Rolls back only when this core was updated
// recently (the .prev copy is the proof) and remembers the bad sha so the updater skips it.
function rollbackAfterFailure(corePath, name, userCoresDir, deps = {}) {
  try {
    if (!corePath || !NAME_OK.test(name)) return false;
    const dir = path.dirname(corePath), prev = corePath + '.prev';
    if (!fs.existsSync(prev)) return false;
    const age = Date.now() - fs.statSync(corePath).mtimeMs;
    if (age > 3 * DAY_MS) return false; // not a fresh update: the core is not the suspect
    // Only blame the core when this same game ran fine before the update; a bad ROM must not cost a good core.
    if (typeof deps.ranFineBefore === 'function' && !deps.ranFineBefore(fs.statSync(corePath).mtimeMs)) return false;
    const bad = sha256File(corePath);
    if (!rollback(dir, name)) return false;
    const ud = deps.userData || process.env.GH_USERDATA || (() => { try { return require('electron').app.getPath('userData'); } catch { return null; } })();
    if (ud) { const st = readState(ud); st.bad = { ...(st.bad || {}), [name]: bad }; writeState(ud, st); }
    return true;
  } catch { return false; }
}
exports.rollbackAfterFailure = rollbackAfterFailure; exports.rollback = rollback; exports.run = run; exports.status = status; exports.hostOk = hostOk;
exports.register = (ipcMain, api) => {
  const { app } = require('electron');
  const emu = require('../emulators');
  const userData = app.getPath('userData');
  const dirs = () => {
    const out = [path.join(userData, 'Cores')];
    try { const exe = emu.emulatorPath('retroarch'); if (exe) out.push(emu.coresDir(exe)); } catch { /* detection best effort */ }
    return [...new Set(out)];
  };
  ipcMain.handle('zg:core-update-status', () => ({ ...status }));
  ipcMain.handle('zg:core-update-config', (_e, patch) => {
    const st = readState(userData);
    if (patch && typeof patch.auto === 'boolean') { st.auto = patch.auto; writeState(userData, st); }
    return { auto: st.auto !== false, lastRun: st.lastRun || 0 };
  });
  ipcMain.handle('zg:core-update-retry', () => run(dirs(), userData, { force: true, win: api.ctx.win }));
  // Automatic pass shortly after startup; silent when nothing is installed or everything is current.
  const auto = () => run(dirs(), userData, { win: api.ctx.win }).catch(() => setSt({ state: 'error' }));
  // Linux edition: cores ship inside the build and the pin set / verification are Windows-only,
  // so the automatic pass stays off there. The manual handlers above still answer.
  if (process.platform === 'win32') {
    setTimeout(auto, 20000);
    setInterval(auto, 6 * 60 * 60 * 1000).unref();
  } // 24h throttle inside run(); this only re-checks while the app stays open
};
