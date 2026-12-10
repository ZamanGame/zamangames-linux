// G2 preflight checks: backend logic (injected fs inputs) + UI dialog strings in a stub DOM.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path'), vm = require('vm');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gh-g2-'));
process.env.GH_USERDATA = path.join(root, 'ud');
const ctx = require('../main/ctx');
const storage = require('../main/storage');
const { preflight, CODES, MESSAGES } = require('../main/preflight');
const g2handler = require('../main/handlers/g2');
const { SYSTEMS, EMULATORS } = require('../src/systems');

let n = 0;
const tmp = (name = 'd') => { const d = path.join(root, name + (n++)); fs.mkdirSync(d, { recursive: true }); return d; };
const touch = (p) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, 'x'); return p; };
const sys = (id) => SYSTEMS.find(s => s.id === id);
// RetroArch-first default fixture: a fake RetroArch install with the given core present.
const fakeRA = (core) => { const exe = touch(path.join(tmp('ra'), 'retroarch.exe')); if (core) touch(path.join(path.dirname(exe), 'cores', core)); ctx.store.settings.emulators.retroarch = { path: exe }; return exe; };
const emptyEnv = () => ({ ProgramFiles: tmp('pf'), 'ProgramFiles(x86)': tmp('pf86'), LOCALAPPDATA: tmp('la'), APPDATA: tmp('ad'), ProgramData: tmp('pd'), USERPROFILE: tmp('home') });
const noWin = (o = {}) => ({ platform: 'linux', appDir: tmp('app'), env: emptyEnv(), ...o });
function fresh() { storage.load(); ctx.store.settings.emulators = {}; ctx.store.settings.doctor = undefined; for (const s of SYSTEMS) ctx.store.settings.systems[s.id] = {}; }
const codes = (problems) => problems.map(p => p.code);

// ---------- backend: preflight() ----------

test('clean setup returns no problems (RetroArch core system)', () => {
  fresh();
  const o = noWin();
  const exe = touch(path.join(tmp('ra'), 'retroarch.exe'));
  touch(path.join(path.dirname(exe), 'cores', sys('genesis').core));
  ctx.store.settings.emulators.retroarch = { path: exe };
  const rom = touch(path.join(tmp('roms'), 'Test Game.md'));
  assert.deepStrictEqual(preflight(sys('genesis'), { path: rom, title: 'Test Game' }, o), []);
});

test('system can be passed as an id string', () => {
  fresh();
  const o = noWin();
  fakeRA(sys('psp').core);
  const rom = touch(path.join(tmp('roms'), 'Game.iso'));
  assert.deepStrictEqual(preflight('psp', { path: rom }, o), []);
});

test('missing emulator reports emulator_missing with both languages and a fix hint', () => {
  fresh();
  const rom = touch(path.join(tmp('roms'), 'Game.iso'));
  const problems = preflight(sys('psp'), { path: rom }, noWin());
  assert.deepStrictEqual(codes(problems), ['emulator_missing']);
  const p = problems[0];
  assert.strictEqual(p.name, 'RetroArch');
  for (const l of ['en', 'ar']) {
    assert.ok(p.messages[l].text.includes('RetroArch'));
    assert.ok(p.messages[l].fix.length > 10);
    assert.ok(!p.messages[l].text.includes('{') && !p.messages[l].fix.includes('{'));
  }
  // and the one standalone default (Switch -> Eden) still names its own emulator
  const sw = preflight(sys('switch'), { path: rom }, noWin());
  assert.strictEqual(sw[0].name, 'Eden');
});

test('missing RetroArch core reports core_missing next to a found emulator', () => {
  fresh();
  const o = noWin();
  const exe = touch(path.join(tmp('ra'), 'retroarch.exe'));
  ctx.store.settings.emulators.retroarch = { path: exe };
  const rom = touch(path.join(tmp('roms'), 'Sonic.md'));
  const problems = preflight(sys('genesis'), { path: rom }, o);
  assert.deepStrictEqual(codes(problems), ['core_missing']);
  assert.ok(problems[0].path.endsWith(sys('genesis').core));
  // and it clears once the core file exists
  touch(path.join(path.dirname(exe), 'cores', sys('genesis').core));
  assert.deepStrictEqual(preflight(sys('genesis'), { path: rom }, o), []);
});

test('missing required BIOS reports bios_missing, present BIOS clears it (BIOS-file mode)', () => {
  fresh();
  const o = noWin();
  fakeRA(sys('ps1').core); // the Beetle PSX HW core under RetroArch
  ctx.store.settings.systems.ps1 = { hleMode: false }; // HLE is the default; force BIOS-file mode for this gate
  const rom = touch(path.join(tmp('roms'), 'Crash.cue'));
  assert.deepStrictEqual(codes(preflight(sys('ps1'), { path: rom }, o)), ['bios_missing']);
  const dir = tmp('bios');
  ctx.store.settings.systems.ps1 = { biosDir: dir, hleMode: false };
  assert.deepStrictEqual(codes(preflight(sys('ps1'), { path: rom }, o)), ['bios_missing']); // empty folder still missing
  touch(path.join(dir, 'scph1001.bin'));
  assert.deepStrictEqual(preflight(sys('ps1'), { path: rom }, o), []);
});

test('PS1 defaults to the built-in HLE mode: no BIOS demand, RetroArch + core checked instead', () => {
  fresh();
  const o = noWin();
  const rom = touch(path.join(tmp('roms'), 'Crash.chd'));
  let problems = preflight(sys('ps1'), { path: rom }, o);
  assert.deepStrictEqual(codes(problems), ['emulator_missing']);
  assert.strictEqual(problems[0].name, 'RetroArch');
  const exe = touch(path.join(tmp('ra'), 'retroarch.exe'));
  ctx.store.settings.emulators.retroarch = { path: exe };
  problems = preflight(sys('ps1'), { path: rom }, o);
  assert.deepStrictEqual(codes(problems), ['core_missing']);
  assert.ok(problems[0].path.endsWith('pcsx_rearmed_libretro.dll'));
  touch(path.join(path.dirname(exe), 'cores', 'pcsx_rearmed_libretro.dll'));
  assert.deepStrictEqual(preflight(sys('ps1'), { path: rom }, o), []);
});

test('PS1 HLE yields to the Beetle PSX HW core the moment a real BIOS exists', () => {
  fresh();
  const o = noWin();
  fakeRA(sys('ps1').core);
  const dir = tmp('bios'); touch(path.join(dir, 'scph1001.bin'));
  ctx.store.settings.systems.ps1 = { biosDir: dir }; // hleMode untouched: default on, must yield
  const rom = touch(path.join(tmp('roms'), 'Crash.cue'));
  assert.deepStrictEqual(preflight(sys('ps1'), { path: rom }, o), []);
});

test('opts.settings overrides ctx.store.settings for the BIOS folder', () => {
  fresh();
  const o = noWin();
  fakeRA(sys('ps1').core);
  const rom = touch(path.join(tmp('roms'), 'Crash.cue'));
  const dir = tmp('bios'); touch(path.join(dir, 'scph5500.bin'));
  assert.deepStrictEqual(preflight(sys('ps1'), { path: rom }, { ...o, settings: { systems: { ps1: { biosDir: dir } } } }), []);
});

test('missing game file reports game_missing with its path', () => {
  fresh();
  const o = noWin();
  fakeRA(sys('psp').core);
  const gone = path.join(tmp('roms'), 'Deleted.iso');
  const problems = preflight(sys('psp'), { path: gone, title: 'Deleted' }, o);
  assert.deepStrictEqual(codes(problems), ['game_missing']);
  assert.strictEqual(problems[0].path, gone);
  assert.ok(problems[0].messages.en.text.includes(gone));
});

test('unreadable game file reports path_unreadable (injected probe)', () => {
  fresh();
  const o = noWin();
  fakeRA(sys('psp').core);
  const rom = touch(path.join(tmp('roms'), 'Blocked.iso'));
  const problems = preflight(sys('psp'), { path: rom }, { ...o, readable: (p) => p !== rom });
  assert.deepStrictEqual(codes(problems), ['path_unreadable']);
  assert.strictEqual(problems[0].subject, 'game');
});

test('real permission bits make a file unreadable (posix only)', (t) => {
  if (process.platform === 'win32') return t.skip('chmod semantics differ on Windows');
  fresh();
  const o = noWin();
  fakeRA(sys('psp').core);
  const rom = touch(path.join(tmp('roms'), 'NoPerm.iso'));
  fs.chmodSync(rom, 0o000);
  try { assert.deepStrictEqual(codes(preflight(sys('psp'), { path: rom }, o)), ['path_unreadable']); }
  finally { fs.chmodSync(rom, 0o644); }
});

test('several problems are reported together, in a stable order', () => {
  fresh();
  const gone = path.join(tmp('roms'), 'Gone.chd');
  const problems = preflight(sys('ps2'), { path: gone }, noWin());
  assert.deepStrictEqual(codes(problems), ['emulator_missing', 'bios_missing', 'game_missing']);
});

test('unknown system reports unknown_system and nothing else', () => {
  fresh();
  const problems = preflight('virtualboy', { path: '/x' }, noWin()); // virtualboy: never in the catalog, a stable unknown id
  assert.deepStrictEqual(codes(problems), ['unknown_system']);
  assert.deepStrictEqual(codes(preflight(null, {}, noWin())), ['unknown_system']);
});

test('every code has Arabic and English text plus a fix hint', () => {
  for (const c of CODES) {
    for (const l of ['en', 'ar']) {
      assert.ok(MESSAGES[c] && MESSAGES[c][l].text.length > 5, c + ' ' + l + ' text');
      assert.ok(MESSAGES[c][l].fix.length > 10, c + ' ' + l + ' fix');
    }
  }
});

// ---------- backend: g2:preflight IPC handler ----------

function fakeIpc() { const h = {}; return { handle: (ch, fn) => { h[ch] = fn; }, h }; }
test('g2:preflight handler validates the id and reports problems for a library game', async () => {
  fresh();
  const o = noWin(); // handler uses live settings; put the emulator in ctx via settings
  fakeRA(sys('psp').core);
  const rom = touch(path.join(tmp('roms'), 'Tekken.iso'));
  ctx.games = [{ id: 'g1', system: 'psp', path: rom, title: 'Tekken' }];
  const ipc = fakeIpc();
  g2handler.register(ipc, { ctx });
  const h = ipc.h;
  assert.deepStrictEqual(await h['g2:preflight'](null, 42), { ok: false, error: 'bad_args' });
  assert.deepStrictEqual(await h['g2:preflight'](null, 'nope'), { ok: false, error: 'game_not_found' });
  const clean = await h['g2:preflight'](null, 'g1');
  assert.strictEqual(clean.ok, true);
  assert.deepStrictEqual(clean.problems, []);
  fs.unlinkSync(rom);
  const dirty = await h['g2:preflight'](null, 'g1');
  assert.strictEqual(dirty.ok, false);
  assert.deepStrictEqual(codes(dirty.problems), ['game_missing']);
});

// ---------- renderer: dialog module in a stub DOM ----------

function loadUi() {
  const I18N = { ar: {}, en: {} };
  // stub of the shared dialog component: captures open() options the way the real one would render them
  const modal = { html: '', hidden: true };
  const GH = {
    esc: s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    t: k => (I18N[GH.state.settings.lang] || I18N.en)[k] ?? k,
    state: { settings: { lang: 'en' } },
    toast: () => {}, go: () => {}, refresh: async () => {},
    invoke: async (ch, ...a) => { calls.push([ch, ...a]); return invokeImpl(ch, ...a); },
    dialog: {
      open: (opts) => {
        modal.hidden = false;
        modal.html = `<h2>${opts.title}</h2>` + (typeof opts.body === 'string' ? opts.body : '') +
          (opts.actions || []).map(a => `<button data-act="${a.id}">${a.label}</button>`).join('');
        modal.opts = opts;
        return { close: () => { modal.hidden = true; }, setBody() {}, setActions() {}, setTitle() {}, result: Promise.resolve(null) };
      },
      count: () => (modal.hidden ? 0 : 1),
    },
  };
  const calls = [];
  let invokeImpl = async () => ({ ok: true });
  const setInvoke = (fn) => { invokeImpl = fn; };
  const sandbox = { I18N, GH, document: { getElementById: () => null }, window: {}, navigator: {} };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'ui', 'preflight.js'), 'utf8'), sandbox);
  return { I18N, GH, modal, calls, setInvoke };
}

test('both languages define the same g2 keys', () => {
  const { I18N } = loadUi();
  const f = (o) => Object.keys(o).filter(k => k.startsWith('g2')).sort();
  assert.deepStrictEqual(f(I18N.ar), f(I18N.en));
  assert.ok(f(I18N.ar).length >= 5);
});

test('clean check launches the game without showing the dialog', async () => {
  const { GH, modal, calls, setInvoke } = loadUi();
  setInvoke(async (ch) => (ch === 'g2:preflight' ? { ok: true, problems: [] } : { ok: true }));
  const r = await GH.preflight.launch('g1');
  assert.strictEqual(r.ok, true);
  assert.deepStrictEqual(calls.map(c => c[0]), ['g2:preflight', 'launch']);
  assert.strictEqual(modal.hidden, true);
});

test('problems show the dialog with localized text and never launch', async () => {
  const { GH, modal, calls, setInvoke } = loadUi();
  const problem = MESSAGES && { code: 'bios_missing', subject: 'bios', name: 'ps1', path: 'C:\\BIOS\\ps1',
    messages: { en: { text: 'BIOS missing <b>', fix: 'Dump it' }, ar: { text: 'البايوس ناقص', fix: 'اسحبه من جهازك' } } };
  setInvoke(async (ch) => (ch === 'g2:preflight' ? { ok: false, problems: [problem] } : { ok: true }));
  const r = await GH.preflight.launch('g1');
  assert.strictEqual(r.ok, false);
  assert.deepStrictEqual(calls.map(c => c[0]), ['g2:preflight']); // launch never fires
  assert.strictEqual(modal.hidden, false);
  assert.ok(modal.html.includes('BIOS missing &lt;b&gt;')); // escaped
  assert.ok(modal.html.includes('g2-prob'));
  assert.ok(modal.html.includes('data-code="bios_missing"'));
});

test('dialog renders Arabic messages when the language is ar', async () => {
  const { GH, modal, setInvoke } = loadUi();
  GH.state.settings.lang = 'ar';
  const problem = { code: 'game_missing', path: 'D:\\Games\\x.iso',
    messages: { en: { text: 'missing', fix: 'fix' }, ar: { text: 'ملف اللعبة مش موجود', fix: 'وصّل الهارد' } } };
  setInvoke(async () => ({ ok: false, problems: [problem] }));
  await GH.preflight.launch('g1');
  assert.ok(modal.html.includes('ملف اللعبة مش موجود'));
  assert.ok(modal.html.includes('فحص قبل التشغيل'));
});

test('xbox360 dotted filename reports dotted_filename only on the standalone-Xenia fallback', () => {
  fresh();
  const o = noWin();
  const exe = touch(path.join(tmp('xen'), 'xenia.exe'));
  ctx.store.settings.emulators.xenia = { path: exe };
  // the documented standalone fallback path: Xenia itself still has the quirk
  const xeniaSys = { ...sys('xbox360'), emulator: 'xenia', core: undefined, args: ['{fullscreen}', '{rom}'], fullscreenArg: ['--fullscreen'] };
  const dotted = touch(path.join(tmp('roms'), 'Halo.3.iso'));
  const clean = touch(path.join(tmp('roms'), 'Halo 3.iso'));
  const probs = preflight(xeniaSys, { path: dotted, title: 'Halo 3' }, o);
  assert.deepStrictEqual(codes(probs), ['dotted_filename']);
  assert.match(probs[0].messages.en.fix, /extra periods/);
  assert.match(probs[0].messages.ar.fix, /النقط الزيادة/);
  assert.deepStrictEqual(preflight(xeniaSys, { path: clean, title: 'Halo 3' }, o), []);
  // the RetroArch-first default mounts through RetroArch: no such quirk, dots are fine
  fakeRA(sys('xbox360').core);
  assert.deepStrictEqual(preflight(sys('xbox360'), { path: dotted, title: 'Halo 3' }, o), []);
});
