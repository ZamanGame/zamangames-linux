// ROM identity: the serial/product code stored inside the dump itself, used to look up
// covers by code (archive.org scans are titled with [SERIAL]; GameTDB uses the DS/3DS
// game code). Read-only, bounds-checked, null on any deviation.
//   ps2/ps1: ISO9660 SYSTEM.CNF boot line ("BOOT2 = cdrom0:\SLUS_209.46;1") or a
//            serial-named executable in the root directory.
//   psp:     ISO9660 /PSP_GAME/PARAM.SFO (DISC_ID + TITLE).
//   ps3:     main/ps3-sfo.js (TITLE_ID + TITLE).
//   nds:     header game code at 0x0C (4 chars).
//   3ds:     NCSD magic at 0x100, product code "CTR-P-XXXX" at 0x150.
const fs = require('fs');
const ps3sfo = require('./ps3-sfo');

const SERIAL_UND = /^([A-Z]{4})_(\d{3})\.(\d{2})$/; // SLUS_209.46
const toSerial = (m) => (m ? `${m[1].toUpperCase()}-${m[2]}${m[3]}` : null);

// PS2/PS1 serial from an ISO9660 image.
function psxSerial(isoPath) {
  try {
    const cnf = ps3sfo.isoRead(isoPath, ['SYSTEM.CNF']);
    if (cnf) {
      const m = cnf.toString('latin1').match(/BOOT\d?\s*=\s*cdrom\d?:?\\?\s*([A-Za-z]{4})_(\d{3})\.(\d{2})/);
      if (m) return toSerial(m);
    }
    for (const n of ps3sfo.isoRootNames(isoPath) || []) {
      const m = n.replace(/;1$/, '').match(SERIAL_UND);
      if (m) return toSerial(m);
    }
  } catch { /* fall through */ }
  return null;
}

// PSP identity (serial + title) from the disc's PARAM.SFO.
function pspIdentity(isoPath) {
  const buf = ps3sfo.isoRead(isoPath, ['PSP_GAME', 'PARAM.SFO']);
  if (!buf) return null;
  const r = ps3sfo.parseSfo(buf, 0, buf.length); // parseSfo reads DISC_ID too
  return r ? { serial: r.titleId, title: r.title } : null;
}

function readAt(file, off, len) {
  let fd;
  try {
    const st = fs.statSync(file);
    if (!st.isFile() || st.size < off + len) return null;
    fd = fs.openSync(file, 'r');
    const b = Buffer.alloc(len);
    if (fs.readSync(fd, b, 0, len, off) < len) return null;
    return b;
  } catch { return null; }
  finally { if (fd != null) try { fs.closeSync(fd); } catch { /* ignore */ } }
}

// DS/3DS 4-character game code (what GameTDB indexes art by).
function cartCode(romPath) {
  if (/\.nds$/i.test(String(romPath || ''))) {
    const h = readAt(romPath, 0x0c, 4);
    const c = h && h.toString('ascii');
    return c && /^[A-Z0-9]{4}$/.test(c) ? c : null;
  }
  if (/\.(3ds|cci)$/i.test(String(romPath || ''))) {
    const magic = readAt(romPath, 0x100, 4);
    if (!magic || magic.toString('ascii') !== 'NCSD') return null;
    const pc = readAt(romPath, 0x150, 16);
    const m = pc && pc.toString('ascii').replace(/\0.*$/s, '').match(/-([A-Z0-9]{4})$/);
    return m ? m[1] : null;
  }
  return null;
}

// The code's last character carries the region (E=USA, P=Europe, J=Japan, ...), mapped
// to the folder names GameTDB serves art under.
const TDB_REGIONS = { E: 'US', P: 'EU', J: 'JA', D: 'DE', F: 'FR', S: 'ES', I: 'IT', H: 'NL', K: 'KO', U: 'AU' };
function tdbRegions(code) {
  const first = TDB_REGIONS[code[3]] || 'US';
  return [first, 'US', 'EU', 'JA'].filter((v, i, a) => a.indexOf(v) === i);
}

// One identity pass per game, shaped for the covers job: { serial, code, extraTitles }.
function identify(system, gamePath) {
  try {
    if (system === 'ps3') { const r = ps3sfo.sfoForGamePath(gamePath); return r ? { serial: r.titleId, extraTitles: r.title ? [r.title] : [] } : {}; }
    if (system === 'ps2' || system === 'ps1') { const s = psxSerial(gamePath); return s ? { serial: s } : {}; }
    if (system === 'psp') { const r = pspIdentity(gamePath); return r ? { serial: r.serial, extraTitles: r.title ? [r.title] : [] } : {}; }
    if (system === 'ds' || system === '3ds') { const c = cartCode(gamePath); return c ? { code: c } : {}; }
  } catch { /* identity is a hint only */ }
  return {};
}

module.exports = { psxSerial, pspIdentity, cartCode, tdbRegions, identify };
