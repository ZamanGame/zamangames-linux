// BIOS center: one-folder scan across every system + import with correct names + status board.
// Synthetic dummy files only - no real BIOS content anywhere.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const bc = require('../main/handlers/bios-center');

function fixture() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-'));
  const w = (n, bytes) => { const f = path.join(d, n); fs.writeFileSync(f, bytes); return f; };
  w('scph5501.bin', Buffer.alloc(512 * 1024, 1));       // ps1 duckstation entry (name match, no official hash)
  w('scph39001.bin', Buffer.alloc(4 * 1024 * 1024, 2)); // PS2 by Sony model number (SCPH-10000 and up)
  w('scphx.bin', Buffer.from('no model number'));        // matches ps1 AND ps2 name patterns -> ambiguous
  w('prod.keys', Buffer.from('dummy keys one'));         // switch required
  w('title.keys', Buffer.from('dummy keys two'));        // switch optional
  w('PS3UPDAT.PUP', Buffer.alloc(1024, 3));              // ps3 firmware: recognized, never copied
  w('bios_CD_U.bin', Buffer.alloc(128 * 1024, 4));       // sega cd: exact name, official md5 -> dummy fails it
  w('random-notes.txt', Buffer.from('not a bios'));
  return d;
}

test('bios-center: scan recognizes, disambiguates and rejects synthetic files', () => {
  const r = bc.scan([fixture()]);
  const by = Object.fromEntries(r.files.map((f) => [f.name, f]));
  assert.equal(by['scph5501.bin'].verdict, 'ok');
  assert.equal(by['scph5501.bin'].system, 'ps1');
  assert.equal(by['scph39001.bin'].verdict, 'ok');
  assert.equal(by['scph39001.bin'].system, 'ps2');
  assert.equal(by['scphx.bin'].verdict, 'ambiguous');
  assert.deepEqual(new Set(by['scphx.bin'].systems), new Set(['ps1', 'ps2']));
  assert.equal(by['prod.keys'].verdict, 'ok');
  assert.equal(by['prod.keys'].system, 'switch');
  assert.equal(by['PS3UPDAT.PUP'].verdict, 'ok');
  assert.equal(by['PS3UPDAT.PUP'].system, 'ps3');
  assert.equal(by['bios_CD_U.bin'].verdict, 'corrupt');
  assert.equal(by['random-notes.txt'].verdict, 'unmatched');
  // the ps2 dummy satisfied ps2's required entry; ps1 is covered by scph5501.bin too
  assert.ok(!(r.missing.ps2 || []).length);
  assert.ok(!(r.missing.ps1 || []).some((n) => /scph/i.test(n)));
  // a folder WITHOUT any ps2 file still reports ps2's required BIOS as missing
  const r2 = bc.scan([[fixture()].map(() => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bc2-')); fs.writeFileSync(path.join(d, 'prod.keys'), 'x'); return d; })[0]]);
  assert.ok((r2.missing.ps2 || []).length > 0);
});

test('bios-center: import copies with correct names, never copies PS3 firmware, never overwrites', () => {
  const src = fixture();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-out-'));
  const dirFor = (appSys) => path.join(root, appSys);
  const res = bc.scan([src]);
  const done = bc.applyImport(res, { [path.join(src, 'scphx.bin')]: 'ps2' }, dirFor);
  const by = Object.fromEntries(done.map((f) => [f.name, f]));
  assert.equal(by['scph5501.bin'].copied, true);
  assert.ok(fs.existsSync(path.join(root, 'ps1', 'scph5501.bin')));
  assert.equal(by['scph39001.bin'].copied, true);
  assert.ok(fs.existsSync(path.join(root, 'ps2', 'scph39001.bin')));
  assert.ok(fs.existsSync(path.join(root, 'switch', 'prod.keys')));
  assert.ok(fs.existsSync(path.join(root, 'switch', 'title.keys')));
  assert.equal(by['PS3UPDAT.PUP'].copied, false);
  assert.ok(!fs.existsSync(path.join(root, 'ps3', 'PS3UPDAT.PUP')));
  assert.equal(by['bios_CD_U.bin'].copied, false);
  assert.equal(by['random-notes.txt'].copied, false);
  // second run: everything already exists, nothing overwritten
  const again = bc.applyImport(bc.scan([src]), { [path.join(src, 'scphx.bin')]: 'ps2' }, dirFor);
  assert.ok(again.every((f) => !f.copied));
});

test('bios-center: board reports ready/missing/no-need per system', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-board-'));
  fs.mkdirSync(path.join(root, 'ps1'), { recursive: true });
  fs.writeFileSync(path.join(root, 'ps1', 'scph5501.bin'), Buffer.alloc(512 * 1024, 1));
  const rows = bc.board({ dirFor: (s) => path.join(root, s), ps3Status: () => ({ installed: false }) });
  const by = Object.fromEntries(rows.map((r) => [r.id, r]));
  assert.equal(by.ps1.ok, true);
  assert.equal(by.ps2.ok, false);
  assert.ok(by.ps2.missing.length > 0);
  assert.equal(by.snes.kind, 'none');
  assert.equal(by.atari.kind, 'none');
  assert.equal(by.gba.kind, 'optional');
  assert.equal(by.ps3.kind, 'firmware');
  assert.equal(by.ps3.ok, false);
  assert.deepEqual(by.ps3.missing, ['PS3UPDAT.PUP']);
  assert.equal(by.ps1.openBios, false); // no OpenBIOS installed in this fixture
});

test('bios-center: board exposes OpenBIOS status for the standalone install button', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-ob-'));
  fs.mkdirSync(path.join(root, 'ps1'), { recursive: true });
  const row = () => bc.board({ dirFor: (s) => path.join(root, s), ps3Status: () => ({ installed: false }) })
    .find((r) => r.id === 'ps1');
  assert.equal(row().openBios, false);
  fs.writeFileSync(path.join(root, 'ps1', 'openbios.bin'), Buffer.alloc(512 * 1024, 9));
  assert.equal(row().openBios, true);
});

test('bios-center: missing names are friendly examples, not regex patterns; hle flag reaches the row', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-ex-'));
  const rows = bc.board({ dirFor: (s) => path.join(root, s), ps3Status: () => ({ installed: false }), hle: true });
  const by = Object.fromEntries(rows.map((r) => [r.id, r]));
  assert.deepEqual(by.ps1.missing, ['scph5501.bin']); // example name, never the raw name pattern
  assert.deepEqual(by.ps2.missing, ['scph39001.bin']);
  assert.equal(by.ps1.hle, true); // UI shows the ready-HLE status from this
  const rowsOff = bc.board({ dirFor: (s) => path.join(root, s), ps3Status: () => ({ installed: false }), hle: false });
  assert.equal(Object.fromEntries(rowsOff.map((r) => [r.id, r])).ps1.hle, false);
});
