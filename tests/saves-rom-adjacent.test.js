// tests/saves-rom-adjacent.test.js - ROM-adjacent battery saves (melonDS/DeSmuME/mGBA).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const sb = require('../main/saves-backup');

function romSetup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zgsaves-'));
  const rom = path.join(dir, 'Zelda (USA).nds');
  fs.writeFileSync(rom, 'rom');
  fs.writeFileSync(dir + '/Zelda (USA).sav', 'battery-save');
  return { dir, rom };
}

test('collect finds the exact sidecar next to a melonDS ROM, never sweeps the folder', () => {
  const { rom } = romSetup();
  const sources = sb.collect(() => null, { emus: [], games: [{ path: rom, system: 'ds' }] });
  assert.equal(sources.length, 1);
  assert.equal(sources[0].emu, 'retroarch'); // label follows the system's default emulator; the sidecar itself is emulator-agnostic
  assert.ok(sources[0].file.endsWith('.sav'));
});

test('backup stores ROM-adjacent saves and restore returns them to their origin', () => {
  const { dir, rom } = romSetup();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zgsnap-'));
  const games = [{ path: rom, system: 'ds' }];
  const r = sb.backup({ root, kind: 'manual', emulatorPath: () => null, force: true, games });
  assert.equal(r.ok, true);
  assert.equal(r.files, 1);
  fs.unlinkSync(dir + '/Zelda (USA).sav');
  const back = sb.restore({ root, id: r.id, emulatorPath: () => null, running: [] });
  assert.equal(back.ok, true);
  assert.equal(fs.readFileSync(dir + '/Zelda (USA).sav', 'utf8'), 'battery-save');
});

test('unknown systems and missing sidecars add nothing', () => {
  const { rom } = romSetup();
  assert.equal(sb.collect(() => null, { emus: [], games: [{ path: rom, system: 'ps3' }] }).length, 0);
  assert.equal(sb.collect(() => null, { emus: [], games: [{ path: '/nonexistent/x.nds', system: 'ds' }] }).length, 0);
});
