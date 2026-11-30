// F3: doctor reasons must all map to a translated string in both languages. Plain node: loads the UI files in a stub DOM.
const test = require('node:test'), assert = require('node:assert');
const fs = require('fs'), path = require('path'), vm = require('vm');
function load() {
  const I18N = { ar: {}, en: {} };
  const GH = { settingsSections: [], renderHooks: [], registerSettingsSection() {}, onRender() {}, esc: s => String(s), t: k => I18N.en[k] ?? `MISSING:${k}`, sysName: s => s, fmtArgs: a => a.join(' ') };
  const doc = { documentElement: { dataset: {} }, getElementById: () => null };
  const ctx = { I18N, GH, document: doc, localStorage: { getItem: () => null, setItem() {} }, window: {} };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'ui', 'settings-extra.js'), 'utf8'), ctx);
  return { I18N, GH };
}
test('every reason code maps to a key present in ar and en', () => {
  const { I18N, GH } = load();
  const codes = ['emulator_missing', 'emulator_not_found', 'emulator_not_set', 'core_missing', 'core_not_found', 'games_folder_missing', 'roms_dir_not_set', 'no_games_folder',
    'bios_missing', 'bios_not_found', 'bios_dir_not_set', 'unverified', 'disabled', 'unsupported', 'something weird'];
  for (const c of codes) {
    const k = GH.f3.reasonKey(c);
    assert.ok(I18N.ar[k] && I18N.en[k], `${c} -> ${k}`);
  }
  assert.strictEqual(GH.f3.reasonKey('bios_dir_not_set'), 'f3r_bios_notset');
  assert.strictEqual(GH.f3.reasonKey('core_missing'), 'f3r_core_missing');
});
test('normalize tolerates several report shapes', () => {
  const { GH } = load();
  const a = GH.f3.normalize([{ system: 'ps1', ok: false, reasons: ['emulator_missing', 'bios_missing'] }]);
  assert.strictEqual(a[0].ok, false); assert.strictEqual(a[0].rows.length, 2);
  const b = GH.f3.normalize({ systems: { psp: { pass: true, checks: { emulator: true, games: true } } } });
  assert.strictEqual(b[0].id, 'psp'); assert.strictEqual(b[0].ok, true);
  const c = GH.f3.normalize([{ id: 'x', status: 'fail' }]);
  assert.strictEqual(c[0].rows[0].ok, false);
  assert.strictEqual(GH.f3.normalize(null).length, 0);
});
test('both languages define the same f3 keys', () => {
  const { I18N } = load();
  const f = (o) => Object.keys(o).filter(k => k.startsWith('f3')).sort();
  assert.deepStrictEqual(f(I18N.ar), f(I18N.en));
});
