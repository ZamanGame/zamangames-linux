// PS3 game identity from PARAM.SFO (main/ps3-sfo.js): the TITLE the console itself shows
// is the cleanest input for cover matching. Reads both dump layouts (JB folder, ISO9660
// image) and refuses anything malformed.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const sfo = require('../main/ps3-sfo');

// ---- synthetic PARAM.SFO (header + index + key table + data table) ----
function buildSfo(entries) {
  const count = entries.length;
  const header = Buffer.alloc(20);
  header.writeUInt32LE(0x46534600, 0); // "\0FSF"
  header.writeUInt32LE(0x00000101, 4);
  const idx = Buffer.alloc(count * 16);
  let keyOff = 0, dataOff = 0;
  const keyBlobs = [], dataBlobs = [];
  entries.forEach(([k, v], i) => {
    const kb = Buffer.from(k + '\0', 'ascii');
    const vb = Buffer.from(v + '\0', 'utf8');
    const e = i * 16;
    idx.writeUInt16LE(keyOff, e);
    idx.writeUInt16LE(0x0204, e + 2);
    idx.writeUInt32LE(vb.length, e + 4);
    idx.writeUInt32LE(vb.length, e + 8);
    idx.writeUInt32LE(dataOff, e + 12);
    keyBlobs.push(kb); keyOff += kb.length;
    dataBlobs.push(vb); dataOff += vb.length;
  });
  const keyStart = 20 + count * 16;
  header.writeUInt32LE(keyStart, 8);
  header.writeUInt32LE(keyStart + keyOff, 12);
  header.writeUInt32LE(count, 16);
  return Buffer.concat([header, idx, ...keyBlobs, ...dataBlobs]);
}

// ---- synthetic ISO9660: PVD at sector 16, root dir at 20, PS3_GAME at 21, SFO data at 22 ----
function dirRec(extentLba, dataLen, flags, nameBytes) {
  const nl = nameBytes.length;
  const rl = 33 + nl + (nl % 2 === 0 ? 1 : 0);
  const b = Buffer.alloc(rl);
  b[0] = rl;
  b.writeUInt32LE(extentLba, 2); b.writeUInt32BE(extentLba, 6);
  b.writeUInt32LE(dataLen, 10); b.writeUInt32BE(dataLen, 14);
  b[25] = flags;
  b.writeUInt16LE(1, 28); b.writeUInt16BE(1, 30);
  b[32] = nl;
  nameBytes.copy(b, 33);
  return b;
}
function buildIso(sfoBuf) {
  const SECT = 2048;
  const iso = Buffer.alloc(24 * SECT);
  const pvd = 16 * SECT;
  iso[pvd] = 1; iso.write('CD001', pvd + 1, 'ascii'); iso[pvd + 6] = 1;
  dirRec(20, SECT, 2, Buffer.from([0])).copy(iso, pvd + 156); // root directory record
  Buffer.concat([
    dirRec(20, SECT, 2, Buffer.from([0])), dirRec(20, SECT, 2, Buffer.from([1])),
    dirRec(21, SECT, 2, Buffer.from('PS3_GAME', 'ascii')),
  ]).copy(iso, 20 * SECT);
  Buffer.concat([
    dirRec(21, SECT, 2, Buffer.from([0])), dirRec(21, SECT, 2, Buffer.from([1])),
    dirRec(22, sfoBuf.length, 0, Buffer.from('PARAM.SFO;1', 'ascii')),
  ]).copy(iso, 21 * SECT);
  sfoBuf.copy(iso, 22 * SECT);
  return iso;
}

const SFO = buildSfo([['TITLE_ID', 'BLES01976'], ['TITLE', 'Minecraft: PlayStation®3 Edition']]);

test('parseSfo reads TITLE_ID and TITLE', () => {
  const r = sfo.parseSfo(SFO);
  assert.deepStrictEqual(r, { titleId: 'BLES01976', title: 'Minecraft: PlayStation®3 Edition' });
});

test('parseSfo rejects bad magic and garbage', () => {
  assert.strictEqual(sfo.parseSfo(Buffer.from('not an sfo at all............')), null);
  assert.strictEqual(sfo.parseSfo(Buffer.alloc(0)), null);
  const badCount = Buffer.from(SFO); badCount.writeUInt32LE(99999, 16);
  assert.strictEqual(sfo.parseSfo(badCount), null);
});

test('sfoFromIso walks /PS3_GAME/PARAM.SFO inside an ISO9660 image', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zg-sfo-'));
  const iso = path.join(dir, 'BCES01145-dump.iso'); // file name tells nothing about the game
  fs.writeFileSync(iso, buildIso(SFO));
  const r = sfo.sfoForGamePath(iso);
  assert.ok(r, 'expected identity from the ISO');
  assert.strictEqual(r.titleId, 'BLES01976');
  assert.strictEqual(r.title, 'Minecraft: PlayStation®3 Edition');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('sfoFromDir reads a JB folder dump (case-insensitive)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zg-sfo-'));
  const g = path.join(dir, 'ps3_game'); // lowercase on purpose
  fs.mkdirSync(g, { recursive: true });
  fs.writeFileSync(path.join(g, 'param.sfo'), SFO);
  const r = sfo.sfoForGamePath(dir);
  assert.deepStrictEqual(r, { titleId: 'BLES01976', title: 'Minecraft: PlayStation®3 Edition' });
  fs.rmSync(dir, { recursive: true, force: true });
});

test('non-PS3 paths and missing files return null', () => {
  assert.strictEqual(sfo.sfoForGamePath('/definitely/not/here.iso'), null);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zg-sfo-'));
  const cue = path.join(dir, 'Crash Bandicoot.cue');
  fs.writeFileSync(cue, 'FILE "x.bin" BINARY\n');
  assert.strictEqual(sfo.sfoForGamePath(cue), null);
  const notPs3Iso = path.join(dir, 'plain.iso');
  fs.writeFileSync(notPs3Iso, Buffer.alloc(24 * 2048)); // zeros: no CD001, no PS3_GAME
  assert.strictEqual(sfo.sfoForGamePath(notPs3Iso), null);
  fs.rmSync(dir, { recursive: true, force: true });
});
