// Lone .bin content evidence and shared-folder resolution: binEvidence probes the common
// sector layouts, then resolveShared hands a contested file to the console named by content.
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs'), os = require('os'), path = require('path');
const { binEvidence, resolveShared } = require('../main/disc-class');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gh-disc-class-shared-'));
test.after(() => fs.rmSync(root, { recursive: true, force: true }));

// One ISO9660 directory record: extent LBA + length, flags, name.
function dirRecord(name, lba, len, isDir) {
  const nb = Buffer.isBuffer(name) ? name : Buffer.from(name, 'ascii');
  let rl = 33 + nb.length;
  if (rl % 2) rl++;
  const b = Buffer.alloc(rl);
  b[0] = rl;
  b.writeUInt32LE(lba, 2);
  b.writeUInt32BE(lba, 6);
  b.writeUInt32LE(len, 10);
  b.writeUInt32BE(len, 14);
  b[25] = isDir ? 2 : 0;
  b[32] = nb.length;
  nb.copy(b, 33);
  return b;
}

// A 22-sector logical image (2048 bytes/sector): PVD at 16, root at 20, SYSTEM.CNF at 21.
function buildSectors(systemCnf) {
  const sectors = Array.from({ length: 22 }, () => Buffer.alloc(2048));
  const pvd = sectors[16];
  pvd[0] = 1;
  pvd.write('CD001', 1, 'ascii');
  pvd[6] = 1;
  dirRecord(Buffer.from([0]), 20, 2048, true).copy(pvd, 156);
  const root = sectors[20];
  let off = 0;
  const records = [
    dirRecord(Buffer.from([0]), 20, 2048, true),
    dirRecord(Buffer.from([1]), 20, 2048, true),
    dirRecord('SYSTEM.CNF;1', 21, Buffer.byteLength(systemCnf), false),
  ];
  for (const r of records) { r.copy(root, off); off += r.length; }
  Buffer.from(systemCnf, 'latin1').copy(sectors[21]);
  return sectors;
}

function writeFile(file, buf) {
  const fd = fs.openSync(file, 'w');
  try { fs.writeSync(fd, buf, 0, buf.length, 0); } finally { fs.closeSync(fd); }
}

// Lay the logical sectors onto a raw image: `offset` junk bytes, then the 2048 user bytes.
// offset 0 + size 2048 is a plain ISO-style .bin; 24 is MODE2/2352; 16 is MODE1/2352.
function writeImage(file, sectors, size, offset) {
  const buf = Buffer.alloc(sectors.length * size);
  sectors.forEach((sector, i) => {
    const at = i * size;
    if (offset) buf.fill(0xAA, at, at + offset);
    sector.copy(buf, at + offset);
  });
  writeFile(file, buf);
}

const BOOT2 = 'BOOT2 = cdrom0:\\SLUS_200.62;1\n';
const BOOT1 = 'BOOT = cdrom:\\SLUS_007.07;1\n';

test('binEvidence finds PS2 in a raw MODE2/2352 image (user data at offset 24)', () => {
  const file = path.join(root, 'mode2.bin');
  writeImage(file, buildSectors(BOOT2), 2352, 24);
  assert.strictEqual(binEvidence(file), 'ps2');
});

test('binEvidence finds PS1 in a raw MODE1/2352 image (user data at offset 16)', () => {
  const file = path.join(root, 'mode1.bin');
  writeImage(file, buildSectors(BOOT1), 2352, 16);
  assert.strictEqual(binEvidence(file), 'ps1');
});

test('binEvidence finds PS2 in a plain 2048-byte-per-sector image', () => {
  const file = path.join(root, 'plain.bin');
  writeImage(file, buildSectors(BOOT2), 2048, 0);
  assert.strictEqual(binEvidence(file), 'ps2');
});

test('binEvidence returns null for random bytes with no ISO9660 signature', () => {
  const file = path.join(root, 'random.bin');
  writeFile(file, crypto.randomBytes(40 * 2352));
  assert.strictEqual(binEvidence(file), null);
});

test('resolveShared moves a contested .bin to the console named by its content', () => {
  const file = path.join(root, 'contested.bin');
  writeImage(file, buildSectors(BOOT2), 2352, 24);
  const perSystem = [
    { sys: { id: 'ps1' }, files: [{ path: file }] },
    { sys: { id: 'ps2' }, files: [{ path: file }] },
  ];
  const target = (id) => (id === 'ps2' ? { sys: { id: 'ps2' } } : null);
  resolveShared(perSystem, { target });
  const ps1 = perSystem.find((x) => x.sys.id === 'ps1');
  const ps2 = perSystem.find((x) => x.sys.id === 'ps2');
  assert.strictEqual(ps1.files.some((f) => f.path === file), false);
  assert.strictEqual(ps2.files.filter((f) => f.path === file).length, 1);
});
