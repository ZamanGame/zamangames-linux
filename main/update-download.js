// One-click in-app update core. Runs ONLY after an explicit user click in the
// renderer (consent dialog first). Downloads the release zip from the PUBLIC
// zamangames-releases repo over HTTPS from github hosts only.
// Portable (Lite) edition: the zip IS the product. Its SHA-256 must equal the
// ZamanGames-Windows-vX.Y.Z.zip.sha256 sidecar on the release; the verified tree
// is staged for the in-place swap the handler performs after the second confirm.
// Full edition: extracts the zip and installs nothing until the user confirms a
// second time. When a Full release has no zip (single-exe publish), the bare
// Setup exe asset is used directly. Safety chain there: the exe's SHA-256 must
// equal the standalone .sha256 asset on the release, AND the .sha256 sidecar
// inside the zip when there is one. Any mismatch, oversize file, non-github host or network
// failure stops everything and deletes the partial files. Nothing is retried
// silently past 3 attempts.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createHash } = require('crypto');
// Streamed sha256: never holds a whole release zip in memory.
const hashFile = (file) => new Promise((resolve, reject) => {
  const h = createHash('sha256'); const st = fs.createReadStream(file);
  st.on('data', (d) => h.update(d)); st.on('error', reject); st.on('end', () => resolve(h.digest('hex')));
});
const { extractZip } = require('../src/lib/zipExtract.cjs');
const uc = require('./update-check');

const API = 'https://api.github.com/repos/' + uc.REPO + '/releases?per_page=30';
const HOSTS = [/^api\.github\.com$/, /^github\.com$/, /^objects\.githubusercontent\.com$/, /^release-assets\.githubusercontent\.com$/];
// The Full zip contains every official emulator, so its cap must be larger than the
// Lite one; both are still bounded and every byte is hashed before anything is installed.
const MAX_BYTES = 800 * 1024 * 1024; // Portable zip is ~234 MB with the bundled Sony cores; 200 MB rejected it as too_big
const MAX_BYTES_FULL = 2 * 1024 * 1024 * 1024;
const maxBytes = (edition) => edition === 'full' ? MAX_BYTES_FULL : MAX_BYTES;
const namesFor = (edition) => edition === 'full'
  ? { zip: /^ZamanGames-Full-v[\d.]+\.zip$/, sha: /^ZamanGames-Setup-Full-[\d.]+\.exe\.sha256$/, exe: /^ZamanGames-Setup-Full-[\d.]+\.exe$/ }
  : { zip: /^ZamanGames-Windows-v[\d.]+\.zip$/, sha: /^ZamanGames-Windows-v[\d.]+\.zip\.sha256$/, exe: /^ZamanGames\.exe$/ };
const ZIP_NAME = namesFor('lite').zip;

const hostOk = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && HOSTS.some((r) => r.test(x.hostname)); } catch { return false; } };

// "a1b2...  filename" or bare "a1b2..." -> lowercase hex, or null.
function parseSha(text) {
  const m = String(text || '').trim().match(/^([0-9a-fA-F]{64})\b/);
  return m ? m[1].toLowerCase() : null;
}

function pickAssets(json, edition) {
  const assets = (json && Array.isArray(json.assets)) ? json.assets : [];
  const n = namesFor(edition);
  const url = (re) => { const a = assets.find((x) => x && typeof x.name === 'string' && re.test(x.name)); return a && typeof a.browser_download_url === 'string' ? a.browser_download_url : null; };
  const zipUrl = url(n.zip), shaUrl = url(n.sha);
  const tag = typeof json.tag_name === 'string' ? json.tag_name.replace(/^v/i, '') : '';
  if (zipUrl && shaUrl) return { zipUrl, shaUrl, tag };
  // Single-exe publish (no zip): Full edition only, the bare Setup exe + its sidecar.
  // The Lite/Portable line has no exe installer, so zip + zip.sha256 are required there.
  const exeUrl = edition === 'full' ? url(n.exe) : null;
  if (exeUrl && shaUrl) return { exeUrl, shaUrl, tag, bare: true };
  return null;
}

async function fetchJson(deps) {
  const res = await (deps.fetch || fetch)(API, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'ZamanGames-Update' } });
  if (!res.ok) throw new Error('http_' + res.status);
  const j = await res.json();
  const r = uc.pickRelease ? uc.pickRelease(j) : j;
  if (!r) throw new Error('no_release');
  return r;
}

const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));
const FATAL = /^(cancelled|blocked_host|too_big|too_many_redirects|http_4(?!08|29))/;
// Streams url -> dest with up to 4 attempts. A dropped connection (flaky routes) resumes from the
// bytes already on disk with a Range request when the host honors it, else restarts. Returns sha256.
async function download(url, dest, onPct, deps, signal) {
  let lastErr;
  for (let attempt = 0; attempt < 4; attempt++) {
    try { return await downloadOnce(url, dest, onPct, deps, signal, attempt > 0); }
    catch (e) {
      const msg = String((e && e.message) || e);
      if (FATAL.test(msg) || (signal && signal.aborted)) throw e;
      lastErr = e;
      await sleepMs(deps.retryDelayMs !== undefined ? deps.retryDelayMs : 1500 * (attempt + 1));
    }
  }
  throw lastErr;
}

async function downloadOnce(url, dest, onPct, deps, signal, resume) {
  let cur = url;
  for (let hop = 0; hop < 5; hop++) {
    if (signal && signal.aborted) throw new Error('cancelled');
    if (!hostOk(cur)) throw new Error('blocked_host');
    let have = 0;
    if (resume) { try { have = fs.statSync(dest).size; } catch { have = 0; } }
    const headers = { 'User-Agent': 'ZamanGames-Update' };
    if (have > 0) headers.Range = 'bytes=' + have + '-';
    const res = await (deps.fetch || fetch)(cur, { redirect: 'manual', headers });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) { cur = new URL(res.headers.get('location'), cur).toString(); continue; }
    if (!res.ok) throw new Error('http_' + res.status);
    const resumed = have > 0 && res.status === 206;
    if (!resumed) have = 0;
    const len = Number(res.headers.get('content-length')) || 0;
    const total = len ? len + have : 0;
    const limit = maxBytes(deps.edition);
    if (total > limit) throw new Error('too_big');
    const hash = createHash('sha256');
    if (resumed) { const fd = fs.createReadStream(dest); for await (const chunk of fd) hash.update(chunk); }
    const out = fs.createWriteStream(dest, { flags: resumed ? 'a' : 'w' });
    let got = have;
    const reader = res.body.getReader();
    try {
      for (;;) {
        if (signal && signal.aborted) throw new Error('cancelled');
        const { done, value } = await reader.read();
        if (done) break;
        got += value.length;
        if (got > limit) { out.destroy(); throw new Error('too_big'); }
        hash.update(value);
        if (!out.write(value)) await new Promise((r) => out.once('drain', r));
        if (total && onPct) onPct(Math.min(99, Math.floor((got * 100) / total)));
      }
      if (total && got < total) throw new Error('short_read');
    } catch (e) {
      // Flush what arrived so a retry can resume from it; a size breach or cancel discards it.
      const keep = !/^(cancelled|too_big)$/.test(String((e && e.message) || e));
      await new Promise((r) => { if (out.closed) return r(); out.once('close', r); if (keep) out.end(); else out.destroy(); });
      if (!keep) { try { fs.unlinkSync(dest); } catch { /* none */ } }
      throw e;
    }
    await new Promise((r) => out.end(r));
    return hash.digest('hex');
  }
  throw new Error('too_many_redirects');
}

// Full download+verify. Returns { ok:true, setup, version } or { ok:false, error }.
// dir is a scratch folder the caller owns (cleaned up by the caller).
async function run(dir, onStage, deps = {}, signal) {
  const stage = (s, pct) => { if (onStage) onStage(s, pct); };
  const zipPath = path.join(dir, 'update.zip');
  const shaPath = path.join(dir, 'update.sha256');
  try {
    stage('fetch', 0);
    const json = await fetchJson(deps);
    const assets = pickAssets(json, deps.edition);
    if (!assets) return { ok: false, error: 'no_assets' };
    if (!uc.newerThan(assets.tag, deps.current || '0.0.0')) return { ok: false, error: 'not_newer' };

    stage('verify', 0);
    // Standalone sidecar published next to the installer on the release page.
    const res = await (deps.fetch || fetch)(assets.shaUrl, { headers: { 'User-Agent': 'ZamanGames-Update' } });
    if (!res.ok) throw new Error('http_' + res.status);
    const published = parseSha(await res.text());
    if (!published) return { ok: false, error: 'bad_sidecar' };
    // Second source: GitHub's own digest for the same asset must agree with the sidecar.
    const zipAsset = (Array.isArray(json.assets) ? json.assets : []).find((a) => a && a.browser_download_url === (assets.zipUrl || assets.exeUrl));
    const apiDigest = zipAsset && typeof zipAsset.digest === 'string' ? zipAsset.digest.replace(/^sha256:/i, '').toLowerCase() : '';
    if (/^[0-9a-f]{64}$/.test(apiDigest) && apiDigest !== published) return { ok: false, error: 'hash_sources_disagree' };

    if (assets.bare) {
      // No zip on this release: download the Setup exe itself and hash it.
      stage('download', 0);
      const bareName = assets.exeUrl.split('/').pop();
      const keepBare = path.join(dir, bareName);
      const bareHash = await download(assets.exeUrl, keepBare, (p) => stage('download', p), deps, signal);
      if (signal && signal.aborted) throw new Error('cancelled');
      if (bareHash !== published) { try { fs.unlinkSync(keepBare); } catch { /* none */ } return { ok: false, error: 'hash_mismatch' }; }
      stage('ready', 100);
      return { ok: true, setup: keepBare, version: assets.tag };
    }

    stage('download', 0);
    await download(assets.zipUrl, zipPath, (p) => stage('download', p), deps, signal);
    if (signal && signal.aborted) throw new Error('cancelled');

    const n = namesFor(deps.edition);
    const stageDir = path.join(dir, 'stage');

    if (deps.edition !== 'full') {
      // Portable: the zip IS the product, so the sidecar hashes the zip itself.
      const zipHash = await hashFile(zipPath);
      if (zipHash !== published) return { ok: false, error: 'hash_mismatch' };
      extractZip(zipPath, stageDir);
      const root = fs.readdirSync(stageDir, { withFileTypes: true }).find((e) => e.isDirectory() && /^ZamanGames-Windows-v[\d.]+$/.test(e.name));
      const exe = root ? path.join(stageDir, root.name, 'ZamanGames.exe') : null;
      if (!exe || !fs.existsSync(exe)) return { ok: false, error: 'no_exe' };
      const keep = path.join(dir, 'app');
      fs.renameSync(path.join(stageDir, root.name), keep);
      stage('ready', 100);
      return { ok: true, portable: true, appDir: keep, exe: path.join(keep, 'ZamanGames.exe'), version: assets.tag };
    }

    extractZip(zipPath, stageDir);
    const exe = (function find(dir2) {
      for (const e of fs.readdirSync(dir2, { withFileTypes: true })) {
        const p = path.join(dir2, e.name);
        if (e.isDirectory()) { const r = find(p); if (r) return r; }
        else if (n.exe.test(e.name)) return p;
      }
      return null;
    })(stageDir);
    if (!exe) return { ok: false, error: 'no_exe' };
    const actual = await hashFile(exe);
    if (actual !== published) return { ok: false, error: 'hash_mismatch' };
    // The sidecar inside the zip must agree too (consistency, costs nothing).
    const innerSha = fs.readdirSync(stageDir).find((x) => n.sha.test(x));
    if (innerSha) {
      const inner = parseSha(fs.readFileSync(path.join(stageDir, innerSha), 'utf8'));
      if (inner !== actual) return { ok: false, error: 'hash_mismatch' };
    }
    const keep = path.join(dir, n.exe.exec(path.basename(exe))[0]);
    fs.renameSync(exe, keep);
    stage('ready', 100);
    return { ok: true, setup: keep, version: assets.tag };
  } catch (e) {
    const code = String((e && e.message) || e);
    return { ok: false, error: code === 'cancelled' ? 'cancelled' : code };
  } finally {
    for (const f of [zipPath, shaPath]) { try { fs.unlinkSync(f); } catch { /* none */ } }
    try { fs.rmSync(path.join(dir, 'stage'), { recursive: true, force: true }); } catch { /* none */ }
  }
}

module.exports = { run, download, parseSha, pickAssets, hostOk, MAX_BYTES, MAX_BYTES_FULL, maxBytes, API };
