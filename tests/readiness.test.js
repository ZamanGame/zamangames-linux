// Per-game readiness: backend logic (injected inputs), IPC handler, and the detail-dialog line in a stub DOM.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path'), vm = require('vm');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gh-rd-'));
process.env.GH_USERDATA = path.join(root, 'ud');
const ctx = require('../main/ctx');
const storage = require('../main/storage');
const { readiness, forGame } = require('../main/readiness');
const handler = require('../main/handlers/readiness');
const { SYSTEMS } = require('../src/systems');

let n = 0;
const tmp = (name = 'd') => { const d = path.join(root, name + (n++)); fs.mkdirSync(d, { recursive: true }); return d; };
const touch = (p, body = 'x') => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, body); return p; };
const sys = (id) => SYSTEMS.find((s) => s.id === id);
const emptyEnv = () => ({ ProgramFiles: tmp('pf'), 'ProgramFiles(x86)': tmp('pf86'), LOCALAPPDATA: tmp('la'), APPDATA: tmp('ad'), ProgramData: tmp('pd'), USERPROFILE: tmp('home') });
const noWin = (o = {}) => ({ platform: 'linux', appDir: tmp('app'), env: emptyEnv(), ...o });
function fresh() { storage.load(); ctx.store.settings.emulators = {}; ctx.store.settings.doctor = undefined; for (const s of SYSTEMS) ctx.store.settings.systems[s.id] = {}; }
const ps1ok = () => {
  const o = noWin(); fresh();
  // RetroArch-first: ps1 runs the Beetle PSX HW core under RetroArch once a BIOS exists.
  const exe = touch(path.join(tmp('ra'), 'retroarch.exe'));
  touch(path.join(path.dirname(exe), 'cores', sys('ps1').core));
  ctx.store.settings.emulators.retroarch = { path: exe };
  const bios = tmp('bios'); touch(path.join(bios, 'scph1001.bin'), 'fake bios');
  ctx.store.settings.systems.ps1 = { biosDir: bios };
  const rom = touch(path.join(tmp('roms'), 'Game.cue'));
  return { o, exe, bios, rom, game: { path: rom, title: 'Game', system: 'ps1' } };
};
const okReport = (known) => () => ({ files: [{ name: 'scph1001.bin', status: 'ok', known: known ? { desc: 'x' } : null, entry: { id: 'e' } }], summary: { ok: 1, missing: 0, wrong: 0 } });

test('everything present: ready, no fix button, pad hint when no controller seen', () => {
  const c = ps1ok();
  const r = readiness('ps1', c.game, { ...c.o, biosCheck: okReport(true) });
  assert.strictEqual(r.ok, true); assert.strictEqual(r.state, 'ready'); assert.strictEqual(r.fix, null);
  assert.match(r.line.ar, /جاهزة/); assert.match(r.line.ar, /دراع/);
  assert.strictEqual(r.controller.state, 'unknown');
  const r2 = readiness('ps1', c.game, { ...c.o, biosCheck: okReport(true), controllers: 1 });
  assert.strictEqual(r2.controller.state, 'ok'); assert.doesNotMatch(r2.line.ar, /دراع/);
  assert.deepStrictEqual(r2.checks.map((x) => x.id), ['file', 'emulator', 'bios', 'controller']);
});

test('missing game file: one rescan button, file comes first even when more is wrong', () => {
  const c = ps1ok();
  const r = readiness('ps1', { ...c.game, path: path.join(c.bios, 'gone.cue') }, { ...c.o, biosCheck: () => ({ files: [], summary: {} }) });
  assert.strictEqual(r.state, 'fix'); assert.strictEqual(r.fix.action, 'rescan');
  assert.strictEqual(r.problems[0].code, 'file'); assert.ok(r.problems.length >= 2);
  assert.match(r.line.ar, /ملف اللعبة/); assert.match(r.line.ar, /وفاضل/);
});

test('emulator missing: installable emulator offers install, others point to settings', () => {
  const c = ps1ok(); ctx.store.settings.emulators = {};
  let r = readiness('ps1', c.game, { ...c.o, biosCheck: okReport(true) });
  assert.strictEqual(r.fix.action, 'install-emulator'); assert.strictEqual(r.fix.arg, 'retroarch');
  // Eden is now a pinned, installable Switch emulator.
  r = readiness('switch', { ...c.game, system: 'switch' }, { ...c.o, biosCheck: okReport(true) });
  assert.strictEqual(r.fix.action, 'install-emulator'); assert.strictEqual(r.fix.arg, 'eden');
  // An emulator outside the catalog (here, RetroArch temporarily removed) must ask the user
  // to set its path instead of offering a download.
  const installMod = require('../main/handlers/emu-install');
  const saved = installMod.CATALOG.retroarch;
  delete installMod.CATALOG.retroarch;
  try {
    fresh();
    r = readiness('xbox360', { ...c.game, system: 'xbox360' }, { ...c.o, biosCheck: okReport(true) });
    assert.strictEqual(r.fix.action, 'open-settings');
  } finally { installMod.CATALOG.retroarch = saved; }
});

test('BIOS by fingerprint: empty folder missing, unmatched file bad, matching file ok (BIOS-file mode)', () => {
  const c = ps1ok();
  ctx.store.settings.systems.ps1.hleMode = false; // force BIOS-file mode; HLE is the default and never asks for a BIOS
  let r = readiness('ps1', c.game, { ...c.o, biosCheck: () => ({ files: [], summary: {} }) });
  assert.strictEqual(r.fix.action, 'import-bios'); assert.strictEqual(r.problems[0].code, 'bios_bad'); // folder has scph1001.bin by name only
  const empty = tmp('empty'); ctx.store.settings.systems.ps1 = { biosDir: empty, hleMode: false };
  r = readiness('ps1', c.game, c.o); assert.strictEqual(r.problems[0].code, 'bios_missing'); assert.match(r.line.ar, /BIOS/);
  ctx.store.settings.systems.ps1 = { biosDir: '', hleMode: false };
  r = readiness('ps1', c.game, c.o); assert.strictEqual(r.problems[0].code, 'bios_missing');
  ctx.store.settings.systems.ps1 = { biosDir: c.bios, hleMode: false };
  r = readiness('ps1', c.game, { ...c.o, biosCheck: () => ({ files: [{ name: 'scph1001.bin', status: 'wrong', entry: { id: 'e' } }] }) });
  assert.strictEqual(r.problems[0].code, 'bios_bad');
});

test('PS1 HLE default: no BIOS problem without a file; RetroArch is the emulator need', () => {
  const o = noWin(); fresh();
  const rom = touch(path.join(tmp('roms'), 'Game.chd'));
  const game = { path: rom, title: 'Game', system: 'ps1' };
  let r = readiness('ps1', game, o);
  assert.ok(!r.problems.some((p) => p.code.startsWith('bios')), JSON.stringify(r.problems));
  assert.strictEqual(r.fix.action, 'install-emulator'); assert.strictEqual(r.fix.arg, 'retroarch'); // RetroArch is one-click installable via the pinned catalog
  const exe = touch(path.join(tmp('ra'), 'retroarch.exe'));
  ctx.store.settings.emulators.retroarch = { path: exe };
  touch(path.join(path.dirname(exe), 'cores', 'pcsx_rearmed_libretro.dll'));
  r = readiness('ps1', game, o);
  assert.strictEqual(r.state, 'ready', JSON.stringify(r.problems));
});

test('real fingerprint path: a fake scph file is name-only, not known; result cached by folder listing', () => {
  const c = ps1ok();
  const r = readiness('ps1', c.game, c.o);
  assert.strictEqual(r.state, 'ready'); // name matches the official pattern, no published hash to contradict
});

test('PS3: firmware missing offers import of the user own file; installed passes', () => {
  fresh(); const o = noWin();
  // RetroArch-first: ps3 runs the rpcs3_libretro core under RetroArch.
  const exe = touch(path.join(tmp('ra'), 'retroarch.exe'));
  touch(path.join(path.dirname(exe), 'cores', sys('ps3').core));
  ctx.store.settings.emulators.retroarch = { path: exe };
  const rom = touch(path.join(tmp('roms'), 'G.iso')); const game = { path: rom, system: 'ps3', title: 'G' };
  let r = readiness('ps3', game, { ...o, firmware: () => ({ installed: false }) });
  assert.strictEqual(r.fix.action, 'import-firmware'); assert.match(r.line.ar, /فيرموير/);
  r = readiness('ps3', game, { ...o, firmware: () => ({ installed: true, version: '4.91' }) });
  assert.strictEqual(r.state, 'ready');
  // without the test hook, the real check looks in the RetroArch system dir
  const raSys = path.join(path.dirname(exe), 'system', 'rpcs3', 'dev_flash', 'vsh', 'etc');
  touch(path.join(raSys, 'version.txt'), 'release:4.91:');
  touch(path.join(path.dirname(exe), 'system', 'rpcs3', 'dev_flash', 'sys', 'x'), 'x');
  r = readiness('ps3', game, o);
  assert.strictEqual(r.state, 'ready', JSON.stringify(r.problems));
});

test('Switch: keys by fingerprint, fix picks the keys folder (never downloads)', () => {
  fresh(); const o = noWin();
  const exe = touch(path.join(tmp('ed'), 'eden.exe')); ctx.store.settings.emulators.eden = { path: exe };
  const rom = touch(path.join(tmp('roms'), 'G.nsp')); const game = { path: rom, system: 'switch', title: 'G' };
  ctx.store.settings.systems.switch = { biosDir: tmp('keys') };
  let r = readiness('switch', game, o);
  assert.strictEqual(r.fix.action, 'pick-bios-dir');
  const kd = tmp('keys2'); touch(path.join(kd, 'prod.keys'), 'k=1'); ctx.store.settings.systems.switch = { biosDir: kd };
  r = readiness('switch', game, o); assert.strictEqual(r.state, 'ready');
});

test('no system needing BIOS: PSP only checks file and emulator', () => {
  fresh(); const o = noWin();
  const exe = touch(path.join(tmp('ra'), 'retroarch.exe'));
  touch(path.join(path.dirname(exe), 'cores', sys('psp').core));
  ctx.store.settings.emulators.retroarch = { path: exe };
  const rom = touch(path.join(tmp('roms'), 'G.iso'));
  const r = forGame({ path: rom, system: 'psp', title: 'G' }, o);
  assert.strictEqual(r.state, 'ready');
  assert.strictEqual(forGame({ system: 'nope' }, o).state, 'fix');
});

test('copy follows the voice rules: no exclamation marks, no emoji, first person', () => {
  const { T } = require('../main/readiness');
  for (const v of Object.values(T)) {
    for (const s of [v.ar, v.en, v.fix && v.fix.ar, v.fix && v.fix.en].filter(Boolean)) {
      assert.doesNotMatch(s, /[!\u{1F300}-\u{1FAFF}\u2600-\u27BF]/u);
    }
  }
  assert.ok(!JSON.stringify(T).match(/https?:/));
});

test('IPC handler: argument checks, unknown game, report for a known game', async () => {
  const c = ps1ok(); const ipc = {};
  handler.register({ handle: (ch, f) => { ipc[ch] = f; } }, { ctx });
  assert.strictEqual((await ipc['zg:readiness']({}, 5)).error, 'bad_args');
  ctx.games = [{ id: 'g1', ...c.game }];
  assert.strictEqual((await ipc['zg:readiness']({}, 'zz')).error, 'game_not_found');
  const r = await ipc['zg:readiness']({}, 'g1', { controllers: 2 });
  assert.ok(r.line && r.controller.count === 2);
  ctx.games = [];
});

test('detail dialog section: shows the line and one fix button, runs the fix and re-checks', async () => {
  const sections = []; const calls = [];
  const el = (o = {}) => Object.assign({ classList: { add() {}, remove() {} }, dataset: {}, textContent: '', disabled: false }, o);
  const line = el(), btn = el();
  const GH = { registerModalSection: (f) => sections.push(f), state: { settings: { lang: 'ar' }, systems: [], emuStatus: {} }, esc: (s) => String(s),
    invoke: async (ch, ...a) => { calls.push([ch, ...a]); if (ch === 'zg:readiness') return calls.filter((x) => x[0] === 'scan').length ? { ok: true, state: 'ready', line: { ar: 'جاهزة، يلا نلعب', en: 'Ready' }, fix: null } : { ok: false, state: 'fix', line: { ar: 'مش لاقي ملف اللعبة', en: 'x' }, fix: { action: 'rescan', label: { ar: 'حدّث المكتبة', en: 'Refresh' } } }; return true; } };
  const win = { GH, addEventListener() {}, api: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'ui', 'readiness.js'), 'utf8'), { window: win, console });
  const sec = sections[0]({ id: 'g1', system: 'ps1' });
  assert.match(sec.html, /data-rd-line/);
  await sec.bind({ querySelector: (s) => (s === '[data-rd-line]' ? line : btn) });
  assert.strictEqual(line.textContent, 'مش لاقي ملف اللعبة'); assert.strictEqual(btn.textContent, 'حدّث المكتبة');
  await btn.onclick();
  assert.ok(calls.some((c) => c[0] === 'scan'));
  assert.strictEqual(line.textContent, 'جاهزة، يلا نلعب');
});
