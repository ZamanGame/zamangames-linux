// One-click emulator install (user click only). Official release source only: the project's own GitHub Releases,
// over HTTPS, host allowlist, size cap, SHA-256 digest published by GitHub must match or nothing is installed.
// The renderer sends only an emulator id. Channels: zg:emu-list, zg:emu-install, zg:emu-status, zg:emu-cancel.
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const fsp = fs.promises;
const execFileP = require('util').promisify(cp.execFile);
const { createHash } = require('crypto');
const { extractZip } = require('../../src/lib/zipExtract.cjs');

// asset: regex on the asset name of the latest release. exe: regex for the main program inside the archive.
const CATALOG = {
  rpcs3: { name: 'RPCS3', repo: 'RPCS3/rpcs3-binaries-win', asset: /_win64_msvc\.7z$/, type: '7z', exe: /^rpcs3\.exe$/i, site: 'https://rpcs3.net/download' },
  pcsx2: { name: 'PCSX2', repo: 'PCSX2/pcsx2', asset: /^pcsx2-v[\d.]+-windows-x64-Qt\.7z$/, type: '7z', exe: /^pcsx2-qt\.exe$/i, marker: 'portable.txt', site: 'https://pcsx2.net/downloads' },
  duckstation: { name: 'DuckStation', repo: 'stenzek/duckstation', asset: /^duckstation-windows-x64-release\.zip$/, type: 'zip', exe: /^duckstation-qt.*\.exe$/i, marker: 'portable.txt', site: 'https://www.duckstation.org' },
  ppsspp: { name: 'PPSSPP', repo: 'hrydgard/ppsspp', asset: /^PPSSPP-v[\d.]+-Windows-x64\.zip$/, type: 'zip', exe: /^PPSSPPWindows64\.exe$/i, site: 'https://www.ppsspp.org/download' },
  melonds: { name: 'melonDS', repo: 'melonDS-emu/melonDS', asset: /^melonDS-[\d.]+-windows-x86_64\.zip$/, type: 'zip', exe: /^melonDS\.exe$/i, site: 'https://melonds.kuribo64.net/' },
  azahar: { name: 'Azahar', repo: 'azahar-emu/azahar', asset: /^azahar-windows-msvc-[\d.]+\.zip$/, type: 'zip', exe: /^azahar\.exe$/i, site: 'https://azahar-emu.org/' },
  flycast: { name: 'Flycast', repo: 'flyinghead/flycast', asset: /^flycast-win64-[\d.]+\.zip$/, type: 'zip', exe: /^flycast\.exe$/i, site: 'https://flycast.org/' },
  // Xenia publishes Windows builds in a separate repo (release-builds-windows), with a sha256 digest per asset.
  // portable.txt keeps Xenia's config/content next to the exe like our other installs
  // (official mechanism: app/xenia_main.cc storage_root checks portable.txt).
  xenia: { name: 'Xenia', repo: 'xenia-project/release-builds-windows', asset: /^xenia_master\.zip$/, type: 'zip', exe: /^xenia\.exe$/i, marker: 'portable.txt', site: 'https://xenia.jp/download' },
};
// Pinned route: official host + hash we computed ourselves, stored in data/emulator-pins.json.
let PINS = {}; try { PINS = require('../../data/emulator-pins.json'); } catch { /* optional */ }
const HOSTS = [/^buildbot\.libretro\.com$/, /^api\.github\.com$/, /^github\.com$/, /^objects\.githubusercontent\.com$/, /^release-assets\.githubusercontent\.com$/, /^purei\.org$/, /^stable\.eden-emu\.dev$/];
const MAX_BYTES = 400 * 1024 * 1024;
const hostOk = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && HOSTS.some((r) => r.test(x.hostname)); } catch { return false; } };
Object.keys(PINS).forEach((id) => { if (id[0] === '_') return; const p = PINS[id]; if (p._pending_release) return; CATALOG[id] = { name: p.name, pinned: true, parts: p.parts, exe: new RegExp(p.exe, 'i'), marker: p.marker, site: p.site, version: p.version }; });
const status = {}; // id -> { state, pct, error, path }
const setSt = (id, o) => {
  const prev = status[id] || {};
  status[id] = { ...prev, ...o };
  // Log only real changes (state, step, error, path). Download progress ticks hundreds of times a second and used to flood the log.
  const changed = ['state', 'step', 'error', 'path'].some((k) => k in o && o[k] !== prev[k]);
  if (changed) { try { const { pct, ...rest } = o; require('../applog').log('emu.install', { id, ...rest }); } catch { /* logging never breaks */ } }
};
const controllers = {}; // id -> AbortController of the running install
const cancel = (id) => { const c = controllers[id]; if (!c) return false; c.abort(); return true; };

// Transient failures (no internet, dropped connections, gateway errors, truncated bodies) get up to 3
// attempts with a short backoff. Hash mismatches, oversize files and blocked hosts never retry: they are
// safety stops, not flakes. deps.sleep is injectable so tests do not wait out the backoff.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const NET_CODES = ['ECONNRESET', 'ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'ETIMEDOUT', 'EPIPE', 'UND_ERR_SOCKET'];
const isNetErr = (e) => e && (e.name === 'TypeError' || NET_CODES.includes(e.code) || !!(e.cause && NET_CODES.includes(e.cause.code)));
const retryable = (code) => code === 'offline' || code === 'incomplete' || /^http_5\d\d$/.test(code);
const codeOf = (e) => { if (e && e.code === 'ENOSPC') return 'no_space'; return isNetErr(e) ? 'offline' : String((e && e.message) || e); };
function freeSpace(p) { // bytes available to this user, or null when the platform cannot say
  try { if (typeof fs.statfsSync === 'function') { const s = fs.statfsSync(p); return Number(s.bavail) * Number(s.bsize); } } catch { /* unsupported */ }
  return null;
}
async function fetchJson(url, deps) {
  let last;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await (deps.fetch || fetch)(url, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'ZamanGames' }, signal: (deps.fetch ? undefined : AbortSignal.timeout(20000)) });
      if (!res.ok) throw new Error('http_' + res.status);
      return await res.json();
    } catch (e) {
      last = new Error(codeOf(e));
      if (!retryable(last.message) || attempt === 3) throw last;
      await (deps.sleep || sleep)(250 * attempt);
    }
  }
  throw last;
}
async function downloadOnce(url, dest, maxBytes, onPct, deps, signal) {
  let cur = url;
  for (let hop = 0; hop < 5; hop++) {
    if (signal && signal.aborted) throw new Error('cancelled');
    if (!hostOk(cur)) throw new Error('blocked_host');
    const res = await (deps.fetch || fetch)(cur, { redirect: 'manual', headers: { 'User-Agent': 'ZamanGames' } });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) { cur = new URL(res.headers.get('location'), cur).toString(); continue; }
    if (!res.ok) throw new Error('http_' + res.status);
    const total = Number(res.headers.get('content-length')) || 0;
    if (total > maxBytes) throw new Error('too_big');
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
        got += value.length; if (got > maxBytes) { out.destroy(); throw new Error('too_big'); }
        hash.update(value); if (!out.write(value)) await new Promise((r) => out.once('drain', r));
        if (total) onPct(Math.min(99, Math.floor(got * 100 / total)));
      }
    } catch (e) {
      // Windows keeps a file locked while its stream is open: close it first so the partial file can be deleted.
      await new Promise((r) => { if (out.closed) return r(); out.once('close', r); out.destroy(); });
      throw e;
    } finally { if (stall) clearTimeout(stall); if (signal) signal.removeEventListener('abort', onAbort); }
    await new Promise((r, j) => { out.on('close', r); out.on('error', j); out.end(); });
    if (signal && signal.aborted) throw new Error('cancelled');
    if (total && got !== total) throw new Error('incomplete'); // the connection closed early: never hash a partial file against the release digest
    return { sha256: hash.digest('hex'), bytes: got };
  }
  throw new Error('too_many_redirects');
}
async function download(url, dest, maxBytes, onPct, deps, signal) {
  let last;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try { return await downloadOnce(url, dest, maxBytes, onPct, deps, signal); }
    catch (e) {
      if (signal && signal.aborted) throw new Error('cancelled');
      last = new Error(codeOf(e));
      if (!retryable(last.message) || attempt === 3) throw last;
      try { fs.unlinkSync(dest); } catch { /* none */ } // drop the partial file before the next attempt
      await (deps.sleep || sleep)(250 * attempt);
    }
  }
  throw last;
}
function tarBin() {
  const sr = process.env.SystemRoot; const p = sr && path.join(sr, 'System32', 'tar.exe');
  return p && fs.existsSync(p) ? p : 'tar';
}
// Async twin of extract(): same tools and checks, but the event loop stays alive while
// a big emulator archive unpacks (a sync unpack froze the whole window - v1.0.2 report).
async function extractAsync(type, archive, dest, deps, url) {
  if (deps && deps.extract) return deps.extract(type, archive, dest);
  fs.mkdirSync(dest, { recursive: true });
  if (type === 'exe') { // bare official binary: keep the published file name (from the URL)
    let name = path.basename(archive); try { if (url) name = path.basename(new URL(url).pathname) || name; } catch { /* keep archive name */ }
    await fsp.copyFile(archive, path.join(dest, name)); return;
  }
  if (type === 'zip') { await require('../../src/lib/zipExtract.cjs').extractZipAsync(archive, dest); return; }
  const tar = tarBin();
  try { await execFileP(tar, ['--version'], { windowsHide: true, stdio: 'ignore' }); } catch { throw new Error('no_unzip_tool'); }
  const local = path.join(dest, '.zg-in.7z');
  await fsp.copyFile(archive, local);
  try { await execFileP(tar, ['-xf', '.zg-in.7z'], { cwd: dest, windowsHide: true, timeout: 300000, stdio: 'ignore' }); }
  finally { try { fs.rmSync(local, { force: true }); } catch { /* ignore */ } }
}
function extract(type, archive, dest, deps, url) {
  fs.mkdirSync(dest, { recursive: true });
  if (deps.extract) return deps.extract(type, archive, dest);
  if (type === 'exe') { // bare official binary (Play!): keep the published file name (from the URL), not the temp name
    let name = path.basename(archive); try { if (url) name = path.basename(new URL(url).pathname) || name; } catch { /* keep archive name */ }
    fs.copyFileSync(archive, path.join(dest, name)); return;
  }
  if (type === 'zip') return extractZip(archive, dest);
  const tar = tarBin();
  try { cp.execFileSync(tar, ['--version'], { windowsHide: true, stdio: 'ignore' }); } catch { throw new Error('no_unzip_tool'); } // bsdtar ships with Windows 10+, but check instead of failing cryptically
  // bsdtar on Windows mangles non-ASCII paths given as arguments (an Arabic user name or folder is common here),
  // so run it with the destination as cwd (the OS handles that correctly) and a plain ASCII archive name inside it.
  const local = path.join(dest, '.zg-in.7z'); fs.copyFileSync(archive, local);
  try { cp.execFileSync(tar, ['-xf', '.zg-in.7z'], { cwd: dest, windowsHide: true, timeout: 300000, stdio: 'ignore' }); }
  finally { try { fs.rmSync(local, { force: true }); } catch { /* ignore */ } }
}
function findExe(dir, re, depth = 3) {
  let ents; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return null; }
  for (const e of ents) if (e.isFile() && re.test(e.name)) return path.join(dir, e.name);
  if (depth > 0) for (const e of ents) if (e.isDirectory()) { const r = findExe(path.join(dir, e.name), re, depth - 1); if (r) return r; }
  return null;
}
function pickAsset(release, cfg) {
  const a = (release.assets || []).find((x) => cfg.asset.test(x.name)); if (!a) return null;
  let sha = typeof a.digest === 'string' && /^sha256:[0-9a-f]{64}$/i.test(a.digest) ? a.digest.slice(7).toLowerCase() : null;
  return { name: a.name, url: a.browser_download_url, size: a.size, sha };
}
// Portable base: emulators live in <app folder>\Emulators when the app is installed and its folder is
// writable (per-user installs). A locked folder (e.g. Program Files) falls back to userData like before,
// and the result carries portable:false so the UI can say so plainly.
function appDirWritable(dir) {
  try { const f = path.join(dir, '.zg-wtest-' + process.pid); fs.writeFileSync(f, ''); fs.unlinkSync(f); return true; } catch { return false; }
}
function resolveEmuBase(app) {
  try {
    if (app.isPackaged) {
      const dir = path.dirname(process.execPath);
      if (appDirWritable(dir)) return { base: dir, portable: true };
    }
  } catch { /* fall through */ }
  return { base: app.getPath('userData'), portable: false };
}
// Move installs made under userData\Emulators into the portable folder. Same-volume renames are instant;
// anything that cannot move (different drive, locked) stays put and keeps working from the old path.
function migrateOld(oldBase, newBase) {
  const out = { moved: [], skipped: [] };
  if (!oldBase || !newBase || oldBase === newBase) return out;
  const oldDir = path.join(oldBase, 'Emulators');
  if (!fs.existsSync(oldDir)) return out;
  for (const name of fs.readdirSync(oldDir)) {
    const from = path.join(oldDir, name); const to = path.join(newBase, 'Emulators', name);
    try { if (!fs.statSync(from).isDirectory() || name.endsWith('.new')) continue; } catch { continue; }
    if (fs.existsSync(to)) { out.skipped.push(name); continue; }
    try { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.renameSync(from, to); out.moved.push(name); }
    catch { out.skipped.push(name); }
  }
  return out;
}
// deps: { fetch, extract, baseDir, patchSettings } injected by tests.
async function install(id, deps = {}) {
  const cfg = CATALOG[id]; if (!cfg) return { ok: false, error: 'unsupported' };
  if (status[id] && status[id].state === 'working') return { ok: false, error: 'busy' };
  const base = deps.baseDir; if (!base) return { ok: false, error: 'no_dir' };
  const tmpFile = path.join(os.tmpdir(), 'zamanemu-' + id + '-' + Date.now()); const files = [];
  const dest = path.join(base, 'Emulators', cfg.name); const stage = dest + '.new';
  const ctrl = new AbortController(); controllers[id] = ctrl;
  try {
    setSt(id, { state: 'working', step: 'find', pct: 0, error: null });
    let parts;
    if (cfg.pinned) parts = cfg.parts.map((p) => ({ url: p.url, sha: p.sha256, size: p.bytes, type: p.type }));
    else {
      const rel = await fetchJson('https://api.github.com/repos/' + cfg.repo + '/releases/latest', deps);
      const a = pickAsset(rel, cfg); if (!a) throw new Error('no_asset');
      if (!a.sha) throw new Error('no_hash');
      parts = [{ url: a.url, sha: a.sha, size: a.size, type: cfg.type }];
    }
    fs.rmSync(stage, { recursive: true, force: true });
    fs.mkdirSync(base, { recursive: true });
    // Disk-space preflight: the download plus the unpacked emulator need the announced bytes and some headroom.
    const need = parts.reduce((s, p) => s + (p.size || 0), 0);
    const free = deps.freeSpace ? deps.freeSpace(base) : freeSpace(base);
    if (need > 0 && free != null && free < need + 32 * 1024 * 1024) throw new Error('no_space');
    for (let k = 0; k < parts.length; k++) {
      const a = parts[k];
      if (a.size > MAX_BYTES) throw new Error('too_big');
      setSt(id, { step: 'download', pct: 0 });
      const file = tmpFile + '.' + k + (a.type === 'zip' ? '.zip' : a.type === 'exe' ? '.exe' : '.7z'); files.push(file);
      const got = await download(a.url, file, MAX_BYTES, (pct) => setSt(id, { pct: Math.floor((k * 100 + pct) / parts.length) }), deps, ctrl.signal);
      if (got.sha256 !== a.sha) throw new Error('sha_mismatch');
      setSt(id, { step: 'unpack' });
      await extractAsync(a.type, file, stage, deps, a.url);
      try { fs.unlinkSync(file); } catch { /* none */ }
    }
    setSt(id, { pct: 99 });
    const exeStage = findExe(stage, cfg.exe); if (!exeStage) throw new Error('no_exe');
    fs.rmSync(dest, { recursive: true, force: true }); fs.renameSync(stage, dest);
    const exe = findExe(dest, cfg.exe);
    // Official docs: an empty portable.txt next to the exe keeps the emulator's settings in its own folder (PCSX2, DuckStation).
    if (cfg.marker && exe) { try { fs.writeFileSync(path.join(path.dirname(exe), cfg.marker), ''); } catch { /* not fatal */ } }
    if (deps.patchSettings) deps.patchSettings({ emulators: { [id]: { path: exe } } });
    setSt(id, { state: 'done', step: 'done', pct: 100, path: exe });
    return { ok: true, path: exe, portable: deps.portable !== false, base };
  } catch (e) {
    fs.rmSync(stage, { recursive: true, force: true });
    const code = codeOf(e);
    setSt(id, { state: 'error', error: code });
    return { ok: false, error: code };
  } finally { delete controllers[id]; files.forEach((f) => { try { fs.unlinkSync(f); } catch { /* none */ } }); }
}
const list = () => Object.keys(CATALOG).map((id) => ({ id, name: CATALOG[id].name, site: CATALOG[id].site, install: true }));
  
exports.install = install; exports.cancel = cancel; exports.list = list; exports.CATALOG = CATALOG; exports.hostOk = hostOk; exports.pickAsset = pickAsset; exports.findExe = findExe; exports.status = status;
exports.resolveEmuBase = resolveEmuBase; exports.migrateOld = migrateOld; exports.appDirWritable = appDirWritable;
exports.register = (ipcMain, api) => {
  const { app } = require('electron');
  const { base, portable } = resolveEmuBase(app);
  if (portable) {
    // Move older AppData installs next to the app, then point their saved paths at the new home.
    try {
      const oldBase = app.getPath('userData');
      const { moved } = migrateOld(oldBase, base);
      if (moved.length) {
        const emus = ((api.ctx.store.settings || {}).emulators) || {};
        for (const [eid, cfg] of Object.entries(emus)) {
          const p = cfg && cfg.path;
          if (typeof p === 'string' && p.startsWith(oldBase)) api.storage.patchSettings({ emulators: { [eid]: { path: base + p.slice(oldBase.length) } } });
        }
      }
    } catch { /* migration is best-effort; the old paths keep working */ }
  }
  ipcMain.handle('zg:emu-list', () => (process.platform === 'win32' ? list() : []));
  ipcMain.handle('zg:emu-status', (_e, id) => status[id] || { state: 'idle' });
  ipcMain.handle('zg:emu-cancel', (_e, id) => cancel(id));
  ipcMain.handle('zg:emu-install', (_e, id) => (process.platform === 'win32' && typeof id === 'string' && CATALOG[id]
    ? install(id, { baseDir: base, portable, patchSettings: (p) => api.storage.patchSettings(p) }) : { ok: false, error: 'unsupported' }));
};
