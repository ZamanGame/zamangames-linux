// 1.3.2 "More systems": optional systems (snes, nes, gba, gc, wii, ds, 3ds, dc) are off
// until enabled from the wizard or the Settings section. Plain node, no Electron.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zg-more-'));
process.env.GH_USERDATA = path.join(root, 'ud');
const ctx = require('../main/ctx');
const storage = require('../main/storage');
const emu = require('../main/emulators');
const { SYSTEMS } = require('../src/systems');
const UX = require('../src/ux.js');

const OPTIONAL_IDS = SYSTEMS.filter(s => s.optional).map(s => s.id);

test('catalog: the expected optional systems exist', () => {
  for (const id of ['snes', 'nes', 'gba', 'ds', '3ds', 'dc']) assert.ok(OPTIONAL_IDS.includes(id), id);
});

test('optional systems default off, main systems default on', () => {
  storage.load();
  for (const s of SYSTEMS) assert.strictEqual(emu.isEnabled(s, ctx.store.settings), !s.optional, s.id);
});

test('nextEnabledMap: sets one flag and keeps the rest (shallow settings merge sends the whole map)', () => {
  let m = UX.nextEnabledMap(undefined, 'snes', true);
  assert.deepStrictEqual(m, { snes: true });
  m = UX.nextEnabledMap(m, 'nes', true);
  assert.deepStrictEqual(m, { snes: true, nes: true });
  m = UX.nextEnabledMap(m, 'snes', false);
  assert.deepStrictEqual(m, { snes: false, nes: true });
});

test('settings.doctor.enabled flags drive isEnabled both ways', () => {
  const snes = SYSTEMS.find(s => s.id === 'snes'), ps1 = SYSTEMS.find(s => s.id === 'ps1');
  assert.strictEqual(emu.isEnabled(snes, { doctor: { enabled: { snes: true } } }), true);
  assert.strictEqual(emu.isEnabled(snes, { doctor: { enabled: { snes: false } } }), false);
  assert.strictEqual(emu.isEnabled(ps1, { doctor: { enabled: { ps1: false } } }), false); // a main system can be turned off too
  assert.strictEqual(emu.isEnabled(ps1, { doctor: { enabled: { snes: true } } }), true);
});

test('storage: a full-map doctor patch keeps earlier flags and other doctor keys', () => {
  storage.load();
  storage.patchSettings({ doctor: { searchDirs: ['C:\\Emu'], enabled: { snes: true } } });
  storage.patchSettings({ doctor: { enabled: UX.nextEnabledMap(ctx.store.settings.doctor.enabled, 'nes', true) } });
  assert.deepStrictEqual(ctx.store.settings.doctor.enabled, { snes: true, nes: true });
  assert.deepStrictEqual(ctx.store.settings.doctor.searchDirs, ['C:\\Emu']);
  assert.ok(emu.isEnabled(SYSTEMS.find(s => s.id === 'snes'), ctx.store.settings));
  assert.ok(emu.isEnabled(SYSTEMS.find(s => s.id === 'nes'), ctx.store.settings));
});

// Source-level guards for the UI wiring.
const read = (f) => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');

test('state() exposes optionalSystems with their enabled flag', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'main', 'ipc.js'), 'utf8');
  assert.ok(src.includes('optionalSystems: SYSTEMS.filter(s => s.optional)'));
  assert.ok(src.includes('enabled: emu.isEnabled('));
});

test('wizard lists the optional systems and enables them on pick', () => {
  const src = read(path.join('ui', 'onboarding.js'));
  assert.ok(src.includes('f3wDevMore'), 'optional group heading');
  assert.ok(src.includes('optDevs()'), 'optional group rendered from state');
  assert.ok(src.includes('patch.doctor = { enabled: optEnabled }'), 'picking an optional system enables it');
  for (const k of ['f3wDevMore']) { // ar + en parity
    const enBlock = 'Object.assign(I18N.en' + src.split('Object.assign(I18N.en')[1];
    assert.ok(enBlock.includes(k + ':'), 'en missing ' + k);
  }
});

