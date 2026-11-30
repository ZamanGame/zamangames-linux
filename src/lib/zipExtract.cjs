// Dependency-free zip extractor (stored + deflate). Rejects paths that escape the destination.
const fs = require('fs');
const path = require('path');
const { inflateRawSync } = require('zlib');
// Safety limits: a zip bomb or a damaged archive fails loudly instead of filling the disk.
const MAX_ENTRY = 2 * 1024 ** 3, MAX_TOTAL = 6 * 1024 ** 3;
const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC_T[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
// Reads the central-directory sizes and checks them; returns { size, crc } the extracted bytes must match.
function entryLimits(buf, offset, total) {
  const crc = buf.readUInt32LE(offset + 16), compSize = buf.readUInt32LE(offset + 20), size = buf.readUInt32LE(offset + 24);
  if (compSize === 0xffffffff || size === 0xffffffff) throw new Error('zip64 archives are not supported');
  if (size > MAX_ENTRY || total + size > MAX_TOTAL) throw new Error('zip entry too large');
  return { size, crc };
}
function verifyContent(content, lim, name) {
  if (content.length !== lim.size) throw new Error('zip size mismatch: ' + name);
  if (crc32(content) !== lim.crc) throw new Error('zip checksum mismatch: ' + name);
}
function extractZip(zipPath, destDir) {
  const buf = fs.readFileSync(zipPath);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65558); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('not a zip file');
  const count = buf.readUInt16LE(eocd + 10); let offset = buf.readUInt32LE(eocd + 16);
  const root = path.resolve(destDir); const out = []; let totalOut = 0;
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(offset) !== 0x02014b50) throw new Error('bad central directory');
    const method = buf.readUInt16LE(offset + 10), compSize = buf.readUInt32LE(offset + 20);
    const nameLen = buf.readUInt16LE(offset + 28), extraLen = buf.readUInt16LE(offset + 30), commentLen = buf.readUInt16LE(offset + 32);
    const localOffset = buf.readUInt32LE(offset + 42);
    const name = buf.toString('utf8', offset + 46, offset + 46 + nameLen).replace(/\\/g, '/');
    const cdOff = offset;
    offset += 46 + nameLen + extraLen + commentLen;
    if (name.endsWith('/')) continue;
    const lim = entryLimits(buf, cdOff, totalOut);
    const target = path.resolve(root, name);
    if (!target.startsWith(root + path.sep)) throw new Error('unsafe path in zip: ' + name);
    const dataStart = localOffset + 30 + buf.readUInt16LE(localOffset + 26) + buf.readUInt16LE(localOffset + 28);
    const data = buf.subarray(dataStart, dataStart + compSize);
    const content = method === 0 ? data : method === 8 ? inflateRawSync(data, { maxOutputLength: lim.size + 1 }) : null;
    if (content === null) throw new Error('unsupported zip method ' + method);
    verifyContent(content, lim, name); totalOut += content.length;
    fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, content); out.push(target);
  }
  return out;
}
// Async twin: same format checks and path safety, but decompression runs off the event
// loop (zlib async) with a yield between entries, so unpacking a big archive never
// freezes the window (the v1.0.2 freeze report).
async function extractZipAsync(zipPath, destDir, opts = {}) {
  const { inflateRaw } = require('zlib');
  const { promisify } = require('util');
  const inflate = promisify(inflateRaw);
  const yieldEvery = opts.yieldEvery || 4;
  const buf = await fs.promises.readFile(zipPath);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65558); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('not a zip file');
  const count = buf.readUInt16LE(eocd + 10); let offset = buf.readUInt32LE(eocd + 16);
  const root = path.resolve(destDir); const out = []; let totalOut = 0;
  let n2 = 0;
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(offset) !== 0x02014b50) throw new Error('bad central directory');
    const method = buf.readUInt16LE(offset + 10), compSize = buf.readUInt32LE(offset + 20);
    const nameLen = buf.readUInt16LE(offset + 28), extraLen = buf.readUInt16LE(offset + 30), commentLen = buf.readUInt16LE(offset + 32);
    const localOffset = buf.readUInt32LE(offset + 42);
    const name = buf.toString('utf8', offset + 46, offset + 46 + nameLen).replace(/\\/g, '/');
    const cdOff = offset;
    offset += 46 + nameLen + extraLen + commentLen;
    if (name.endsWith('/')) continue;
    const lim = entryLimits(buf, cdOff, totalOut);
    const target = path.resolve(root, name);
    if (!target.startsWith(root + path.sep)) throw new Error('unsafe path in zip: ' + name);
    const dataStart = localOffset + 30 + buf.readUInt16LE(localOffset + 26) + buf.readUInt16LE(localOffset + 28);
    const data = buf.subarray(dataStart, dataStart + compSize);
    const content = method === 0 ? data : method === 8 ? await inflate(data, { maxOutputLength: lim.size + 1 }) : null;
    if (content === null) throw new Error('unsupported zip method ' + method);
    verifyContent(content, lim, name); totalOut += content.length;
    await fs.promises.mkdir(path.dirname(target), { recursive: true });
    await fs.promises.writeFile(target, content);
    out.push(target);
    if (++n2 % yieldEvery === 0) await new Promise((r) => setImmediate(r));
  }
  return out;
}
module.exports = { extractZip, extractZipAsync, crc32 };
