// CUE/BIN content evidence: the .cue names the BINARY track, and cueEvidence maps each
// 2048-byte logical sector through the track's layout before reusing contentEvidence.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { cueEvidence, isoEvidence } = require('../main/disc-class');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gh-cue-evidence-'));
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

// One write per file, at an explicit position.
function writeFile(file, buf) {
  const fd = fs.openSync(file, 'w');
  try { fs.writeSync(fd, buf, 0, buf.length, 0); } finally { fs.closeSync(fd); }
}
function writeIso(file, sectors) { writeFile(file, Buffer.concat(sectors)); }
// MODE2/2352: 24 header bytes, then the 2048 user bytes, then 280 spare bytes.
function writeBin(file, sectors) {
  const bin = Buffer.alloc(sectors.length * 2352);
  sectors.forEach((sector, i) => {
    const at = i * 2352;
    bin.fill(0xAA, at, at + 24);
    sector.copy(bin, at + 24);
  });
  writeFile(file, bin);
}
function writeCue(file, binName, mode = 'MODE2/2352') {
  writeFile(file, Buffer.from(`FILE "${binName}" BINARY\n  TRACK 01 ${mode}\n`));
}

const BOOT2 = 'BOOT2 = cdrom0:\\SLUS_200.62;1\n';
const BOOT1 = 'BOOT = cdrom:\\SLUS_007.07;1\n';

test('cueEvidence reads a MODE2/2352 BIN through its 24-byte header and finds PS2', () => {
  const dir = path.join(root, 'ps2');
  fs.mkdirSync(dir);
  writeBin(path.join(dir, 'game.bin'), buildSectors(BOOT2));
  writeCue(path.join(dir, 'game.cue'), 'game.bin');
  assert.strictEqual(cueEvidence(path.join(dir, 'game.cue')), 'ps2');
});

test('the same logical image as a plain ISO also gives PS2', () => {
  const dir = path.join(root, 'plain');
  fs.mkdirSync(dir);
  writeIso(path.join(dir, 'game.iso'), buildSectors(BOOT2));
  assert.strictEqual(isoEvidence(path.join(dir, 'game.iso')), 'ps2');
});

test('cueEvidence recognises a PS1 BOOT marker', () => {
  const dir = path.join(root, 'ps1');
  fs.mkdirSync(dir);
  writeBin(path.join(dir, 'game.bin'), buildSectors(BOOT1));
  writeCue(path.join(dir, 'game.cue'), 'game.bin');
  assert.strictEqual(cueEvidence(path.join(dir, 'game.cue')), 'ps1');
});

test('cueEvidence returns null for a missing BIN and for a cue with no FILE line', () => {
  const missing = path.join(root, 'missing');
  fs.mkdirSync(missing);
  writeCue(path.join(missing, 'game.cue'), 'absent.bin');
  assert.strictEqual(cueEvidence(path.join(missing, 'game.cue')), null);

  const noFile = path.join(root, 'nofile');
  fs.mkdirSync(noFile);
  writeFile(path.join(noFile, 'game.cue'), Buffer.from('TRACK 01 MODE2/2352\n'));
  assert.strictEqual(cueEvidence(path.join(noFile, 'game.cue')), null);
});
