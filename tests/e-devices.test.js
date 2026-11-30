// Scope E: the wizard asks which devices he plays, and the needs page shows only those, one next step first.
// Runs the real view files in a node vm with a tiny stand-in for GH and the DOM. No Electron.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path'); const vm = require('vm');
const src = (f) => fs.readFileSync(path.join(__dirname, '..', 'src', 'ui', f), 'utf8');
const SYS = ['atari', 'genesis', 'ps1', 'ps2', 'ps3', 'psp', 'switch'];
const EMU = { atari: 'stella', genesis: 'retroarch', ps1: 'duckstation', ps2: 'pcsx2', ps3: 'rpcs3', psp: 'ppsspp', switch: 'eden' };

function boot(files, { devices, doctor } = {}) {
  const listeners = {};
  const settings = { lang: 'ar', systems: {}, f3: devices ? { devices } : {} };
  const state = { settings, games: [], systems: SYS.map((id) => ({ id, bios: ['ps1', 'ps2', 'switch'].includes(id) ? { required: true } : undefined })),
    emulators: [...new Set(Object.values(EMU))].map((id) => ({ id, name: id })), emuStatus: {} };
  const dialogs = [];
  const GH = { state, esc: (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    t: (k) => k, sysName: (id) => 'sys:' + id, toast() {}, go() {}, registerView(v) { GH.view = v; }, registerSettingsSection() {},
    patchSettings: async (p) => { for (const [k, v] of Object.entries(p)) settings[k] = typeof v === 'object' && !Array.isArray(v) ? { ...settings[k], ...v } : v; },
    refresh: async () => {}, f3: { runDoctor: async () => null, doctorHtml: () => '' },
    invoke: async (ch) => ch === 'doctor:run' ? doctor : ch === 'zg:emu-list' ? [] : ch === 'zg:winreq' ? { applicable: false } : ch === 'zg:ps3-fw' ? { installed: false } : null,
    dialog: { open(o) { const d = { body: { querySelectorAll: () => [], querySelector: () => null }, dialog: { querySelector: () => null }, html: '', actions: [], setBody(h) { d.html = h; }, setActions(a) { d.actions = a; }, close() {} }; dialogs.push(d); return d; } } };
  const win = { addEventListener: (n, f) => { listeners[n] = f; }, removeEventListener() {} };
  const ctx = { window: win, GH, I18N: { ar: {}, en: {} }, document: { addEventListener() {}, getElementById: () => null }, navigator: {}, setTimeout, clearTimeout, setInterval, clearInterval, console };
  win.GH = GH; ctx.window = Object.assign(win, ctx); vm.createContext(ctx);
  for (const f of files) vm.runInContext(src(f), ctx, { filename: f });
  return { GH, win, dialogs, settings };
}
const doc = (ids) => ({ systems: ids.map((id) => ({ id, checks: [{ id: 'emulator', name: EMU[id] }], failed: ['games', 'emulator'] })) });

test('wizard: has a devices step after language and the view question, and Next is blocked until one is picked', async () => {
  const { GH, dialogs } = boot(['onboarding.js']);
  GH.f3.openWizard();
  const d = dialogs[0];
  assert.match(d.html, /f3wLangH/);
  await d.actions.find((a) => a.id === 'next').onClick(); // lang -> view (computer or TV)
  assert.match(d.html, /f3wViewH/);
  assert.match(d.html, /data-f3view="rail"/); assert.match(d.html, /data-f3view="list"/); assert.match(d.html, /data-f3view="tv"/);
  await d.actions.find((a) => a.id === 'next').onClick(); // view -> devices
  assert.match(d.html, /f3wDevH/);
  for (const id of SYS) assert.ok(d.html.includes(`data-f3dev="${id}"`), id);
  assert.equal(await d.actions.find((a) => a.id === 'next').onClick(), false);
  assert.match(d.html, /f3wDevNone/, 'asks for at least one device');
  assert.doesNotMatch(d.html, /f3wFoldH/);
});

test('wizard: later steps cover only the chosen devices and skip steps with nothing to do', async () => {
  const { GH, dialogs } = boot(['onboarding.js'], { devices: ['atari', 'psp'] });
  GH.f3.openWizard('devices');
  const d = dialogs[0]; const next = () => d.actions.find((a) => a.id === 'next').onClick();
  await next(); // folders
  assert.match(d.html, /f3wFoldH/);
  assert.ok(d.html.includes('sys:atari') && d.html.includes('sys:psp'));
  for (const id of ['ps1', 'ps2', 'ps3', 'genesis']) assert.ok(!d.html.includes('sys:' + id), id + ' must be hidden');
  await next(); // emus: only stella and ppsspp
  assert.match(d.html, /f3wEmuH/);
  assert.ok(d.html.includes('data-f3det="stella"') && d.html.includes('data-f3det="ppsspp"'));
  for (const id of ['duckstation', 'pcsx2', 'rpcs3', 'retroarch']) assert.ok(!d.html.includes(`data-f3det="${id}"`), id);
  await next(); // atari and psp need no BIOS: straight to done
  assert.match(d.html, /f3wDoneH/);
});

test('wizard: no BIOS step at all, even when a chosen device classically needs one', async () => {
  const { GH, dialogs } = boot(['onboarding.js'], { devices: ['ps1'] });
  GH.f3.openWizard('devices');
  const d = dialogs[0]; const next = () => d.actions.find((a) => a.id === 'next').onClick();
  await next(); await next(); await next();
  assert.doesNotMatch(d.html, /f3wBiosH/, 'BIOS step was removed: the wizard goes straight to done');
  assert.match(d.html, /f3wDoneH/);
});

test('wizard: every step shows "N of total" (consistent), before and after the device pick', async () => {
  const { GH, dialogs } = boot(['onboarding.js']); // fresh: no saved device pick
  GH.f3.openWizard();
  const d = dialogs[0];
  assert.match(d.html, /f3wStep [1١]/, 'language step shows its number');
  assert.match(d.html, /f3wOf/, 'total shown from step 1');
  await d.actions.find((a) => a.id === 'next').onClick(); // -> devices
  assert.match(d.html, /f3wOf/, 'devices step shows the total too');
});

test('wizard: step counter shows the adapted total once a selection exists', async () => {
  const { GH, dialogs } = boot(['onboarding.js'], { devices: ['atari', 'psp'] });
  GH.f3.openWizard('devices');
  const d = dialogs[0];
  // atari+psp: lang, view, devices, folders, emus, done (no BIOS step) = 6 steps
  assert.match(d.html, /f3wStep [3٣] f3wOf [6٦]/, 'total reflects the picked devices');
});

test('makeGamesTree creates exactly the chosen systems (optional ones included) and no others', () => {
  const fs = require('fs'), os = require('os'), path = require('path');
  const { makeTree } = require('../main/handlers/games-tree');
  const { SYSTEMS } = require('../src/systems');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zgtree-'));
  const out = makeTree(dir, SYSTEMS, {}, ['nes', 'snes', 'ps1']);
  const names = fs.readdirSync(path.join(dir, 'Games')).sort();
  assert.deepStrictEqual(names, ['BIOS', 'NES', 'PS1', 'SNES']);
  assert.deepStrictEqual(fs.readdirSync(path.join(dir, 'Games', 'BIOS')), ['PS1']);
  assert.ok(out.settings.nes.romsDir && out.settings.snes.romsDir && out.settings.ps1.romsDir);
  const d2 = fs.mkdtempSync(path.join(os.tmpdir(), 'zgtree-'));
  makeTree(d2, SYSTEMS, {});
  assert.ok(!fs.existsSync(path.join(d2, 'Games', 'NES')), 'no choice: defaults only, as before');
});

test('no big-core confirm exists any more: cores of any size restore without asking', () => {
  const cr = require('../main/handlers/core-restore');
  assert.strictEqual(cr.needsConfirm, undefined);
});
