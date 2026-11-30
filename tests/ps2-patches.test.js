// PS2 official widescreen patches: serial+ELF-CRC identity, archive URL shape, cache,
// placement into PCSX2's cheats_ws (never overwriting), and clean offline behavior.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { crc32, ps2ElfInfo } = require('../main/ps2-elf');
const patches = require('../main/ps2-patches');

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
const ELF_BYTES = Buffer.concat([Buffer.from('\x7fELF', 'latin1'), Buffer.alloc(4096, 7)]);
function buildPs2Iso() {
  const SECT = 2048;
  const iso = Buffer.alloc(40 * SECT);
  const pvd = 16 * SECT;
  iso[pvd] = 1; iso.write('CD001', pvd + 1, 'ascii'); iso[pvd + 6] = 1;
  dirRec(20, SECT, 2, Buffer.from([0])).copy(iso, pvd + 156);
  Buffer.concat([
    dirRec(20, SECT, 2, Buffer.from([0])), dirRec(20, SECT, 2, Buffer.from([1])),
    dirRec(21, Buffer.from('BOOT2 = cdrom0:\\SLUS_209.46;1\r\n', 'latin1').length, 0, Buffer.from('SYSTEM.CNF;1', 'ascii')),
    dirRec(22, ELF_BYTES.length, 0, Buffer.from('SLUS_209.46;1', 'ascii')),
  ]).copy(iso, 20 * SECT);
  Buffer.from('BOOT2 = cdrom0:\\SLUS_209.46;1\r\n', 'latin1').copy(iso, 21 * SECT);
  ELF_BYTES.copy(iso, 22 * SECT);
  return iso;
}
function tmpdir() { return fs.mkdtempSync(path.join(os.tmpdir(), 'zg-ps2p-')); }

const PNACH = 'gametitle=Grand Theft Auto - San Andreas [NTSC-U] [SLUS-20946]\n\n[Widescreen 16:9]\ngsaspectratio=16:9\nauthor=ElHecht\n\npatch=1,EE,0030D5C0,word,3FE38E39\n';

test('crc32 matches the IEEE known vector', () => {
  assert.strictEqual(crc32(Buffer.from('123456789', 'ascii')).toString(16).toUpperCase(), 'CBF43926');
});

test('ps2ElfInfo reads serial + ELF CRC from an ISO', () => {
  const dir = tmpdir();
  const iso = path.join(dir, 'gta.iso');
  fs.writeFileSync(iso, buildPs2Iso());
  const info = ps2ElfInfo(iso);
  assert.ok(info, 'expected identity');
  assert.strictEqual(info.serial, 'SLUS-20946');
  assert.strictEqual(info.crc, crc32(ELF_BYTES).toString(16).toUpperCase().padStart(8, '0'));
  assert.strictEqual(ps2ElfInfo(path.join(dir, 'missing.iso')), null);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('patch URL + file name follow the archive convention', () => {
  assert.strictEqual(patches.patchFileName('SLUS-20946', 'A1B2C3D4'), 'SLUS-20946_A1B2C3D4.pnach');
  assert.strictEqual(patches.patchUrl('SLUS-20946', 'A1B2C3D4'), patches.PATCH_BASE + '/SLUS-20946_A1B2C3D4.pnach');
});

test('ensurePatch fetches, validates, caches; marker suppresses repeat misses', async () => {
  const dir = tmpdir();
  const iso = path.join(dir, 'gta.iso');
  fs.writeFileSync(iso, buildPs2Iso());
  const cache = path.join(dir, 'cache');
  let calls = 0;
  const fetch = async () => { calls++; return PNACH; };
  const r1 = await patches.ensurePatch(iso, cache, { fetch });
  assert.strictEqual(r1.status, 'fetched');
  assert.ok(fs.existsSync(r1.file));
  const r2 = await patches.ensurePatch(iso, cache, { fetch });
  assert.strictEqual(r2.status, 'cached');
  assert.strictEqual(calls, 1, 'second call served from cache');
  // no patch in archive -> 'none' + marker; marker suppresses refetch
  let calls2 = 0;
  const fetch404 = async () => { calls2++; return null; };
  const r3 = await patches.ensurePatch(iso, path.join(dir, 'cache2'), { fetch: fetch404 });
  assert.strictEqual(r3.status, 'offline'); // null = network failure, not a definitive miss
  const fetchBad = async () => { calls2++; return '<html>404</html>'; };
  const r4 = await patches.ensurePatch(iso, path.join(dir, 'cache3'), { fetch: fetchBad });
  assert.strictEqual(r4.status, 'none');
  const r5 = await patches.ensurePatch(iso, path.join(dir, 'cache3'), { fetch: fetchBad });
  assert.strictEqual(r5.status, 'none');
  assert.strictEqual(calls2, 2, 'marker suppressed the second lookup');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('applyCached copies into portable cheats_ws and never overwrites', async () => {
  const dir = tmpdir();
  const iso = path.join(dir, 'gta.iso');
  fs.writeFileSync(iso, buildPs2Iso());
  const cache = path.join(dir, 'cache');
  const r = await patches.ensurePatch(iso, cache, { fetch: async () => PNACH });
  const emuDir = path.join(dir, 'pcsx2');
  fs.mkdirSync(emuDir);
  fs.writeFileSync(path.join(emuDir, 'portable.ini'), '');
  const a1 = patches.applyCached(path.join(emuDir, 'pcsx2.exe'), r, cache, null);
  assert.ok(a1.ok && a1.placed);
  assert.ok(fs.existsSync(a1.file));
  // user's existing file wins
  fs.writeFileSync(a1.file, 'gametitle=User edit\n');
  const a2 = patches.applyCached(path.join(emuDir, 'pcsx2.exe'), r, cache, null);
  assert.ok(a2.ok && !a2.placed && a2.reason === 'exists');
  assert.strictEqual(fs.readFileSync(a2.file, 'utf8'), 'gametitle=User edit\n');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('offline launch path: no patch, no throw, nothing placed', async () => {
  const dir = tmpdir();
  const iso = path.join(dir, 'gta.iso');
  fs.writeFileSync(iso, buildPs2Iso());
  const emuDir = path.join(dir, 'pcsx2');
  fs.mkdirSync(emuDir);
  fs.writeFileSync(path.join(emuDir, 'portable.ini'), '');
  const r = await patches.applyForGame(path.join(emuDir, 'pcsx2.exe'), iso, {
    cacheDir: path.join(dir, 'cache'), timeoutMs: 500,
    fetch: async () => null, // network down
  });
  assert.deepStrictEqual(r, { ok: false, reason: 'offline' });
  assert.ok(!fs.existsSync(path.join(emuDir, 'cheats_ws')));
  fs.rmSync(dir, { recursive: true, force: true });
});
