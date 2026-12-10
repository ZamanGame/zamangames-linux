// Read-only CHD v5 reader in plain Node: just enough to read a few sectors at the start of a disc
// image so the scanner can look at SYSTEM.CNF / PSP_GAME / header magic. Ported from the libchdr
// decoding rules (map, huffman, cdlz/cdzl/cdzs, zlib, lzma, zstd, huff). Anything it cannot decode
// (flac, parent CHDs, v1-4, damaged data) returns null, never a guess.
const fs = require('fs');
const zlib = require('zlib');

const CD_FRAME = 2448, CD_SECTOR = 2352, CD_SUB = 96;
const SYNC = Buffer.from([0, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 0]);

// ---- MSB-first bit reader ----
class Bits {
  constructor(buf) { this.b = buf; this.pos = 0; } // pos in bits
  read(n) { let v = 0; for (let i = 0; i < n; i++) { const byte = this.b[this.pos >> 3] || 0; v = (v * 2) + ((byte >> (7 - (this.pos & 7))) & 1); this.pos++; } return v; }
}
// ---- canonical Huffman exactly as libchdr assigns codes ----
class Huff {
  constructor(numcodes, maxbits) { this.n = numcodes; this.max = maxbits; this.len = new Uint8Array(numcodes); }
  assign() {
    const h = new Array(33).fill(0);
    for (let i = 0; i < this.n; i++) { if (this.len[i] > this.max) return false; h[this.len[i]]++; }
    let cur = 0;
    for (let l = 32; l > 0; l--) { const next = (cur + h[l]) >> 1; if (l !== 1 && next * 2 !== cur + h[l]) return false; h[l] = cur; cur = next; }
    this.map = new Map();
    for (let i = 0; i < this.n; i++) if (this.len[i] > 0) this.map.set(this.len[i] * 0x100000000 + (h[this.len[i]]++), i);
    return true;
  }
  importRle(bits) {
    const nb = this.max >= 16 ? 5 : this.max >= 8 ? 4 : 3;
    let cur = 0;
    while (cur < this.n) {
      let v = bits.read(nb);
      if (v !== 1) this.len[cur++] = v;
      else {
        v = bits.read(nb);
        if (v === 1) this.len[cur++] = v;
        else { let rep = bits.read(nb) + 3; while (rep-- && cur < this.n) this.len[cur++] = v; }
      }
    }
    return cur === this.n && this.assign();
  }
  importHuff(bits) { // the tree format used by the 'huff' hunk codec
    const small = new Huff(24, 6);
    small.len[0] = bits.read(3);
    const start = bits.read(3) + 1; let count = 0;
    for (let i = 1; i < 24; i++) {
      if (i < start || count === 7) small.len[i] = 0;
      else { count = bits.read(3); small.len[i] = count === 7 ? 0 : count; }
    }
    if (!small.assign()) return false;
    let temp = this.n - 9, full = 0; while (temp) { temp >>= 1; full++; }
    let last = 0, cur = 0;
    while (cur < this.n) {
      const v = small.decode(bits);
      if (v < 0) return false;
      if (v !== 0) this.len[cur++] = last = v - 1;
      else { let c = bits.read(3) + 2; if (c === 9) c += bits.read(full); for (; c && cur < this.n; c--) this.len[cur++] = last; }
    }
    return cur === this.n && this.assign();
  }
  decode(bits) {
    let code = 0;
    for (let l = 1; l <= this.max; l++) {
      code = (code * 2) + bits.read(1);
      const s = this.map.get(l * 0x100000000 + code);
      if (s !== undefined) return s;
    }
    return -1;
  }
}

// ---- raw LZMA1 (lc=3 lp=0 pb=2, the CHD defaults) with a known output size ----
function lzmaRaw(src, outLen) {
  const lc = 3, lp = 0, pb = 2;
  const out = Buffer.alloc(outLen);
  let ip = 0, range = 0xFFFFFFFF, code = 0;
  if (src.length < 5) return null;
  ip = 1; for (let i = 0; i < 4; i++) code = ((code * 256) + src[ip++]) >>> 0;
  const probs = new Uint16Array(1846 + (0x300 << (lc + lp))).fill(1024);
  const IS_MATCH = 0, IS_REP = 192, IS_REP_G0 = 204, IS_REP_G1 = 216, IS_REP_G2 = 228, IS_REP0_LONG = 240, POS_SLOT = 432, SPEC_POS = 688, ALIGN = 802, LEN_CODER = 818, REP_LEN = 1332, LITERAL = 1846;
  const bit = (i) => {
    const bound = (range >>> 11) * probs[i];
    let r;
    if (code >>> 0 < bound >>> 0) { range = bound; probs[i] += (2048 - probs[i]) >> 5; r = 0; }
    else { range = (range - bound) >>> 0; code = (code - bound) >>> 0; probs[i] -= probs[i] >> 5; r = 1; }
    if (range < 0x1000000) { range = (range << 8) >>> 0; code = ((code << 8) | (src[ip++] || 0)) >>> 0; }
    return r;
  };
  const tree = (base, n) => { let m = 1; for (let i = 0; i < n; i++) m = (m << 1) | bit(base + m); return m - (1 << n); };
  const rtree = (base, n) => { let m = 1, s = 0; for (let i = 0; i < n; i++) { const b = bit(base + m); m = (m << 1) | b; s |= b << i; } return s; };
  const direct = (n) => { let r = 0; for (let i = 0; i < n; i++) { range >>>= 1; let t = 0; if (code >= range) { code = (code - range) >>> 0; t = 1; } r = ((r << 1) | t) >>> 0; if (range < 0x1000000) { range = (range << 8) >>> 0; code = ((code << 8) | (src[ip++] || 0)) >>> 0; } } return r; };
  const len = (base, ps) => {
    if (!bit(base)) return tree(base + 2 + (ps << 3), 3);
    if (!bit(base + 1)) return 8 + tree(base + 2 + 128 + (ps << 3), 3);
    return 16 + tree(base + 2 + 256, 8);
  };
  let op = 0, state = 0, r0 = 0, r1 = 0, r2 = 0, r3 = 0;
  while (op < outLen) {
    const pos = op, ps = pos & ((1 << pb) - 1);
    if (!bit(IS_MATCH + (state << 4) + ps)) {
      const prev = op ? out[op - 1] : 0;
      const lb = LITERAL + 0x300 * (((pos & ((1 << lp) - 1)) << lc) + (prev >> (8 - lc)));
      let sym = 1;
      if (state >= 7) { let mb = out[op - r0 - 1]; do { const m = (mb >> 7) & 1; mb <<= 1; const b = bit(lb + ((1 + m) << 8) + sym); sym = (sym << 1) | b; if (m !== b) break; } while (sym < 0x100); }
      while (sym < 0x100) sym = (sym << 1) | bit(lb + sym);
      out[op++] = sym & 255;
      state = state < 4 ? 0 : state < 10 ? state - 3 : state - 6;
      continue;
    }
    let l;
    if (bit(IS_REP + state)) {
      if (op === 0) return null;
      if (!bit(IS_REP_G0 + state)) {
        if (!bit(IS_REP0_LONG + (state << 4) + ps)) { state = state < 7 ? 9 : 11; out[op] = out[op - r0 - 1]; op++; continue; }
      } else {
        let d;
        if (!bit(IS_REP_G1 + state)) d = r1; else { if (!bit(IS_REP_G2 + state)) d = r2; else { d = r3; r3 = r2; } r2 = r1; }
        r1 = r0; r0 = d;
      }
      l = len(REP_LEN, ps); state = state < 7 ? 8 : 11;
    } else {
      r3 = r2; r2 = r1; r1 = r0;
      l = len(LEN_CODER, ps); state = state < 7 ? 7 : 10;
      const lenState = l < 4 ? l : 3;
      const slot = tree(POS_SLOT + (lenState << 6), 6);
      if (slot < 4) r0 = slot;
      else {
        const nd = (slot >> 1) - 1; let d = (2 | (slot & 1)) * 2 ** nd;
        if (slot < 14) d += rtree(SPEC_POS + d - slot, nd); // reverse tree base offset as in the spec
        else { d += direct(nd - 4) * 16; d += rtree(ALIGN, 4); }
        r0 = d >>> 0;
        if (r0 === 0xFFFFFFFF) break; // end marker
      }
    }
    l += 2;
    if (r0 >= op) return null;
    for (let i = 0; i < l && op < outLen; i++) { out[op] = out[op - r0 - 1]; op++; }
  }
  return op === outLen ? out : null;
}

const inflate = (buf, n) => { try { const o = zlib.inflateRawSync(buf, { maxOutputLength: n + 1 }); return o.length >= n ? o.subarray(0, n) : null; } catch { return null; } };
const unzstd = (buf, n) => { try { if (typeof zlib.zstdDecompressSync !== 'function') return null; const o = zlib.zstdDecompressSync(buf); return o.length >= n ? o.subarray(0, n) : null; } catch { return null; } };
function huffCodec(buf, n) {
  try {
    const bits = new Bits(buf), h = new Huff(256, 16);
    if (!h.importHuff(bits)) return null;
    const out = Buffer.alloc(n);
    for (let i = 0; i < n; i++) { const s = h.decode(bits); if (s < 0) return null; out[i] = s; }
    return out;
  } catch { return null; }
}
// CD wrappers: [ecc bitmap][base length 2-3 bytes][base stream][subcode zlib]
function cdCodec(base, src, destLen) {
  const frames = destLen / CD_FRAME, lenBytes = destLen < 65536 ? 2 : 3, ecc = Math.ceil(frames / 8), head = ecc + lenBytes;
  if (!Number.isInteger(frames) || src.length < head) return null;
  let clen = (src[ecc] << 8) | src[ecc + 1]; if (lenBytes > 2) clen = (clen << 8) | src[ecc + 2];
  const data = base(src.subarray(head, head + clen), frames * CD_SECTOR);
  if (!data) return null;
  const out = Buffer.alloc(destLen);
  for (let f = 0; f < frames; f++) {
    data.copy(out, f * CD_FRAME, f * CD_SECTOR, (f + 1) * CD_SECTOR);
    if (src[f >> 3] & (1 << (f & 7))) SYNC.copy(out, f * CD_FRAME); // sync header is stripped when ECC is regenerable
  }
  return out; // subcode is not needed to read user data
}
const CODECS = {
  zlib: inflate, lzma: lzmaRaw, zstd: unzstd, huff: huffCodec,
  cdzl: (s, n) => cdCodec(inflate, s, n), cdlz: (s, n) => cdCodec(lzmaRaw, s, n), cdzs: (s, n) => cdCodec(unzstd, s, n),
};

function open(file) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const rd = (pos, n) => { const b = Buffer.alloc(n); const g = fs.readSync(fd, b, 0, n, pos); return g === n ? b : null; };
    const h = rd(0, 124);
    if (!h || h.toString('latin1', 0, 8) !== 'MComprHD' || h.readUInt32BE(12) !== 5) { fs.closeSync(fd); return null; }
    const comps = [0, 1, 2, 3].map((i) => h.toString('latin1', 16 + i * 4, 20 + i * 4));
    const logical = Number(h.readBigUInt64BE(32)), mapOff = Number(h.readBigUInt64BE(40)), metaOff = Number(h.readBigUInt64BE(48));
    const hunkBytes = h.readUInt32BE(56), unitBytes = h.readUInt32BE(60);
    if (!hunkBytes || !unitBytes || hunkBytes > 4 * 1024 * 1024) { fs.closeSync(fd); return null; }
    const hunkCount = Math.ceil(logical / hunkBytes);
    if (h.readUInt32BE(104) | h.readUInt32BE(108)) { /* parent sha1 set: parent CHD */ }
    const parent = h.subarray(104, 124).some((x) => x !== 0);
    const compressed = comps[0] !== '\0\0\0\0';
    const entries = []; // {t, len, off}
    if (!compressed) {
      const m = rd(mapOff, hunkCount * 4); if (!m) { fs.closeSync(fd); return null; }
      for (let i = 0; i < hunkCount; i++) { const v = m.readUInt32BE(i * 4); entries.push(v === 0 ? { t: 12, len: 0, off: 0 } : { t: 4, len: hunkBytes, off: v * hunkBytes }); } // map value 0 = all-zero hunk (libchdr);
    } else {
      const rb = rd(mapOff, 16); if (!rb) { fs.closeSync(fd); return null; }
      const mapBytes = rb.readUInt32BE(0);
      const firstOff = rb.readUIntBE(4, 6), lenBits = rb[12], selfBits = rb[13], parBits = rb[14];
      const cm = rd(mapOff + 16, mapBytes); if (!cm) { fs.closeSync(fd); return null; }
      const bits = new Bits(cm), dec = new Huff(16, 8);
      if (!dec.importRle(bits)) { fs.closeSync(fd); return null; }
      const types = []; let last = 0, rep = 0;
      for (let i = 0; i < hunkCount; i++) {
        if (rep > 0) { types.push(last); rep--; continue; }
        const v = dec.decode(bits);
        if (v < 0) { fs.closeSync(fd); return null; }
        if (v === 7) { types.push(last); rep = 2 + dec.decode(bits); }
        else if (v === 8) { types.push(last); rep = 18 + (dec.decode(bits) << 4); rep += dec.decode(bits); }
        else types.push(last = v);
      }
      let cur = firstOff, lastSelf = 0, lastPar = 0;
      for (let i = 0; i < hunkCount; i++) {
        let t = types[i], off = cur, len = 0;
        if (t <= 3) { len = bits.read(lenBits); cur += len; bits.read(16); }
        else if (t === 4) { len = hunkBytes; cur += len; bits.read(16); }
        else if (t === 5) { lastSelf = off = bits.read(selfBits); }
        else if (t === 6) { lastPar = off = bits.read(parBits); }
        else if (t === 10 || t === 9) { if (t === 10) lastSelf++; t = 5; off = lastSelf; }
        else if (t === 11) { t = 6; lastPar = off = Math.floor(i * hunkBytes / unitBytes); }
        else if (t === 13 || t === 12) { if (t === 13) lastPar += hunkBytes / unitBytes; t = 6; off = lastPar; }
        entries.push({ t, len, off });
      }
    }
    // metadata: media type
    let media = null; const seen = new Set();
    for (let off = metaOff, n = 0; off > 0 && n < 256 && !seen.has(off); n++) {
      seen.add(off); const e = rd(off, 16); if (!e) break;
      const tag = e.toString('latin1', 0, 4);
      if (tag === 'CHGD') { media = 'gd'; break; } if (tag === 'CHT2' || tag === 'CHTR' || tag === 'CHCD') { media = 'cd'; break; } if (tag === 'DVD ') { media = 'dvd'; break; }
      off = Number(e.readBigUInt64BE(8));
    }
    const cache = new Map();
    const hunk = (i, depth = 0) => {
      if (i < 0 || i >= entries.length || depth > 8) return null;
      if (cache.has(i)) return cache.get(i);
      const e = entries[i]; let out = null;
      if (e.t === 12) out = Buffer.alloc(hunkBytes);
      else if (e.t === 4) out = rd(e.off, hunkBytes);
      else if (e.t <= 3) { const c = rd(e.off, e.len), f = CODECS[comps[e.t]]; out = c && f ? f(c, hunkBytes) : null; }
      else if (e.t === 5) out = hunk(e.off, depth + 1);
      if (cache.size > 64) cache.clear();
      cache.set(i, out); return out;
    };
    const bytesAt = (pos, n) => { // raw logical bytes
      const parts = []; let p = pos, left = n;
      while (left > 0) { const hb = hunk(Math.floor(p / hunkBytes)); if (!hb) return null; const o = p % hunkBytes, k = Math.min(left, hunkBytes - o); parts.push(hb.subarray(o, o + k)); p += k; left -= k; }
      return Buffer.concat(parts);
    };
    const info = { media, hunkBytes, unitBytes, logical, parent, comps, close() { try { fs.closeSync(fd); } catch { /* closed */ } } };
    const isCd = unitBytes === CD_FRAME || media === 'cd' || media === 'gd';
    // 2048-byte user-data reader over the first track (frame 0 = sector 0, no stored pregap)
    info.readUser = (lba) => {
      if (!isCd) return bytesAt(lba * 2048, 2048);
      const f = bytesAt(lba * CD_FRAME, CD_FRAME); if (!f) return null;
      const raw = f.subarray(0, 12).equals(SYNC);
      const off = !raw ? 0 : f[15] === 2 ? 24 : 16;
      return f.subarray(off, off + 2048);
    };
    info.readAt = (pos, n) => {
      const parts = []; let p = pos, left = n;
      while (left > 0) { const s = info.readUser(Math.floor(p / 2048)); if (!s || s.length < 2048) return null; const o = p % 2048, k = Math.min(left, 2048 - o); parts.push(s.subarray(o, o + k)); p += k; left -= k; }
      return Buffer.concat(parts);
    };
    return info;
  } catch { try { if (fd != null) fs.closeSync(fd); } catch { /* ignore */ } return null; }
}
module.exports = { open, lzmaRaw, Huff, Bits };
