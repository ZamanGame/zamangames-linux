// PS3 game identity (title + serial) from PARAM.SFO, used by covers matching.
// Two dump layouts are read:
//   - JB folder:  <game folder>/PS3_GAME/PARAM.SFO
//   - ISO image:  /PS3_GAME/PARAM.SFO inside a plain ISO9660 filesystem
// The SFO fields read are TITLE_ID (e.g. "BLES01976") and TITLE (the display name the
// console itself shows, e.g. "Minecraft: PlayStation 3 Edition") - the cleanest possible
// input for cover name matching, far better than whatever the ISO file happens to be named.
// Everything is bounds-checked; any deviation returns null. Read-only: never writes.
// NOTE: a copy of the ISO9660 walk also lives in main/ps3-config.js (per-game RPCS3
// configs, PR #36). Kept self-contained so either branch merges first; dedupe after both land.
const fs = require('fs');
const path = require('path');

// ---- SFO parsing (buffer-level, shared by both layouts) ----
// Header: u32 magic "\0FSF" (0x46534600), u32 version, u32 keyTableStart, u32 dataTableStart,
// u32 entryCount; then count 16-byte index entries (keyOff u16, fmt u16, len u32, maxLen u32, dataOff u32).
function parseSfo(buf, off = 0, maxLen = buf.length) {
  try {
    if (!buf || off + 20 > buf.length || 20 > maxLen) return null;
    { const mg = buf.readUInt32LE(off); if (mg !== 0x46535000 && mg !== 0x46534600) return null; } // real files start with bytes 00 50 53 46 ("\0PSF"); the old constant is kept so nothing that parsed before stops parsing
    const keyStart = buf.readUInt32LE(off + 8);
    const dataStart = buf.readUInt32LE(off + 12);
    const count = buf.readUInt32LE(off + 16);
    if (count > 500) return null;
    const out = {};
    for (let i = 0; i < count; i++) {
      const e = off + 20 + i * 16;
      if (e + 16 > buf.length || 20 + i * 16 + 16 > maxLen) return null;
      const kOff = off + keyStart + buf.readUInt16LE(e);
      const dLen = buf.readUInt32LE(e + 4);
      const dOff = off + dataStart + buf.readUInt32LE(e + 12);
      if (kOff >= buf.length || dOff > buf.length || dOff + Math.min(dLen, 512) > buf.length) continue;
      let key = '';
      for (let p = kOff; p < Math.min(kOff + 64, buf.length) && buf[p] !== 0; p++) key += String.fromCharCode(buf[p]);
      if (!key) continue;
      const val = buf.toString('utf8', dOff, dOff + Math.min(dLen, 512)).replace(/\0.*$/s, '').trim();
      out[key] = val;
    }
    const titleId = /^[A-Z]{4}\d{5}$/.test(out.TITLE_ID || '') ? out.TITLE_ID
      : /^[A-Z]{4}\d{5}$/.test(out.DISC_ID || '') ? out.DISC_ID : null; // PSP SFO uses DISC_ID
    const title = typeof out.TITLE === 'string' && out.TITLE ? out.TITLE.slice(0, 256) : null;
    if (!titleId && !title) return null;
    return { titleId, title };
  } catch { return null; }
}

// ---- JB folder layout ----
function sfoFromDir(dir) {
  try {
    const st = fs.statSync(dir);
    if (!st.isDirectory()) return null;
    // Case-insensitive one-level lookup (dumps vary: PS3_GAME / ps3_game).
    let gameDir = null;
    for (const n of fs.readdirSync(dir)) { if (n.toUpperCase() === 'PS3_GAME') { gameDir = path.join(dir, n); break; } }
    if (!gameDir) return null;
    let sfoFile = null;
    for (const n of fs.readdirSync(gameDir)) { if (n.toUpperCase() === 'PARAM.SFO') { sfoFile = path.join(gameDir, n); break; } }
    if (!sfoFile) return null;
    const fst = fs.statSync(sfoFile);
    if (!fst.isFile() || fst.size > 1024 * 1024) return null;
    return parseSfo(fs.readFileSync(sfoFile));
  } catch { return null; }
}

// ---- ISO9660 layout: primary volume descriptor at sector 16, root directory record at
// byte 156 of the PVD, directory records walked down /PS3_GAME/PARAM.SFO. ----
// Iterate the records of one directory's data buffer (records are buffer-relative; each
// record carries its own child extent/length for the next fd read).
function dirRecords(buf) {
  const out = [];
  let off = 0;
  while (off + 34 <= buf.length) {
    const rl = buf[off];
    if (rl === 0) { off = Math.ceil((off + 1) / 2048) * 2048; continue; } // zero padding to the next sector
    if (off + rl > buf.length) break;
    const flags = buf[off + 25];
    const nameLen = buf[off + 32];
    if (off + 33 + nameLen > buf.length) break;
    let name = buf.toString('ascii', off + 33, off + 33 + nameLen).replace(/;1$/, '');
    if (nameLen === 1 && buf[off + 33] === 0) name = '.';
    if (nameLen === 1 && buf[off + 33] === 1) name = '..';
    out.push({ name, isDir: (flags & 2) !== 0, off });
    off += rl;
  }
  return out;
}

function sfoFromIso(isoPath) {
  const buf = isoRead(isoPath, ['PS3_GAME', 'PARAM.SFO']);
  return buf ? parseSfo(buf, 0, buf.length) : null;
}

// Read one file out of a plain ISO9660 image by its path segments (e.g. ['PS3_GAME',
// 'PARAM.SFO'] or ['SYSTEM.CNF']). Returns a Buffer or null. Primary volume descriptor
// at sector 16, root directory record at byte 156 of the PVD, directory records walked
// down the path. Everything is bounds-checked; any deviation returns null.
function isoRead(isoPath, segments) {
  let fd;
  try {
    if (!/\.iso$/i.test(String(isoPath || ''))) return null;
    const st = fs.statSync(isoPath);
    if (!st.isFile() || st.size < 20 * 2048) return null;
    fd = fs.openSync(isoPath, 'r');
    const head = Buffer.alloc(18 * 2048); // PVD (sector 16) + root dir record
    if (fs.readSync(fd, head, 0, head.length, 0) < head.length) return null;
    const pvd = 16 * 2048;
    if (head[pvd] !== 1 || head.toString('ascii', pvd + 1, pvd + 6) !== 'CD001') return null;
    const root = pvd + 156;
    // A child extent may live past the head buffer; read each directory's data on demand.
    const readDir = (rec) => {
      const len = rec.readUInt32LE(10); const lba = rec.readUInt32LE(2);
      if (len > 2 * 1024 * 1024) return null; // sanity cap
      const b = Buffer.alloc(Math.ceil(len / 2048) * 2048);
      if (fs.readSync(fd, b, 0, b.length, lba * 2048) < len) return null;
      return b;
    };
    let dirBuf = readDir(head.subarray(root));
    if (!dirBuf) return null;
    for (let s = 0; s < segments.length; s++) {
      const last = s === segments.length - 1;
      const rec = dirRecords(dirBuf).find((r) => r.name.toUpperCase() === segments[s].toUpperCase() && (last ? !r.isDir : r.isDir));
      if (!rec) return null;
      if (!last) { dirBuf = readDir(dirBuf.subarray(rec.off)); if (!dirBuf) return null; continue; }
      const len = dirBuf.readUInt32LE(rec.off + 10);
      if (len > 64 * 1024 * 1024) return null;
      const out = Buffer.alloc(len);
      if (fs.readSync(fd, out, 0, len, dirBuf.readUInt32LE(rec.off + 2) * 2048) < len) return null;
      return out;
    }
    return null;
  } catch { return null; }
  finally { if (fd != null) try { fs.closeSync(fd); } catch { /* ignore */ } }
}

// Names of the entries in the ISO's root directory (for serial-style fallback scans).
function isoRootNames(isoPath) {
  let fd;
  try {
    if (!/\.iso$/i.test(String(isoPath || ''))) return null;
    const st = fs.statSync(isoPath);
    if (!st.isFile() || st.size < 20 * 2048) return null;
    fd = fs.openSync(isoPath, 'r');
    const head = Buffer.alloc(18 * 2048);
    if (fs.readSync(fd, head, 0, head.length, 0) < head.length) return null;
    const pvd = 16 * 2048;
    if (head[pvd] !== 1 || head.toString('ascii', pvd + 1, pvd + 6) !== 'CD001') return null;
    const rec = head.subarray(pvd + 156);
    const len = rec.readUInt32LE(10); const lba = rec.readUInt32LE(2);
    if (len > 2 * 1024 * 1024) return null;
    const b = Buffer.alloc(Math.ceil(len / 2048) * 2048);
    if (fs.readSync(fd, b, 0, b.length, lba * 2048) < len) return null;
    return dirRecords(b).map((r) => r.name);
  } catch { return null; }
  finally { if (fd != null) try { fs.closeSync(fd); } catch { /* ignore */ } }
}

// Dispatch on the game path: folder dump -> JB layout; .iso file -> ISO9660. Anything
// else (or any failure) is null and the caller falls back to file-name matching.
function sfoForGamePath(gamePath) {
  try {
    const st = fs.statSync(gamePath);
    if (st.isDirectory()) return sfoFromDir(gamePath);
    if (st.isFile()) return sfoFromIso(gamePath);
  } catch { /* missing/unreadable: no identity */ }
  return null;
}


// An installed (folder) game: PARAM.SFO and USRDIR sit at the top of the folder, and the folder name
// must equal the TITLE_ID inside the SFO. A mismatch returns null: the app never guesses which of two
// disagreeing ids is the game.
function sfoFromInstalledDir(dir) {
  try {
    if (!fs.statSync(dir).isDirectory()) return null;
    let sfoFile = null, usrdir = null;
    for (const n of fs.readdirSync(dir)) {
      const un = n.toUpperCase();
      if (un === 'PARAM.SFO') sfoFile = path.join(dir, n);
      else if (un === 'USRDIR') usrdir = path.join(dir, n);
    }
    if (!sfoFile || !usrdir) return null;
    let eboot = false;
    for (const n of fs.readdirSync(usrdir)) { if (n.toUpperCase() === 'EBOOT.BIN') { eboot = true; break; } }
    if (!eboot) return null;
    const fst = fs.statSync(sfoFile);
    if (!fst.isFile() || fst.size > 1024 * 1024) return null;
    const sfo = parseSfo(fs.readFileSync(sfoFile));
    if (!sfo || !sfo.titleId || !/^[A-Z]{4}\d{5}$/.test(sfo.titleId)) return null;
    if (sfo.titleId !== path.basename(dir).toUpperCase()) return null;
    return sfo;
  } catch { return null; }
}

module.exports = { parseSfo, sfoFromDir, sfoFromInstalledDir, sfoFromIso, sfoForGamePath, isoRead, isoRootNames };
