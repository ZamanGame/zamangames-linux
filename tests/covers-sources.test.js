// Covers by code/name beyond libretro: ROM identity readers (PS2/PS1 serial, PSP SFO,
// DS/3DS game code), the PCSX2 GameIndex serial->title parse, GameTDB/archive.org
// source helpers, and the extra-source fallback inside the covers job.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const covers = require('../main/covers');
const romId = require('../main/rom-id');
const ps3sfo = require('../main/ps3-sfo');

// ---- synthetic ISO9660 (same layout as tests/ps3-sfo.test.js) ----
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
// rootEntries: [{name, dir: bool, lba, data?}] -> iso buffer; dir entries point at a
// sector laid out from `dirData` ({lba: Buffer}).
function buildIso(rootEntries, dirData = {}) {
  const SECT = 2048;
  const iso = Buffer.alloc(40 * SECT);
  const pvd = 16 * SECT;
  iso[pvd] = 1; iso.write('CD001', pvd + 1, 'ascii'); iso[pvd + 6] = 1;
  const rootRecs = [dirRec(20, SECT, 2, Buffer.from([0])), dirRec(20, SECT, 2, Buffer.from([1]))];
  for (const e of rootEntries) rootRecs.push(dirRec(e.lba, e.dir ? SECT : (e.data ? e.data.length : 1), e.dir ? 2 : 0, Buffer.from(e.name, 'ascii')));
  dirRec(20, SECT, 2, Buffer.from([0])).copy(iso, pvd + 156);
  Buffer.concat(rootRecs).copy(iso, 20 * SECT);
  for (const [lba, buf] of Object.entries(dirData)) buf.copy(iso, Number(lba) * SECT);
  for (const e of rootEntries) if (!e.dir && e.data) e.data.copy(iso, e.lba * SECT);
  return iso;
}
function buildSfo(entries) {
  const count = entries.length;
  const header = Buffer.alloc(20);
  header.writeUInt32LE(0x46534600, 0);
  header.writeUInt32LE(0x00000101, 4);
  const idx = Buffer.alloc(count * 16);
  let keyOff = 0, dataOff = 0;
  const keyBlobs = [], dataBlobs = [];
  entries.forEach(([k, v], i) => {
    const kb = Buffer.from(k + '\0', 'ascii');
    const vb = Buffer.from(v + '\0', 'utf8');
    const e = i * 16;
    idx.writeUInt16LE(keyOff, e); idx.writeUInt16LE(0x0204, e + 2);
    idx.writeUInt32LE(vb.length, e + 4); idx.writeUInt32LE(vb.length, e + 8); idx.writeUInt32LE(dataOff, e + 12);
    keyBlobs.push(kb); keyOff += kb.length;
    dataBlobs.push(vb); dataOff += vb.length;
  });
  const keyStart = 20 + count * 16;
  header.writeUInt32LE(keyStart, 8); header.writeUInt32LE(keyStart + keyOff, 12); header.writeUInt32LE(count, 16);
  return Buffer.concat([header, idx, ...keyBlobs, ...dataBlobs]);
}
function tmpfile(name, data) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zg-rid-'));
  const p = path.join(dir, name);
  fs.writeFileSync(p, data);
  return { dir, p };
}

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46]);

test('ps2 serial from SYSTEM.CNF boot line', () => {
  const iso = buildIso([{ name: 'SYSTEM.CNF;1', lba: 21, data: Buffer.from('BOOT2 = cdrom0:\\SLUS_209.46;1\r\n', 'latin1') }]);
  const { dir, p } = tmpfile('game.iso', iso);
  assert.strictEqual(romId.psxSerial(p), 'SLUS-20946');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('ps2 serial falls back to a serial-named executable in the root', () => {
  const iso = buildIso([{ name: 'SCES_500.00;1', lba: 21, data: Buffer.from('ELF') }]);
  const { dir, p } = tmpfile('game.iso', iso);
  assert.strictEqual(romId.psxSerial(p), 'SCES-50000');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('psp identity from /PSP_GAME/PARAM.SFO (DISC_ID + TITLE)', () => {
  const sfo = buildSfo([['DISC_ID', 'ULUS10460'], ['TITLE', 'God of War: Chains of Olympus']]);
  const iso = buildIso(
    [{ name: 'PSP_GAME', dir: true, lba: 21 }],
    { 21: Buffer.concat([dirRec(21, 2048, 2, Buffer.from([0])), dirRec(21, 2048, 2, Buffer.from([1])), dirRec(22, sfo.length, 0, Buffer.from('PARAM.SFO;1', 'ascii'))]) , 22: sfo },
  );
  const { dir, p } = tmpfile('gow.iso', iso);
  assert.deepStrictEqual(romId.pspIdentity(p), { serial: 'ULUS10460', title: 'God of War: Chains of Olympus' });
  fs.rmSync(dir, { recursive: true, force: true });
});

test('ds + 3ds game codes from their headers', () => {
  const nds = Buffer.alloc(0x200);
  nds.write('A2DE', 0x0c, 'ascii');
  const a = tmpfile('nsmb.nds', nds);
  assert.strictEqual(romId.cartCode(a.p), 'A2DE');
  const cia = Buffer.alloc(0x200);
  cia.write('NCSD', 0x100, 'ascii');
  cia.write('CTR-P-BPPE\0\0\0\0\0\0', 0x150, 'latin1');
  const b = tmpfile('game.3ds', cia);
  assert.strictEqual(romId.cartCode(b.p), 'BPPE');
  assert.deepStrictEqual(romId.tdbRegions('BPPE'), ['US', 'EU', 'JA']);
  assert.deepStrictEqual(romId.tdbRegions('ABXP'), ['EU', 'US', 'JA']);
  fs.rmSync(a.dir, { recursive: true, force: true });
  fs.rmSync(b.dir, { recursive: true, force: true });
});

test('parseGameIndex reads serial -> name/region blocks', () => {
  const text = '# comment\nSLUS-20946:\n  name: "Grand Theft Auto - San Andreas"\n  region: "NTSC-U"\n  compat: 5\nSCES-50000:\n  name: "A Game"\n  region: "PAL"\n';
  const map = covers.parseGameIndex(text);
  assert.deepStrictEqual(map.get('SLUS-20946'), { name: 'Grand Theft Auto - San Andreas', region: 'NTSC-U' });
  assert.deepStrictEqual(map.get('SCES-50000'), { name: 'A Game', region: 'PAL' });
  assert.strictEqual(covers.parseGameIndex('garbage').size, 0);
});

test('gametdbUrls: mapped region first, three quality tiers, ds/3ds only', () => {
  const u = covers.gametdbUrls('ds', 'A2DE', romId.tdbRegions);
  assert.strictEqual(u[0], 'https://art.gametdb.com/ds/coverfullHQ/US/A2DE.png');
  assert.ok(u.includes('https://art.gametdb.com/ds/cover/EU/A2DE.png'));
  assert.strictEqual(u.length, 9);
  assert.deepStrictEqual(covers.gametdbUrls('ps3', 'A2DE', romId.tdbRegions), []);
});

test('archive.org item pick: serial hit wins, vague name hits rejected', () => {
  const g = { system: 'ps3', title: 'Minecraft', serial: 'BLES01976', extraTitles: ['Minecraft PlayStation 3 Edition'] };
  const docs = [
    { identifier: 'random-video', title: 'Minecraft gameplay video' },
    { identifier: 'mc-box', title: 'Minecraft PlayStation 3 Edition [BLES01976] - Cover, Media Scans' },
  ];
  assert.strictEqual(covers.aoPickItem(docs, g).id, 'mc-box');
  // No serial: a title+system+cover match is required.
  const g2 = { system: 'ps3', title: 'Catherine' };
  assert.strictEqual(covers.aoPickItem([{ identifier: 'x', title: 'Catherine (Playstation 3) - Cover Scans' }], g2).id, 'x');
  assert.strictEqual(covers.aoPickItem([{ identifier: 'y', title: 'Catherine review scans' }], g2), null);
});

test('archive.org file pick: skips item thumbs, prefers named front, caps size', () => {
  const files = [
    { name: '__ia_thumb.jpg', size: 9000 },
    { name: 'scans_archive.torrent', size: 1000 },
    { name: '0301_thumbnail.jpg', size: 1500000 },
    { name: '0000_thumbnail.jpg', size: 1300000 },
    { name: 'huge.png', size: 40 * 1024 * 1024 },
  ];
  assert.strictEqual(covers.aoPickFile(files), '0000_thumbnail.jpg');
  assert.strictEqual(covers.aoPickFile([{ name: 'only_tiny.jpg', size: 100 }]), null);
});

test('sniffExt detects png/jpg and rejects other bytes', () => {
  assert.strictEqual(covers.sniffExt(PNG), '.png');
  assert.strictEqual(covers.sniffExt(JPG), '.jpg');
  assert.strictEqual(covers.sniffExt(Buffer.from('not image')), null);
});

test('job falls back to an extra source after every name guess 404s (jpg saved as .jpg)', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zg-cov-'));
  const server = http.createServer((req, res) => { res.statusCode = 404; res.end(); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = 'http://127.0.0.1:' + server.address().port;
  try {
    const res = await covers.createJob([{ id: 'g1', system: 'ps3', path: '/roms/ps3/BCES01145.iso', title: 'BCES01145' }], {
      baseUrl: url, destDir: root, retries: 0, backoffMs: 1,
      extraSources: [async () => ({ body: JPG, name: 'stub source', source: 'stub' })],
    }).promise;
    assert.strictEqual(res[0].status, 'found');
    assert.strictEqual(res[0].source, 'stub');
    assert.ok(res[0].file.endsWith('g1.jpg'), 'jpg kept as jpg: ' + res[0].file);
  } finally {
    server.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('job with no extra sources still reports notfound cleanly', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zg-cov-'));
  const server = http.createServer((req, res) => { res.statusCode = 404; res.end(); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = 'http://127.0.0.1:' + server.address().port;
  try {
    const res = await covers.createJob([{ id: 'g2', system: 'ps1', path: '/roms/ps1/Crash.cue', title: 'Crash' }], {
      baseUrl: url, destDir: root, retries: 0, backoffMs: 1,
    }).promise;
    assert.strictEqual(res[0].status, 'notfound');
  } finally {
    server.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('isoRead/isoRootNames stay exported for the identity readers', () => {
  assert.strictEqual(typeof ps3sfo.isoRead, 'function');
  assert.strictEqual(typeof ps3sfo.isoRootNames, 'function');
});

test('archive.org pick: a scan that only mentions the title in a longer name is rejected', () => {
  const g = { system: 'ps1', title: 'Crash' };
  const wrong = [{ identifier: 'spyro', title: 'Spyro Year of the Dragon with Crash Team Racing demo (Playstation) - Cover Scans' }];
  assert.strictEqual(covers.aoPickItem(wrong, g), null);
  const right = [{ identifier: 'crash', title: 'Crash (Playstation) - Cover Scans' }];
  assert.strictEqual(covers.aoPickItem(right, g).id, 'crash');
  assert.strictEqual(covers.aoTitleIsAbout('Crashing Down (Playstation) cover', g), false);
});
