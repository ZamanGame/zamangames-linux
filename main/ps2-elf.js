// PS2 identity for the official patch archive: the game serial AND the CRC32 of the
// boot ELF, which is exactly how PCSX2 names patch files (<SERIAL>_<ELF-CRC>.pnach in
// github.com/PCSX2/pcsx2_patches, the repo that ships patches with PCSX2 builds).
// Read-only, bounds-checked. NOTE: a third small ISO9660 walk (ps3-sfo.js and
// ps3-config.js carry siblings); kept self-contained so branches merge in any order.
const fs = require('fs');

// CRC32 (IEEE), matching PCSX2's GameCRC (CRC32 of the ELF file bytes).
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function dirRecords(buf) {
  const out = [];
  let off = 0;
  while (off + 34 <= buf.length) {
    const rl = buf[off];
    if (rl === 0) { off = Math.ceil((off + 1) / 2048) * 2048; continue; }
    if (off + rl > buf.length) break;
    const flags = buf[off + 25];
    const nameLen = buf[off + 32];
    if (off + 33 + nameLen > buf.length) break;
    const name = buf.toString('ascii', off + 33, off + 33 + nameLen).replace(/;1$/, '');
    out.push({ name, isDir: (flags & 2) !== 0, off });
    off += rl;
  }
  return out;
}

function openIso(isoPath) {
  if (!/\.iso$/i.test(String(isoPath || ''))) return null;
  const st = fs.statSync(isoPath);
  if (!st.isFile() || st.size < 20 * 2048) return null;
  const fd = fs.openSync(isoPath, 'r');
  const head = Buffer.alloc(18 * 2048);
  if (fs.readSync(fd, head, 0, head.length, 0) < head.length) { fs.closeSync(fd); return null; }
  const pvd = 16 * 2048;
  if (head[pvd] !== 1 || head.toString('ascii', pvd + 1, pvd + 6) !== 'CD001') { fs.closeSync(fd); return null; }
  const rec = head.subarray(pvd + 156);
  const len = rec.readUInt32LE(10); const lba = rec.readUInt32LE(2);
  if (len > 2 * 1024 * 1024) { fs.closeSync(fd); return null; }
  const root = Buffer.alloc(Math.ceil(len / 2048) * 2048);
  if (fs.readSync(fd, root, 0, root.length, lba * 2048) < len) { fs.closeSync(fd); return null; }
  return { fd, root };
}
function readFileAt(fd, dirBuf, recOff, cap) {
  const len = dirBuf.readUInt32LE(recOff + 10);
  if (len > cap) return null;
  const out = Buffer.alloc(len);
  if (fs.readSync(fd, out, 0, len, dirBuf.readUInt32LE(recOff + 2) * 2048) < len) return null;
  return out;
}

// { serial: 'SLUS-20946', crc: 'A1B2C3D4' } or null.
function ps2ElfInfo(isoPath) {
  let iso = null;
  try {
    iso = openIso(isoPath);
    if (!iso) return null;
    const { fd, root } = iso;
    const recs = dirRecords(root);
    // 1) SYSTEM.CNF tells us the real boot file (and serial) even when the disc is odd.
    const cnfRec = recs.find((r) => !r.isDir && r.name.toUpperCase() === 'SYSTEM.CNF');
    let bootName = null, serial = null;
    if (cnfRec) {
      const cnf = readFileAt(fd, root, cnfRec.off, 64 * 1024);
      const m = cnf && cnf.toString('latin1').match(/BOOT\d?\s*=\s*cdrom\d?:?\\?\s*([^\s;]+\.[A-Za-z0-9]{2})/i);
      if (m) bootName = m[1].split(/[\\/]/).pop();
      const sm = cnf && cnf.toString('latin1').match(/([A-Za-z]{4})_(\d{3})\.(\d{2})/);
      if (sm) serial = `${sm[1].toUpperCase()}-${sm[2]}${sm[3]}`;
    }
    // 2) Fallback: a serial-named executable in the root.
    if (!bootName) {
      const elfRec = recs.find((r) => !r.isDir && /^[A-Z]{4}_\d{3}\.\d{2}$/i.test(r.name));
      if (elfRec) { bootName = elfRec.name; const m = elfRec.name.match(/^([A-Z]{4})_(\d{3})\.(\d{2})$/i); serial = `${m[1].toUpperCase()}-${m[2]}${m[3]}`; }
    }
    if (!bootName || !serial) return null;
    // Boot file may sit in the root (usual) or one directory down (rare); try root first.
    let elf = null;
    const bootRec = recs.find((r) => !r.isDir && r.name.toUpperCase() === bootName.toUpperCase());
    if (bootRec) elf = readFileAt(fd, root, bootRec.off, 64 * 1024 * 1024);
    if (!elf) {
      for (const d of recs.filter((r) => r.isDir)) {
        const len = root.readUInt32LE(d.off + 10); const lba = root.readUInt32LE(d.off + 2);
        if (len > 2 * 1024 * 1024) continue;
        const db = Buffer.alloc(Math.ceil(len / 2048) * 2048);
        if (fs.readSync(fd, db, 0, db.length, lba * 2048) < len) continue;
        const r2 = dirRecords(db).find((r) => !r.isDir && r.name.toUpperCase() === bootName.toUpperCase());
        if (r2) { elf = readFileAt(fd, db, r2.off, 64 * 1024 * 1024); if (elf) break; }
      }
    }
    if (!elf || elf.length < 64 || elf.toString('latin1', 0, 4) !== '\x7fELF') return null;
    return { serial, crc: crc32(elf).toString(16).toUpperCase().padStart(8, '0') };
  } catch { return null; }
  finally { if (iso) try { fs.closeSync(iso.fd); } catch { /* ignore */ } }
}

module.exports = { crc32, ps2ElfInfo };
