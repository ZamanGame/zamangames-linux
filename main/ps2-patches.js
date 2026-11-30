// PS2 widescreen patches from the official PCSX2 patch archive (github.com/PCSX2/
// pcsx2_patches - the repo PCSX2 builds pull their patches from). Fetched per game by
// serial+ELF CRC, cached locally, copied into the emulator's own cheats_ws folder so
// PCSX2 applies it whenever widescreen patches are on (our graphics engine writes
// EnableWideScreenPatches for 16:9). Settings/patches only: no game files. Never
// overwrites a file that is already there (the user's or PCSX2's own copy wins).
// Offline -> nothing changes, the hardware-automatic settings still apply.
const fs = require('fs');
const path = require('path');
const https = require('https');
const { ps2ElfInfo } = require('./ps2-elf');

const PATCH_BASE = 'https://raw.githubusercontent.com/PCSX2/pcsx2_patches/master/patches';
const patchFileName = (serial, crc) => `${serial}_${crc}.pnach`;
const patchUrl = (serial, crc) => `${PATCH_BASE}/${encodeURIComponent(patchFileName(serial, crc))}`;

function fetchText(url, timeoutMs) {
  return new Promise((resolve) => {
    let u;
    try { u = new URL(url); } catch { return resolve(null); }
    const req = https.get(u, { headers: { 'User-Agent': 'ZamanGames-patches/1.0' }, timeout: timeoutMs }, (res) => {
      if (res.statusCode !== 200) { res.resume(); return resolve(null); }
      const chunks = []; let n = 0;
      res.on('data', (c) => { n += c.length; if (n > 1024 * 1024) req.destroy(new Error('too large')); else chunks.push(c); });
      res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      res.on('error', () => resolve(null));
    });
    req.on('timeout', () => { req.destroy(); resolve(null); });
    req.on('error', () => resolve(null));
  });
}

// A real pnach always carries its gametitle= header; anything else is not ours to place.
const looksLikePnach = (text) => typeof text === 'string' && /^\s*gametitle=./im.test(text) && /^\s*\[.+\]\s*$/m.test(text);

// status: cached | fetched | none (archive has no patch) | offline | bad-iso
async function ensurePatch(isoPath, cacheDir, opts = {}) {
  const info = ps2ElfInfo(isoPath);
  if (!info) return { status: 'bad-iso' };
  const file = path.join(cacheDir, patchFileName(info.serial, info.crc));
  try { if (fs.statSync(file).isFile()) return { status: 'cached', file, ...info }; } catch { /* not cached */ }
  const marker = file + '.missing';
  try { if (fs.statSync(marker).isFile() && Date.now() - fs.statSync(marker).mtimeMs < 7 * 24 * 3600 * 1000) return { status: 'none', ...info }; } catch { /* no marker */ }
  const fetcher = opts.fetch || fetchText;
  const text = await fetcher(patchUrl(info.serial, info.crc), opts.timeoutMs || 8000);
  if (text === null || text === undefined) return { status: 'offline', ...info };
  fs.mkdirSync(cacheDir, { recursive: true });
  if (!looksLikePnach(text)) { try { fs.writeFileSync(marker, 'no patch in archive'); } catch { /* best-effort */ } return { status: 'none', ...info }; }
  try { fs.unlinkSync(marker); } catch { /* none */ }
  fs.writeFileSync(file + '.tmp', text); fs.renameSync(file + '.tmp', file);
  return { status: 'fetched', file, ...info };
}

// PCSX2's writable root: portable marker next to the exe -> exe dir, else Documents\PCSX2
// (same convention as main/saves-backup.js). cheats_ws lives under that root
// (PCSX2 FileLocations: cheats_ws folder for user widescreen patches).
function pcsx2Root(exe, docsDir) {
  const exeDir = exe ? path.dirname(exe) : null;
  if (exeDir && (fs.existsSync(path.join(exeDir, 'portable.txt')) || fs.existsSync(path.join(exeDir, 'portable.ini')))) return exeDir;
  return docsDir ? path.join(docsDir, 'PCSX2') : null;
}

// Copy a cached patch into the emulator's cheats_ws. Never overwrites an existing file.
function applyCached(exe, info, cacheDir, docsDir) {
  try {
    const root = pcsx2Root(exe, docsDir);
    if (!root) return { ok: false, reason: 'no-root' };
    const src = path.join(cacheDir, patchFileName(info.serial, info.crc));
    if (!fs.existsSync(src)) return { ok: false, reason: 'not-cached' };
    const destDir = path.join(root, 'cheats_ws');
    const dest = path.join(destDir, patchFileName(info.serial, info.crc));
    if (fs.existsSync(dest)) return { ok: true, placed: false, file: dest, reason: 'exists' };
    fs.mkdirSync(destDir, { recursive: true });
    fs.copyFileSync(src, dest);
    return { ok: true, placed: true, file: dest };
  } catch (e) { return { ok: false, reason: String(e && e.message || e).slice(0, 120) }; }
}

// Full launch-time path: ISO -> serial+CRC -> (cached or fetched) patch -> cheats_ws.
// Best-effort and silent: any failure leaves the launch exactly as it was.
async function applyForGame(exe, isoPath, opts = {}) {
  const cacheDir = opts.cacheDir;
  if (!cacheDir) return { ok: false, reason: 'no-cache-dir' };
  const r = await ensurePatch(isoPath, cacheDir, opts);
  if (!r.file) return { ok: false, reason: r.status };
  return { ok: true, patchStatus: r.status, ...applyCached(exe, r, cacheDir, opts.docsDir) };
}

module.exports = { patchUrl, patchFileName, ensurePatch, applyCached, applyForGame, pcsx2Root, looksLikePnach, PATCH_BASE };
