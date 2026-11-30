// Drop-in BIOS folder: auto-detect + install of the user's own dumps, and emulator wiring.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const dropin = require('../main/lib/bios-dropin');
const wire = require('../main/lib/emu-bios-wire');

const mk = (dir, name, size) => { fs.mkdirSync(dir, { recursive: true }); const f = path.join(dir, name); fs.writeFileSync(f, Buffer.alloc(size, 7)); return f; };

test('dropin: folder resolves next to a writable packaged app, else to a userData inbox', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'dri-'));
  const exeDir = path.join(d, 'app'); const ud = path.join(d, 'ud');
  fs.mkdirSync(exeDir); fs.mkdirSync(ud);
  assert.deepEqual(dropin.dropDir({ packaged: true, exeDir, userData: ud }), { dir: path.join(exeDir, 'BIOS'), portable: true });
  assert.deepEqual(dropin.dropDir({ packaged: false, exeDir: null, userData: ud }), { dir: path.join(ud, 'BIOS-Inbox'), portable: false });
});

test('dropin: autoImport recognizes files in any layout, installs them, and patches settings', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'dra-'));
  const drop = path.join(d, 'BIOS');
  // PS1 name with no published hash, PS2 name (SCPH-39001), switch keys, a wrong-content known file, and junk.
  mk(drop, 'scph7001.bin', 512 * 1024);
  mk(drop, 'scph39001.bin', 4 * 1024 * 1024);
  mk(drop, 'prod.keys', 123);
  mk(drop, 'notes.txt', 12);
  const patches = [];
  const dirFor = (sys) => path.join(d, 'target', sys);
  const r = dropin.autoImport(drop, dirFor, { patchSettings: (p) => patches.push(p) });
  assert.equal(r.ok, true);
  assert.equal(r.scanned, 4);
  assert.deepEqual(r.imported.sort(), ['prod.keys', 'scph39001.bin', 'scph7001.bin'].sort());
  assert.equal(r.unmatched, 1);
  assert.ok(fs.existsSync(path.join(d, 'target', 'ps1', 'scph7001.bin')));
  assert.ok(fs.existsSync(path.join(d, 'target', 'ps2', 'scph39001.bin')));
  assert.ok(fs.existsSync(path.join(d, 'target', 'switch', 'prod.keys')));
  const patched = patches.map((p) => Object.keys(p.systems)[0]).sort();
  assert.deepEqual(patched, ['ps1', 'ps2', 'switch']);
  // second run: nothing new, never overwrites
  const r2 = dropin.autoImport(drop, dirFor, {});
  assert.deepEqual(r2.imported, []);
  // empty folder is a clean no-op
  assert.deepEqual(dropin.autoImport(path.join(d, 'nope'), dirFor, {}), { ok: true, scanned: 0, imported: [], ambiguous: 0, unmatched: 0 });
});

test('wire: DuckStation/PCSX2 ini keys set without touching other content; eden keys copied once', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'wr-'));
  const exeDir = path.join(d, 'emu'); fs.mkdirSync(exeDir);
  const bios = path.join(d, 'bios'); fs.mkdirSync(bios);
  fs.writeFileSync(path.join(exeDir, 'portable.txt'), '');
  const ds = path.join(exeDir, 'duckstation.exe'); fs.writeFileSync(ds, 'x');
  fs.writeFileSync(path.join(exeDir, 'settings.ini'), '[Main]\nLanguage = en\n');
  assert.equal(wire.wire('ps1', ds, bios), true);
  const ini = fs.readFileSync(path.join(exeDir, 'settings.ini'), 'utf8');
  assert.match(ini, /\[BIOS\]\r?\nSearchDirectory = /);
  assert.match(ini, /Language = en/); // untouched
  fs.mkdirSync(path.join(d, 'bios2'));
  wire.wire('ps1', ds, path.join(d, 'bios2')); // update path in place
  assert.match(fs.readFileSync(path.join(exeDir, 'settings.ini'), 'utf8'), new RegExp('SearchDirectory = ' + path.join(d, 'bios2').replace(/[\\\/]/g, '[\\\\/]')));
  const pc = path.join(exeDir, 'pcsx2.exe'); fs.writeFileSync(pc, 'x');
  assert.equal(wire.wire('ps2', pc, bios), true);
  assert.match(fs.readFileSync(path.join(exeDir, 'inis', 'PCSX2.ini'), 'utf8'), /\[Folders\]\r?\nBios = /);
  const ed = path.join(exeDir, 'eden.exe'); fs.writeFileSync(ed, 'x');
  fs.writeFileSync(path.join(bios, 'prod.keys'), 'k');
  assert.equal(wire.wire('switch', ed, bios), true);
  assert.ok(fs.existsSync(path.join(exeDir, 'user', 'keys', 'prod.keys')));
  assert.equal(wire.wire('switch', ed, bios), false); // already there: never re-copied
  assert.equal(wire.wire('ps3', pc, bios), false); // unsupported systems untouched
});

test('wire: RetroArch ps1 copies scph*.bin into the frontend system dir, never overwrites', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'wra-'));
  const raDir = path.join(d, 'RetroArch'); fs.mkdirSync(raDir);
  const exe = path.join(raDir, 'retroarch.exe'); fs.writeFileSync(exe, 'x');
  const bios = path.join(d, 'bios'); mk(bios, 'scph5501.bin', 100); mk(bios, 'scph5500.bin', 100); mk(bios, 'notes.txt', 10);
  assert.equal(wire.wire('ps1', exe, bios), true);
  const sysDir = path.join(raDir, 'system');
  assert.ok(fs.existsSync(path.join(sysDir, 'scph5501.bin')));
  assert.ok(fs.existsSync(path.join(sysDir, 'scph5500.bin')));
  assert.ok(!fs.existsSync(path.join(sysDir, 'notes.txt')), 'non-BIOS files stay out');
  assert.equal(wire.wire('ps1', exe, bios), false); // already there: never re-copied
});

test('wire: RetroArch ps2 lands in system/pcsx2/bios with companions (LRPS2 layout)', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'wrb-'));
  const raDir = path.join(d, 'RetroArch'); fs.mkdirSync(raDir);
  const exe = path.join(raDir, 'retroarch.exe'); fs.writeFileSync(exe, 'x');
  const bios = path.join(d, 'bios');
  mk(bios, 'SCPH-70004_BIOS_V12_EUR_200.BIN', 100); mk(bios, 'SCPH-70004_BIOS_V12_EUR_200.ROM1', 50); mk(bios, 'gba_bios.bin', 20);
  assert.equal(wire.wire('ps2', exe, bios), true);
  const dst = path.join(raDir, 'system', 'pcsx2', 'bios');
  assert.ok(fs.existsSync(path.join(dst, 'SCPH-70004_BIOS_V12_EUR_200.BIN')));
  assert.ok(fs.existsSync(path.join(dst, 'SCPH-70004_BIOS_V12_EUR_200.ROM1')), 'companion files travel with the .bin');
  assert.ok(!fs.existsSync(path.join(dst, 'gba_bios.bin')), 'other systems stay out');
});

test('raSystemDir: default, :\\ syntax, absolute and retroarch.cfg override', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'wrc-'));
  const raDir = path.join(d, 'RA'); fs.mkdirSync(raDir);
  const exe = path.join(raDir, 'retroarch.exe'); fs.writeFileSync(exe, 'x');
  assert.equal(wire.raSystemDir(exe), path.join(raDir, 'system')); // no cfg: <default>
  fs.writeFileSync(path.join(raDir, 'retroarch.cfg'), 'video_driver = "gl"\nsystem_directory = ":\\biosfiles"\n');
  assert.equal(wire.raSystemDir(exe), path.join(raDir, 'biosfiles'));
  const abs = path.join(d, 'elsewhere');
  fs.writeFileSync(path.join(raDir, 'retroarch.cfg'), 'system_directory = "' + abs.replace(/\\/g, '/') + '"\n');
  assert.equal(wire.raSystemDir(exe), abs);
  assert.ok(wire.isRetroArchExe('C:\\Emu\\RetroArch-Win64\\retroarch.exe'));
  assert.ok(!wire.isRetroArchExe('C:\\Emu\\DuckStation\\duckstation.exe'));
});

test('wire: standalone ps1/ps2 targets are unchanged (DuckStation/PCSX2 ini)', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'wrd-'));
  const dsDir = path.join(d, 'DuckStation'); fs.mkdirSync(dsDir);
  const exe = path.join(dsDir, 'duckstation.exe'); fs.writeFileSync(exe, 'x'); fs.writeFileSync(path.join(dsDir, 'portable.txt'), '');
  const bios = path.join(d, 'bios'); mk(bios, 'scph5501.bin', 100);
  assert.equal(wire.wire('ps1', exe, bios), true);
  const ini = fs.readFileSync(path.join(dsDir, 'settings.ini'), 'utf8');
  assert.ok(ini.includes('SearchDirectory'), 'DuckStation ini still written for the standalone fallback');
});
