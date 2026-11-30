// PS3 launch polish: first-launch sparse config seed, per-game wiki configs, ISO serial
// parsing, the preflight firmware gate, and the launch-time firmware block.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gh-ps3p-'));
process.env.GH_USERDATA = path.join(root, 'ud');
const ctx = require('../main/ctx');
const storage = require('../main/storage');
const launcher = require('../main/launcher');
const ps3cfg = require('../main/ps3-config');
const fw = require('../main/ps3-firmware');
const { preflight } = require('../main/preflight');
const { SYSTEMS } = require('../src/systems');

storage.load();
launcher.opts.minSeconds = 1; launcher.opts.nameGrace = 100;
const posix = process.platform !== 'win32';

// ---- fake RPCS3 install + a PS3 game ----
const rpcs3Dir = path.join(root, 'rpcs3'); fs.mkdirSync(rpcs3Dir, { recursive: true });
const rpcs3Exe = path.join(rpcs3Dir, 'rpcs3');
fs.writeFileSync(rpcs3Exe, '#!/bin/sh\nsleep 0.3\n', { mode: 0o755 });
// RetroArch-first: the ps3 default is the rpcs3_libretro core under RetroArch, so the
// fixture needs a fake RetroArch install with the core. Its system dir (no retroarch.cfg)
// defaults to <exe dir>/system.
const raDir = path.join(root, 'retroarch'); fs.mkdirSync(path.join(raDir, 'cores'), { recursive: true });
const raExe = path.join(raDir, 'retroarch');
fs.writeFileSync(raExe, '#!/bin/sh\nsleep 0.3\n', { mode: 0o755 });
fs.writeFileSync(path.join(raDir, 'cores', 'rpcs3_libretro.dll'), 'x');
const raSys = path.join(raDir, 'system'); fs.mkdirSync(raSys, { recursive: true });
ctx.store.settings.emulators = { rpcs3: { path: rpcs3Exe }, retroarch: { path: raExe } };
const romsDir = path.join(root, 'roms-ps3'); fs.mkdirSync(romsDir, { recursive: true });
ctx.store.settings.systems = { ps3: { romsDir } };

// ---- synthetic ISO9660 with /PS3_GAME/PARAM.SFO (TITLE_ID BLES01976) ----
function rec(lba, len, flags, name) {
  const n = Buffer.from(name, 'ascii');
  const rl = 33 + n.length + (n.length % 2 === 0 ? 1 : 0);
  const b = Buffer.alloc(rl);
  b[0] = rl; b.writeUInt32LE(lba, 2); b.writeUInt32BE(lba, 6);
  b.writeUInt32LE(len, 10); b.writeUInt32BE(len, 14); b[25] = flags;
  b.writeUInt32LE(1, 28); b.writeUInt32BE(1, 28 + 2); // volume seq both-endian (4 bytes)
  b[32] = n.length; n.copy(b, 33);
  return b;
}
function sfo(titleId) {
  const key = Buffer.from('TITLE_ID\0', 'ascii');
  const data = Buffer.from(titleId + '\0\0\0', 'ascii');
  const keyStart = 20 + 16, dataStart = keyStart + key.length;
  const b = Buffer.alloc(dataStart + data.length);
  b.writeUInt32LE(0x46534600, 0); b.writeUInt32LE(0x00000101, 4);
  b.writeUInt32LE(keyStart, 8); b.writeUInt32LE(dataStart, 12); b.writeUInt32LE(1, 16);
  b.writeUInt16LE(0, 20); b.writeUInt16LE(0x0004, 22); b.writeUInt32LE(10, 24); b.writeUInt32LE(16, 28); b.writeUInt32LE(0, 32);
  key.copy(b, keyStart); data.copy(b, dataStart);
  return b;
}
function buildIso(titleId) {
  const sfoBuf = sfo(titleId);
  const ROOT_LBA = 20, GAME_LBA = 21, SFO_LBA = 22;
  const gameDir = Buffer.concat([rec(GAME_LBA, 2048, 2, '\x00'), rec(ROOT_LBA, 2048, 2, '\x01'), rec(SFO_LBA, sfoBuf.length, 0, 'PARAM.SFO;1')]);
  const rootDir = Buffer.concat([rec(ROOT_LBA, 2048, 2, '\x00'), rec(ROOT_LBA, 2048, 2, '\x01'), rec(GAME_LBA, gameDir.length, 2, 'PS3_GAME')]);
  const iso = Buffer.alloc(23 * 2048);
  const pvd = 16 * 2048;
  iso[pvd] = 1; iso.write('CD001', pvd + 1, 'ascii'); iso[pvd + 6] = 1;
  rec(ROOT_LBA, rootDir.length, 2, '\x00').copy(iso, pvd + 156);
  rootDir.copy(iso, ROOT_LBA * 2048);
  gameDir.copy(iso, GAME_LBA * 2048);
  sfoBuf.copy(iso, SFO_LBA * 2048);
  return iso;
}
const isoPath = path.join(romsDir, 'Minecraft.iso');
fs.writeFileSync(isoPath, buildIso('BLES01976'));

test('serialFromIso reads TITLE_ID out of a PS3 ISO', () => {
  assert.strictEqual(ps3cfg.serialFromIso(isoPath), 'BLES01976');
  assert.strictEqual(ps3cfg.serialFromIso(path.join(root, 'nope.iso')), null);
  assert.strictEqual(ps3cfg.serialFromIso(path.join(romsDir, 'x.chd')), null);
  const junk = path.join(romsDir, 'junk.iso'); fs.writeFileSync(junk, Buffer.alloc(100 * 1024));
  assert.strictEqual(ps3cfg.serialFromIso(junk), null);
});

test('ensureSparseConfig seeds a first-launch config.yml with profile + tier keys, once', () => {
  fs.rmSync(path.join(rpcs3Dir, 'config.yml'), { force: true });
  const r = ps3cfg.ensureSparseConfig(rpcs3Exe, { tier: 'mid' });
  assert.strictEqual(r.ok, true); assert.strictEqual(r.seeded, true);
  const y = fs.readFileSync(path.join(rpcs3Dir, 'config.yml'), 'utf8');
  assert.match(y, /^Video:/m);
  assert.match(y, /Shader Mode: Async Recompiler \(multi-threaded\)/);
  assert.match(y, /SPU Block Size: Mega/);        // mid tier perf key
  assert.match(y, /SPU loop detection: true/);    // mid tier perf key
  assert.match(y, /Resolution Scale: 100/);       // mid tier keeps native (performance profile)
  assert.match(y, /PPU Decoder: Recompiler \(LLVM\)/);
  // never touches Audio; never overwrites an existing file
  assert.ok(!/Audio:/.test(y));
  fs.writeFileSync(path.join(rpcs3Dir, 'config.yml'), 'Video:\n  Resolution Scale: 150\n');
  const r2 = ps3cfg.ensureSparseConfig(rpcs3Exe, { tier: 'mid' });
  assert.strictEqual(r2.seeded, false);
  assert.strictEqual(fs.readFileSync(path.join(rpcs3Dir, 'config.yml'), 'utf8'), 'Video:\n  Resolution Scale: 150\n');
});

test('ensureSparseConfig high tier omits the mid/low perf keys', () => {
  const dir = path.join(root, 'rpcs3-high'); fs.mkdirSync(dir, { recursive: true });
  const exe = path.join(dir, 'rpcs3'); fs.writeFileSync(exe, 'x');
  const r = ps3cfg.ensureSparseConfig(exe, { tier: 'high' });
  assert.strictEqual(r.seeded, true);
  const y = fs.readFileSync(path.join(dir, 'config.yml'), 'utf8');
  assert.ok(!/SPU Block Size: Mega/.test(y));
  assert.match(y, /Shader Mode: Async Recompiler \(multi-threaded\)/);
  assert.match(y, /Resolution Scale: 200/); // high tier balanced 2x
});

test('per-game config: Minecraft gets Frame limit Off; user-made configs are left alone', () => {
  const file = path.join(rpcs3Dir, 'config', 'custom_configs', 'config_BLES01976.yml');
  fs.rmSync(path.join(rpcs3Dir, 'config'), { recursive: true, force: true });
  const r = ps3cfg.applyForGame(rpcs3Exe, isoPath);
  assert.strictEqual(r.ok, true); assert.strictEqual(r.changed, true); assert.strictEqual(r.serial, 'BLES01976');
  const y = fs.readFileSync(file, 'utf8');
  assert.ok(y.startsWith(ps3cfg.MARKER));
  assert.match(y, /Video:\n  Frame limit: Off/);
  // a hand-made custom config (no marker) wins over ours
  fs.writeFileSync(file, 'Video:\n  Frame limit: 60\n');
  const r2 = ps3cfg.applyForGame(rpcs3Exe, isoPath);
  assert.strictEqual(r2.changed, false); assert.strictEqual(r2.reason, 'user-config');
  assert.match(fs.readFileSync(file, 'utf8'), /Frame limit: 60/);
  // an unknown title seeds nothing
  const other = path.join(romsDir, 'Other.iso'); fs.writeFileSync(other, buildIso('BLUS30001'));
  const r3 = ps3cfg.applyForGame(rpcs3Exe, other);
  assert.strictEqual(r3.reason, 'unknown-title');
});

test('RetroArch core: sparse seed + per-game config land under system/rpcs3/config', () => {
  const cfgFile = path.join(raSys, 'rpcs3', 'config', 'config.yml');
  fs.rmSync(path.join(raSys, 'rpcs3'), { recursive: true, force: true });
  const r = ps3cfg.ensureSparseConfigForCore(raSys, { tier: 'mid' });
  assert.strictEqual(r.ok, true); assert.strictEqual(r.seeded, true);
  assert.ok(fs.existsSync(cfgFile));
  assert.match(fs.readFileSync(cfgFile, 'utf8'), /Resolution Scale: 100/); // mid tier keeps PS3 native
  assert.strictEqual(ps3cfg.ensureSparseConfigForCore(raSys, { tier: 'high' }).seeded, false); // never replaced
  // per-game custom config mirrors the standalone layout
  const r2 = ps3cfg.applyForGameCore(raSys, isoPath);
  assert.strictEqual(r2.ok, true); assert.strictEqual(r2.changed, true);
  const y = fs.readFileSync(path.join(raSys, 'rpcs3', 'config', 'custom_configs', 'config_BLES01976.yml'), 'utf8');
  assert.ok(y.startsWith(ps3cfg.MARKER));
  assert.match(y, /Frame limit: Off/);
  assert.strictEqual(ps3cfg.ensureSparseConfigForCore('', {}).ok, false);
});

test('preflight reports firmware_missing with the import fix action only when firmware is absent', () => {
  const game = { path: isoPath, title: 'Minecraft' };
  fs.rmSync(path.join(raSys, 'rpcs3'), { recursive: true, force: true });
  const missing = preflight('ps3', game, { ps3Firmware: () => ({ installed: false }) });
  const fp = missing.find(p => p.code === 'firmware_missing');
  assert.ok(fp, 'firmware problem reported');
  assert.strictEqual(fp.fixAction, 'ps3fw_import');
  assert.ok(fp.messages.ar.text.length > 5 && fp.messages.en.text.length > 5);
  const ok = preflight('ps3', game, { ps3Firmware: () => ({ installed: true, version: '4.91' }) });
  assert.ok(!ok.some(p => p.code === 'firmware_missing'));
  // a broken check never blocks a launch
  const broken = preflight('ps3', game, { ps3Firmware: () => { throw new Error('x'); } });
  assert.ok(!broken.some(p => p.code === 'firmware_missing'));
  // a staged PUP counts too: the libretro core installs it on first content load
  const pup = path.join(root, 'PS3UPDAT.PUP');
  const buf = Buffer.alloc(fw.MIN_PUP_BYTES); fw.PUP_MAGIC.copy(buf, 0); fs.writeFileSync(pup, buf);
  assert.strictEqual(fw.stageForCore(raSys, pup).ok, true);
  const staged = preflight('ps3', game, { ps3Firmware: () => ({ installed: false }) });
  assert.ok(!staged.some(p => p.code === 'firmware_missing'));
});

test('launch refuses to boot PS3 without firmware, and boots once installed', { skip: !posix }, () => {
  const { scan } = require('../main/scanner');
  const g = scan().find(x => x.title === 'Minecraft');
  assert.ok(g, 'game scanned');
  // the libretro core keeps its firmware world in <RA system>/rpcs3/
  const coreHome = path.join(raSys, 'rpcs3');
  fs.rmSync(coreHome, { recursive: true, force: true });
  const res = launcher.launch(g.id);
  assert.strictEqual(res.ok, false);
  assert.strictEqual(res.error, 'firmware_missing');
  // install "firmware" the way the core leaves it after installing the PUP
  fs.mkdirSync(path.join(coreHome, 'dev_flash', 'sys'), { recursive: true });
  fs.mkdirSync(path.join(coreHome, 'dev_flash', 'vsh', 'etc'), { recursive: true });
  fs.writeFileSync(path.join(coreHome, 'dev_flash', 'vsh', 'etc', 'version.txt'), 'release:4.91:\n');
  assert.strictEqual(fw.coreReady(raSys).ready, true);
  const res2 = launcher.launch(g.id);
  assert.strictEqual(res2.ok, true);
  // e2e: the core-path launch seeded its first-boot config inside system/rpcs3/config/
  assert.ok(fs.existsSync(path.join(coreHome, 'config', 'config.yml')), 'sparse config seeded');
  assert.ok(fs.existsSync(path.join(coreHome, 'config', 'custom_configs', 'config_BLES01976.yml')), 'Minecraft per-game config seeded');
  return launcher.stop(g.id);
});

test('ps3 launch flags the missing RPCN account file for the one-time online hint', { skip: !posix }, async () => {
  await new Promise(r => setTimeout(r, 1300)); // let the previous test's session fully settle
  const { scan } = require('../main/scanner');
  const g = scan().find(x => x.title === 'Minecraft');
  assert.ok(g, 'game scanned');
  const rpcnYml = path.join(raSys, 'rpcs3', 'config', 'rpcn.yml');
  fs.rmSync(rpcnYml, { force: true });
  const res = launcher.launch(g.id);
  assert.strictEqual(res.ok, true);
  assert.strictEqual(res.ps3OnlineHint, true); // no account file: the UI shows its one-time hint
  await launcher.stop(g.id);
  await new Promise(r => setTimeout(r, 1300)); // out of the name-grace window before relaunching
  fs.writeFileSync(rpcnYml, 'Version: 2\n');
  const res2 = launcher.launch(g.id);
  assert.strictEqual(res2.ok, true);
  assert.strictEqual(res2.ps3OnlineHint, false); // account in place: stay quiet
  return launcher.stop(g.id);
});
