// 1.3.2 first-run walkthrough fixes. Pure node, no Electron.
// Covers the helpers in src/ux.js behind each fix, plus source-level guards on the
// wizard wiring and the pad-setup Arabic strings (same style as f3-contrast.test.js).
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const UX = require('../src/ux.js');
const DEVICE_IDS = ['atari', 'genesis', 'ps1', 'ps2', 'ps3', 'psp', 'switch'];

test('wizard devices: rapid clicks accumulate instead of dropping picks (the 1.3.1 race)', () => {
  // Three clicks land before any settings patch resolves. Each handler must build on the
  // caller's own latest selection, never a stale re-read of settings.
  let sel = [];
  sel = UX.toggleDevice(sel, 'genesis', DEVICE_IDS);
  sel = UX.toggleDevice(sel, 'ps1', DEVICE_IDS);
  sel = UX.toggleDevice(sel, 'snes'.replace('snes', 'psp'), DEVICE_IDS); // psp stands in; ids are canonical
  assert.deepStrictEqual(sel, ['genesis', 'ps1', 'psp']);
});

test('wizard devices: toggling off removes, order stays canonical', () => {
  let sel = ['genesis', 'ps1', 'psp'];
  sel = UX.toggleDevice(sel, 'ps1', DEVICE_IDS);
  assert.deepStrictEqual(sel, ['genesis', 'psp']);
  sel = UX.toggleDevice(sel, 'atari', DEVICE_IDS);
  assert.deepStrictEqual(sel, ['atari', 'genesis', 'psp']); // DEVICE_IDS order, not click order
});

test('wizard devices: garbage input is tolerated', () => {
  assert.deepStrictEqual(UX.toggleDevice(null, 'ps1', DEVICE_IDS), ['ps1']);
  assert.deepStrictEqual(UX.toggleDevice(undefined, 'ps1', DEVICE_IDS), ['ps1']);
});

test('sidebar: zero-count systems the user did not pick are hidden, picked and nonempty stay', () => {
  const systems = [{ id: 'atari' }, { id: 'genesis' }, { id: 'ps1' }, { id: 'ps2' }, { id: 'switch' }];
  const counts = { genesis: 3, ps1: 3 };
  const picked = ['ps1']; // what the wizard persisted
  assert.deepStrictEqual(UX.navSystems(systems, counts, picked).map(s => s.id), ['genesis', 'ps1']);
  // A picked system with no games yet stays visible (the wizard promised to set it up).
  assert.deepStrictEqual(UX.navSystems(systems, {}, ['ps1', 'ps2']).map(s => s.id), ['ps1', 'ps2']);
  // No pick list at all (never ran the wizard): only systems with games.
  assert.deepStrictEqual(UX.navSystems(systems, counts, null).map(s => s.id), ['genesis', 'ps1']);
  // A system with games shows even when unpicked: a scanned library never loses an entry.
  assert.deepStrictEqual(UX.navSystems(systems, { switch: 2 }, ['ps1']).map(s => s.id), ['ps1', 'switch']);
});

test('file path: basename splits off for bidi isolation, Arabic names included', () => {
  assert.deepStrictEqual(UX.splitPath('/tmp/roms/GENESIS/سونيك 2.md'), { dir: '/tmp/roms/GENESIS/', base: 'سونيك 2.md' });
  assert.deepStrictEqual(UX.splitPath('C:\\Games\\PS1\\كراش.chd'), { dir: 'C:\\Games\\PS1\\', base: 'كراش.chd' });
  assert.deepStrictEqual(UX.splitPath('solo.bin'), { dir: '', base: 'solo.bin' });
  assert.deepStrictEqual(UX.splitPath(''), { dir: '', base: '' });
  assert.deepStrictEqual(UX.splitPath(null), { dir: '', base: '' });
});

test('make-folders result: cancel and failure each get a toast key, success gets none', () => {
  assert.strictEqual(UX.treeToastKey({ ok: true, root: '/x' }), null);
  assert.strictEqual(UX.treeToastKey({ ok: false, canceled: true }), 'f3wTreeCancel');
  assert.strictEqual(UX.treeToastKey({ ok: false, error: 'cant_write' }), 'f3wTreeFail');
  assert.strictEqual(UX.treeToastKey(null), 'f3wTreeFail'); // IPC itself blew up
});

// Source-level guards: the wiring these helpers need must stay in place.
const read = (f) => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');

test('wizard: device clicks go through the local selection, and the tree button toasts on cancel', () => {
  const src = read(path.join('ui', 'onboarding.js'));
  assert.ok(src.includes('devSel = UX.toggleDevice('), 'device clicks must compute from devSel');
  assert.ok(src.includes('UX.treeToastKey(r)'), 'tree button must toast on cancel/failure');
  for (const k of ['f3wTreeCancel', 'f3wTreeFail']) assert.ok(src.includes(k + ':'), 'missing i18n key ' + k);
  // The English block must carry every wizard key the Arabic block carries.
  const arBlock = src.split('Object.assign(I18N.en')[0];
  const enBlock = 'Object.assign(I18N.en' + src.split('Object.assign(I18N.en')[1];
  for (const m of arBlock.matchAll(/(f3w\w+):/g)) assert.ok(enBlock.includes(m[1] + ':'), 'en missing ' + m[1]);
});

test('sidebar and detail: app.js uses the helpers', () => {
  const src = read('app.js');
  assert.ok(src.includes('ZGUx.splitPath('), 'detail path must split for bidi');
  assert.ok(src.includes('<bdi dir="ltr">'), 'basename must be isolated in an LTR <bdi>');
});

test('pad setup: the empty state has Arabic strings', () => {
  const src = read(path.join('ui', 'pad-setup.js'));
  const arBlock = src.split('Object.assign(I18N.en')[0];
  for (const k of ['c1NoPad', 'c1NoPadHint', 'c1Pad', 'c1Profile']) assert.ok(arBlock.includes(k + ':'), 'ar missing ' + k);
});

test('index.html loads ux.js before app.js', () => {
  const html = read('index.html');
  assert.ok(html.indexOf('src="ux.js"') > -1 && html.indexOf('src="ux.js"') < html.indexOf('src="app.js"'));
});

test('normSearch: Arabic search normalization', () => {
  const { normSearch } = require('../src/ux.js');
  // alef variants unify
  assert.equal(normSearch('ألعاب'), normSearch('العاب'));
  assert.equal(normSearch('إبراهيم'), normSearch('ابراهيم'));
  // yeh / alef maqsura unify
  assert.equal(normSearch('سونى'), normSearch('سوني'));
  // teh marbuta / heh unify
  assert.equal(normSearch('لعبة'), normSearch('لعبه'));
  // diacritics and tatweel stripped
  assert.equal(normSearch('سُونِك'), normSearch('سونك'));
  assert.equal(normSearch('ســونك'), normSearch('سونك'));
  // case-insensitive Latin still works
  assert.equal(normSearch('Sonic'), 'sonic');
  // empty / null safe
  assert.equal(normSearch(null), '');
  assert.equal(normSearch(undefined), '');
});

test('numAr: Latin digits for ar and en', () => {
  const { numAr } = require('../src/ux.js');
  assert.equal(numAr(3, 'ar'), '3');
  assert.equal(numAr(0, 'ar'), '0');
  assert.equal(numAr(12, 'ar'), '12');
  assert.equal(numAr(3, 'en'), '3');
  assert.equal(numAr(1234, 'en'), '1234');
});

test('fmtDuration: localized units and digits, one implementation', () => {
  const { fmtDuration } = require('../src/ux.js');
  assert.equal(fmtDuration(0, 'ar', 'س', 'د'), '0د');
  assert.equal(fmtDuration(90, 'ar', 'س', 'د'), '1د');
  assert.equal(fmtDuration(3 * 3600 + 25 * 60, 'ar', 'س', 'د'), '3س 25د');
  assert.equal(fmtDuration(3 * 3600 + 25 * 60, 'en', 'h', 'm'), '3h 25m');
  assert.equal(fmtDuration(0, 'en', 'h', 'm'), '0m');
});

test('wizard has an opt-in covers step before done', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'ui', 'onboarding.js'), 'utf8');
  const iCov = src.indexOf("ids.push('covers')");
  const iDone = src.indexOf("ids.push('done')");
  assert.ok(iCov > -1 && iDone > iCov, 'covers step must be pushed before done');
  assert.ok(src.includes("if (GH.coversAuto) ids.push('covers')"), 'step must require the covers-auto module');
  assert.ok(src.includes('data-f3covon') && src.includes('askEnable'), 'enable must go through the notice dialog');
});
