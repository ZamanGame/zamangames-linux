// Positive disc evidence for files that several systems could claim (shared folders).
// Only content that names a console counts: SYSTEM.CNF BOOT2 (PS2) / BOOT (PS1) and
// /PSP_GAME (PSP) inside a plain ISO9660 image. CD vs DVD, size, or extension never
// proves a console. No evidence -> null, and the caller keeps the file ambiguous.
const fs = require('fs');
const path = require('path');
const ps3sfo = require('./ps3-sfo');
const chdRead = require('./chd-read');

// CHD v5 header + metadata chain: only the media type is read (no hunk decompression).
// CD tags (CHT2/CHTR/CHCD), GD-ROM (CHGD), DVD ('DVD '). Media type is NOT a console: it only
// rules systems out (a DVD cannot be a PS1/Saturn/Dreamcast disc; a CD cannot be GC/Wii/PS3/Xbox).
function chdMedia(file) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const h = Buffer.alloc(124);
    if (fs.readSync(fd, h, 0, 124, 0) < 124 || h.toString('latin1', 0, 8) !== 'MComprHD' || h.readUInt32BE(12) !== 5) return null;
    let off = Number(h.readBigUInt64BE(48));
    const seen = new Set();
    for (let i = 0; off > 0 && i < 256 && !seen.has(off); i++) {
      seen.add(off);
      const e = Buffer.alloc(16);
      if (fs.readSync(fd, e, 0, 16, off) < 16) break;
      const tag = e.toString('latin1', 0, 4);
      if (tag === 'CHGD') return 'gd';
      if (tag === 'CHT2' || tag === 'CHTR' || tag === 'CHCD') return 'cd';
      if (tag === 'DVD ') return 'dvd';
      off = Number(e.readBigUInt64BE(8));
    }
  } catch { /* no evidence */ } finally { if (fd != null) try { fs.closeSync(fd); } catch { /* ignore */ } }
  return null;
}
const CD_ONLY = ['ps1', 'saturn', 'dc'], NOT_CD = ['gamecube', 'wii', 'ps3', 'xbox360'];
// Systems that content rules OUT for this file (ids). Empty = no evidence.
function chdExcludes(file) {
  const m = chdMedia(file);
  if (m === 'dvd') return CD_ONLY;
  if (m === 'cd') return NOT_CD;
  if (m === 'gd') return ['ps1', 'ps2', 'psp', 'saturn', 'ps3', 'gamecube', 'wii', 'xbox360'];
  return [];
}

// ISO9660 directory records: name, whether it is a directory, and its offset in the buffer.
// Zero length means padding to the next 2048-byte sector. The ";1" version suffix is dropped, and the
// "." and ".." entries are named rather than left as raw bytes.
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
    let name = buf.toString('ascii', off + 33, off + 33 + nameLen).replace(/;\d+$/, '');
    if (nameLen === 1 && buf[off + 33] === 0) name = '.';
    if (nameLen === 1 && buf[off + 33] === 1) name = '..';
    out.push({ name, isDir: (flags & 2) !== 0, off });
    off += rl;
  }
  return out;
}

// Minimal ISO9660 walk over any readAt(pos, len) -> Buffer|null (a plain file or a decoded CHD).
function isoWalk(readAt, segments) {
  const head = readAt(16 * 2048, 2048);
  if (!head || head[0] !== 1 || head.toString('ascii', 1, 6) !== 'CD001') return null;
  const readDir = (rec) => { const len = rec.readUInt32LE(10), lba = rec.readUInt32LE(2); if (len > 2 * 1024 * 1024) return null; return readAt(lba * 2048, Math.ceil(len / 2048) * 2048); };
  let dir = readDir(head.subarray(156));
  if (!dir) return null;
  if (!segments.length) return dirRecords(dir).map((r) => r.name);
  for (let i = 0; i < segments.length; i++) {
    const last = i === segments.length - 1;
    const rec = dirRecords(dir).find((r) => r.name.toUpperCase() === segments[i].toUpperCase() && (last ? !r.isDir : r.isDir));
    if (!rec) return null;
    if (!last) { dir = readDir(dir.subarray(rec.off)); if (!dir) return null; continue; }
    const len = dir.readUInt32LE(rec.off + 10);
    return len > 1024 * 1024 ? null : readAt(dir.readUInt32LE(rec.off + 2) * 2048, len);
  }
  return null;
}
// Console named by the disc content itself, or null. Only positive evidence counts.
function contentEvidence(readAt) {
  try {
    const sys0 = readAt(0, 32);
    if (sys0 && sys0.toString('latin1', 0, 15) === 'SEGA SEGASATURN') return 'saturn';
    const names = isoWalk(readAt, []);
    if (names) {
      const up = names.map((n) => n.toUpperCase());
      if (up.includes('PS3_GAME')) return 'ps3';
      if (up.includes('PSP_GAME')) return 'psp';
      const cnf = isoWalk(readAt, ['SYSTEM.CNF']);
      if (cnf) { const t = cnf.toString('latin1'); if (/^\s*BOOT2\s*=/im.test(t)) return 'ps2'; if (/^\s*BOOT\s*=/im.test(t)) return 'ps1'; }
      return null;
    }
    const m = readAt(0x18, 8);
    if (m && m.readUInt32BE(0) === 0x5D1C9EA3) return 'wii';
    if (m && m.readUInt32BE(4) === 0xC2339F3D) return 'gamecube';
  } catch { /* no evidence */ }
  return null;
}
function fileReader(file) {
  let fd;
  try { fd = fs.openSync(file, 'r'); } catch { return { readAt: () => null, close() {} }; }
  return { readAt: (pos, n) => { try { const b = Buffer.alloc(n); return fs.readSync(fd, b, 0, n, pos) === n ? b : null; } catch { return null; } }, close() { try { fs.closeSync(fd); } catch { /* closed */ } } };
}
function isoEvidence(isoPath) { const r = fileReader(isoPath); try { return contentEvidence(r.readAt); } finally { r.close(); } }
// CUE/BIN: find the BINARY track and read through its sector layout, so the same ISO9660
// content check works for every mode (MODE1/2048 through MODE2/2352).
function cueEvidence(cuePath) {
  let bin, size = 2352, offset = 24;
  try {
    if (fs.statSync(cuePath).size > 1024 * 1024) return null;
    const text = fs.readFileSync(cuePath, 'utf8');
    const fm = text.match(/^\s*FILE\s+(?:"([^"]+)"|(\S+))\s+BINARY\s*$/im);
    if (!fm) return null;
    bin = path.resolve(path.dirname(cuePath), fm[1] || fm[2]);
    if (!fs.existsSync(bin)) return null;
    const tm = text.match(/^\s*TRACK\s+\d+\s+(\S+)\s*$/im);
    const mode = tm ? tm[1].toUpperCase() : '';
    if (mode === 'MODE1/2048') { size = 2048; offset = 0; }
    else if (mode === 'MODE2/2336') { size = 2336; offset = 8; }
    else if (mode === 'MODE1/2352') { size = 2352; offset = 16; }
  } catch { /* no evidence */ return null; }
  let fd;
  try { fd = fs.openSync(bin, 'r'); } catch { return null; }
  try {
    // pos/n are in the 2048-byte-per-sector logical image; map each piece onto its sector.
    const readAt = (pos, n) => {
      try {
        const out = Buffer.alloc(n);
        let got = 0;
        while (got < n) {
          const p = pos + got, sector = Math.floor(p / 2048), inner = p % 2048;
          const want = Math.min(n - got, 2048 - inner);
          const b = Buffer.alloc(want);
          if (fs.readSync(fd, b, 0, want, sector * size + offset + inner) !== want) return null;
          b.copy(out, got);
          got += want;
        }
        return out;
      } catch { return null; }
    };
    return contentEvidence(readAt);
  } catch { /* no evidence */ } finally { if (fd != null) try { fs.closeSync(fd); } catch { /* ignore */ } }
  return null;
}
// Lone BIN: try the common CD/DVD layouts in order, probing the ISO9660 signature first so a
// file that only matches one layout is not read through the wrong sector mapping.
function binEvidence(binPath) {
  const layouts = [
    { size: 2048, offset: 0 },    // plain 2048-byte sectors
    { size: 2352, offset: 24 },   // raw MODE2/2352
    { size: 2352, offset: 16 },   // raw MODE1/2352
  ];
  let fd;
  try { fd = fs.openSync(binPath, 'r'); } catch { return null; }
  try {
    for (const { size, offset } of layouts) {
      const probe = Buffer.alloc(2048);
      let ok = false;
      try { ok = fs.readSync(fd, probe, 0, 2048, 16 * size + offset) === 2048; } catch { ok = false; }
      if (!ok || probe[0] !== 1 || probe.toString('ascii', 1, 6) !== 'CD001') continue;
      // pos/n are in the 2048-byte-per-sector logical image; map each piece onto its sector.
      const readAt = (pos, n) => {
        try {
          const out = Buffer.alloc(n);
          let got = 0;
          while (got < n) {
            const p = pos + got, sector = Math.floor(p / 2048), inner = p % 2048;
            const want = Math.min(n - got, 2048 - inner);
            const b = Buffer.alloc(want);
            if (fs.readSync(fd, b, 0, want, sector * size + offset + inner) !== want) return null;
            b.copy(out, got);
            got += want;
          }
          return out;
        } catch { return null; }
      };
      const ev = contentEvidence(readAt);
      if (ev) return ev;
    }
  } catch { /* no evidence */ } finally { if (fd != null) try { fs.closeSync(fd); } catch { /* ignore */ } }
  return null;
}
// CHD: decode a few sectors in pure Node. Returns { console, media, decoded } so callers can tell
// "decoded, no console marker" from "could not decode (flac, parent, v1-4, damaged)".
function chdEvidence(file) {
  const c = chdRead.open(file);
  if (!c) return { console: null, media: null, decoded: false };
  try {
    const probe = c.readUser(16);
    const decoded = !!probe;
    return { console: decoded ? contentEvidence(c.readAt) : null, media: c.media, decoded };
  } finally { c.close(); }
}
// perSystem: [{sys, files:[{path,...}]}]. A path claimed by 2+ systems is resolved only
// by positive evidence; otherwise it stays in every claimant, flagged ambiguousWith.
// opts.target(id, file) -> { sys } when that system exists, is enabled and accepts the file type (else null).
// Content evidence that names a system outside the claimants moves the file there (as reassignPs3 does for
// PS3); when that system cannot take it, the file stays visible, flagged with detectedSystem, and never launches.
function resolveShared(perSystem, opts = {}) {
  const claims = new Map();
  for (const x of perSystem) for (const f of x.files) {
    const k = f.path.toLowerCase();
    (claims.get(k) || claims.set(k, []).get(k)).push({ x, f });
  }
  const added = [];
  const entryFor = (sys) => perSystem.concat(added).find((x) => x.sys.id === sys.id) || (added.push({ sys, files: [], sibByDir: null }), added[added.length - 1]);
  for (const list of claims.values()) {
    if (list.length < 2) continue;
    const ids = list.map((c) => c.x.sys.id);
    const file = list[0].f.path;
    let keep = ids, ev = null;
    if (/\.iso$/i.test(file)) ev = isoEvidence(file);
    else if (/\.chd$/i.test(file)) ev = chdEvidence(file).console;
    else if (/\.cue$/i.test(file)) ev = cueEvidence(file);
    else if (/\.bin$/i.test(file)) ev = binEvidence(file);
    if (ev && ids.includes(ev)) keep = [ev];
    else if (ev) {
      const tgt = opts.target && opts.target(ev, file);
      if (tgt) {
        const dest = entryFor(tgt.sys);
        if (!dest.files.some((g) => g.path.toLowerCase() === file.toLowerCase())) dest.files.push({ ...list[0].f, ambiguousWith: undefined });
        for (const c of list) c.x.files = c.x.files.filter((g) => g !== c.f);
        continue;
      }
      for (const c of list) { c.f.detectedSystem = ev; c.f.ambiguousWith = [ev]; }
      continue;
    } else if (/\.chd$/i.test(file)) { const ex = chdExcludes(file); const k = ids.filter((i) => !ex.includes(i)); if (k.length) keep = k; }
    for (const c of list) {
      if (!keep.includes(c.x.sys.id)) { c.x.files = c.x.files.filter((g) => g !== c.f); continue; }
      if (keep.length > 1) c.f.ambiguousWith = keep.filter((i) => i !== c.x.sys.id);
    }
  }
  for (const e of added) perSystem.push(e);
  return perSystem;
}
module.exports = { chdMedia, isoEvidence, chdEvidence, cueEvidence, binEvidence, resolveShared };
