// Downloads the pinned official RetroArch (data/emulator-pins.json, retroarch part 1), verifies
// sha256+bytes, extracts, trims what the app never uses (menu assets, overlays, scanning database,
// shader presets, playlist icons), and stages the lean folder at build/bundled-ra/RetroArch for
// scripts/pack.js to place under resources/Emulators. No cores are included: cores come from the
// app's own data/cores zips (light set) or the pinned on-demand download (heavy set).
// Re-runs reuse the verified download in .cache/.
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const { createHash } = require('crypto');

const PINS = require('../data/emulator-pins.json');
// Folders of the official package the app never reads (v1.0.4 trim, verified against the exe's
// import table: no DLL is removed, so startup cannot break).
const TRIM_DIRS = ['assets', 'overlays', 'database', 'shaders', 'platforms'];

async function download(url, dest, sha, bytes) {
  const res = await fetch(url, { redirect: 'follow', headers: { 'User-Agent': 'ZamanGames-build' } });
  if (!res.ok) throw new Error('http_' + res.status);
  const hash = createHash('sha256'); const out = fs.createWriteStream(dest); let got = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    out.write(value); hash.update(value); got += value.length;
  }
  await new Promise((ok, no) => { out.end(() => ok()); out.on('error', no); });
  if (bytes && got !== bytes) throw new Error('bytes_mismatch ' + got);
  if (hash.digest('hex') !== sha) throw new Error('sha_mismatch');
}

function sevenZipExtract(archive, dest) {
  for (const tool of ['7z', '7za', '7zr', 'tar']) {
    try { cp.execFileSync(tool, ['x', '-y', '-o' + dest, archive], { stdio: 'ignore', timeout: 600000 }); return; }
    catch { /* next tool */ }
  }
  throw new Error('no 7z extractor available');
}

(async () => {
  const part = PINS.retroarch.parts.find((p) => p.type === '7z' && /RetroArch\.7z$/.test(p.url));
  if (!part) throw new Error('retroarch RetroArch.7z pin missing');
  const root = path.join(__dirname, '..');
  const cacheDir = path.join(root, '.cache', 'bundled-ra');
  fs.mkdirSync(cacheDir, { recursive: true });
  const cached = path.join(cacheDir, part.sha256 + '.7z');
  if (!(fs.existsSync(cached) && createHash('sha256').update(fs.readFileSync(cached)).digest('hex') === part.sha256)) {
    console.log('download', part.url);
    const tmpf = cached + '.tmp';
    await download(part.url, tmpf, part.sha256, part.bytes);
    fs.renameSync(tmpf, cached);
  }
  const stage = path.join(cacheDir, 'extract');
  fs.rmSync(stage, { recursive: true, force: true });
  fs.mkdirSync(stage, { recursive: true });
  sevenZipExtract(cached, stage);
  const raRoot = path.join(stage, 'RetroArch-Win64');
  if (!fs.existsSync(path.join(raRoot, 'retroarch.exe'))) throw new Error('retroarch.exe not found after extract');
  for (const d of TRIM_DIRS) fs.rmSync(path.join(raRoot, d), { recursive: true, force: true });
  const out = path.join(root, 'build', 'bundled-ra');
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  fs.renameSync(raRoot, path.join(out, 'RetroArch'));
  let size = 0, files = 0;
  (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else { size += fs.statSync(p).size; files++; } } })(out);
  console.log('bundled RetroArch staged at build/bundled-ra/RetroArch:', files, 'files,', Math.round(size / 1e6), 'MB (trimmed:', TRIM_DIRS.join(', ') + ')');
})().catch((e) => { console.error(e.message || e); process.exit(1); });
