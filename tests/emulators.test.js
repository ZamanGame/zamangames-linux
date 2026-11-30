const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gh-emu-'));
process.env.GH_USERDATA = path.join(root, 'ud');
const ctx = require('../main/ctx');
const storage = require('../main/storage');
const emu = require('../main/emulators');
const doctor = require('../main/handlers/doctor');
const { SYSTEMS, EMULATORS } = require('../src/systems');

let n = 0;
const tmp = (name = 'd') => { const d = path.join(root, name + (n++)); fs.mkdirSync(d, { recursive: true }); return d; };
const touch = (p) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, 'x'); return p; };
const cand = (id, i = 0) => EMULATORS.find(e => e.id === id).candidates[i].split('\\').join(path.sep);
const sys = (id) => SYSTEMS.find(s => s.id === id);
const emptyEnv = () => ({ ProgramFiles: tmp('pf'), 'ProgramFiles(x86)': tmp('pf86'), LOCALAPPDATA: tmp('la'), APPDATA: tmp('ad'), ProgramData: tmp('pd'), USERPROFILE: tmp('home') });
const noWin = (o = {}) => ({ platform: 'linux', appDir: tmp('app'), env: emptyEnv(), ...o });
function fresh() { storage.load(); ctx.store.settings.emulators = {}; ctx.store.settings.doctor = undefined; for (const s of SYSTEMS) ctx.store.settings.systems[s.id] = {}; }

test('detect finds fake emulator in standard install folder (injected env)', () => {
  const o = noWin(); const p = touch(path.join(o.env.ProgramFiles, cand('ppsspp')));
  assert.deepStrictEqual(emu.detectInfo('ppsspp', o), { path: p, source: 'standard' });
});
// Windows paths are case-insensitive: several candidate spellings can name the same file.
const samePath = (a, b) => process.platform === 'win32' ? String(a).toLowerCase() === String(b).toLowerCase() : a === b;
test('detect finds portable folder next to the app', () => {
  const o = noWin(); const p = touch(path.join(o.appDir, 'emulators', cand('pcsx2')));
  const got = emu.detectInfo('pcsx2', o); assert.strictEqual(got.source, 'portable'); assert.ok(samePath(got.path, p));
});
test('detect finds emulator in a user-chosen search folder, one level down', () => {
  const sd = tmp('sd'); const o = noWin({ searchDirs: [sd] });
  const p = touch(path.join(sd, 'MyEmus', 'eden.exe'));
  assert.deepStrictEqual(emu.detectInfo('eden', o), { path: p, source: 'searchDir' });
});
test('detect uses App Paths registry (injected reg)', () => {
  const o = noWin(); const p = touch(path.join(tmp('x'), 'PPSSPPWindows64.exe'));
  const keys = [];
  o.reg = (k) => { keys.push(k); return k.startsWith('HKCU') && k.endsWith('PPSSPPWindows64.exe') ? p : null; };
  assert.deepStrictEqual(emu.detectInfo('ppsspp', o), { path: p, source: 'appPaths' });
  assert.ok(keys.some(k => k.includes('App Paths')));
});
test('start menu shortcut pointing to a different exe is ignored', () => {
  const o = noWin(); const other = touch(path.join(tmp('z'), 'notepad.exe'));
  touch(path.join(o.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'mGBA.lnk'));
  o.resolveLnk = () => other;
  assert.strictEqual(emu.detectInfo('mgba', o), null);
});
test('each emulator is found in every candidate path', () => {
  for (const e of EMULATORS) for (let i = 0; i < e.candidates.length; i++) {
    const o = noWin(); const p = touch(path.join(o.env.LOCALAPPDATA, cand(e.id, i)));
    assert.ok(samePath(emu.detect(e.id, o), p), e.id + ' #' + i + ' ' + emu.detect(e.id, o));
  }
});
test('nothing installed: detect returns null', () => assert.strictEqual(emu.detect('retroarch', noWin()), null));

test('RetroArch libretro_directory: default, relative, ":" form and absolute', () => {
  const d = tmp('ra'); const exe = touch(path.join(d, 'retroarch.exe'));
  assert.strictEqual(emu.coresDir(exe, { env: {} }), path.join(d, 'cores'));
  const cfg = path.join(d, 'retroarch.cfg');
  fs.writeFileSync(cfg, 'video_fullscreen = "true"\nlibretro_directory = ":\\mycores"\n');
  assert.strictEqual(emu.coresDir(exe, { env: {} }), path.join(d, 'mycores'));
  fs.writeFileSync(cfg, 'libretro_directory = "sub/cores"\n');
  assert.strictEqual(emu.coresDir(exe, { env: {} }), path.join(d, 'sub', 'cores'));
  const abs = tmp('abscores'); fs.writeFileSync(cfg, `libretro_directory = "${abs}"\n`);
  assert.strictEqual(emu.coresDir(exe, { env: {} }), abs);
  touch(path.join(abs, 'snes9x_libretro.dll')); touch(path.join(abs, 'readme.txt'));
  assert.deepStrictEqual(emu.listCores(exe, { env: {} }), ['snes9x_libretro.dll']);
  assert.strictEqual(emu.corePath(sys('snes'), exe, { env: {} }), path.join(abs, 'snes9x_libretro.dll'));
});
test('retroarch.cfg in %APPDATA% is read when none next to exe', () => {
  const d = tmp('ra2'); const exe = touch(path.join(d, 'retroarch.exe')); const env = { APPDATA: tmp('ad') };
  const cores = tmp('c2'); fs.mkdirSync(path.join(env.APPDATA, 'RetroArch'), { recursive: true });
  fs.writeFileSync(path.join(env.APPDATA, 'RetroArch', 'retroarch.cfg'), `libretro_directory = "${cores}"\n`);
  assert.strictEqual(emu.coresDir(exe, { env }), cores);
});

test('buildArgs: spaces, quotes and $ patterns stay single args', () => {
  fresh();
  ctx.store.settings.systems.ps1 = { hleMode: false }; // BIOS-file mode: the Beetle PSX HW core
  const rom = 'C:\\My Games\\Crash "Bandicoot" $& (USA).cue';
  // RetroArch template: -L <core> <rom> [-f]. The rom stays one arg, whatever it contains.
  const a = emu.buildArgs(sys('ps1'), { path: rom }, 'C:\\Emu\\retroarch.exe');
  assert.strictEqual(a[0], '-L');
  assert.ok(a[1].endsWith('mednafen_psx_hw_libretro.dll'));
  assert.strictEqual(a[2], rom);
  ctx.store.settings.fullscreen = true;
  assert.ok(emu.buildArgs(sys('ps1'), { path: rom }, 'C:\\Emu\\retroarch.exe').includes('-f'));
  ctx.store.settings.fullscreen = false;
  // Atari runs the stella_libretro core under RetroArch now (same template).
  let g = emu.buildArgs(sys('atari'), { path: rom }, path.join(tmp('r'), 'retroarch.exe'), { env: {} });
  assert.strictEqual(g[0], '-L');
  assert.ok(g[1].endsWith('stella_libretro.dll'));
  assert.strictEqual(g[2], rom);
  ctx.store.settings.fullscreen = true;
  g = emu.buildArgs(sys('atari'), { path: rom }, path.join(tmp('r'), 'retroarch.exe'), { env: {} });
  assert.ok(g.includes('-f'));
  ctx.store.settings.fullscreen = false;
  const gg = emu.buildArgs(sys('genesis'), { path: rom }, path.join(tmp('r'), 'retroarch.exe'), { env: {} });
  assert.strictEqual(gg[0], '-L'); assert.ok(gg[1].endsWith('genesis_plus_gx_libretro.dll')); assert.strictEqual(gg[2], rom);
  assert.deepStrictEqual(emu.buildArgs(sys('ps1'), { path: rom, args: ['--x', '{rom}'] }, 'e'), ['--x', rom]);
});
test('quoteArg / formatCommand use Windows quoting', () => {
  assert.strictEqual(emu.quoteArg('plain'), 'plain');
  assert.strictEqual(emu.quoteArg('a b'), '"a b"');
  assert.strictEqual(emu.quoteArg('say "hi"'), '"say \\"hi\\""');
  assert.strictEqual(emu.quoteArg('C:\\dir with space\\'), '"C:\\dir with space\\\\"');
  assert.strictEqual(emu.quoteArg(''), '""');
  assert.strictEqual(emu.formatCommand('C:\\a b\\x.exe', ['-f', 'C:\\g h\\r.iso']), '"C:\\a b\\x.exe" -f "C:\\g h\\r.iso"');
});

test('unverified templates are flagged; verified ones are not', () => {
  // Arg templates for ps1/ps2/switch were checked against official docs (docs/EMULATOR-ARGS.md), so they are no longer flagged.
  for (const id of ['ps1', 'ps2', 'switch']) assert.strictEqual(sys(id).verified, undefined, id);
  // Install-folder candidates for these emulators are still not confirmed on a real machine.
  for (const id of ['duckstation', 'pcsx2', 'eden']) assert.strictEqual(EMULATORS.find(e => e.id === id).verified, false, id);
  assert.strictEqual(sys('psp').verified, undefined);
});
test('parseHelp and probeHelp (injected spawnSync, array args)', () => {
  const h = emu.parseHelp('Usage: app [options]\n  -batch   no UI\n  -fullscreen  start fullscreen\n  --help');
  assert.ok(h.hasBatch && h.hasFullscreen && !h.hasNoGui);
  const exe = touch(path.join(tmp('h'), 'x.exe')); let seen;
  const r = emu.probeHelp(exe, { spawnSync: (c, a, o) => { seen = [c, a, o]; return { stdout: '', stderr: '  -nogui  hide\n' }; } });
  assert.ok(r.ok && r.hasNoGui); assert.deepStrictEqual(seen[1], ['--help']); assert.ok(seen[2].timeout > 0); assert.ok(!seen[2].shell);
  assert.strictEqual(emu.probeHelp(path.join(root, 'nope.exe')).ok, false);
  assert.strictEqual(emu.probeHelp(exe, { spawnSync: () => { throw new Error('boom'); } }).ok, false);
});

test('doctor on a machine with nothing installed: pass/fail with reason for every enabled system', () => {
  fresh(); const o = noWin();
  const rep = emu.runDoctor(ctx.store.settings, o);
  const enabled = SYSTEMS.filter(s => !s.optional).map(s => s.id);
  assert.deepStrictEqual(rep.systems.map(s => s.id), enabled);
  for (const s of rep.systems) {
    assert.strictEqual(s.ok, false); assert.strictEqual(s.reason, 'emu_missing');
    assert.ok(s.checks.length >= 2 && s.checks.every(c => typeof c.reason === 'string')); assert.ok(s.preview.length > 0);
  }
  assert.ok(rep.disabled.includes('snes'));
});
test('doctor passes when emulator, core, games and BIOS exist; reasons otherwise', () => {
  fresh(); const o = noWin(); const set = ctx.store.settings;
  const exe = touch(path.join(o.env.ProgramFiles, cand('retroarch')));
  const roms = tmp('roms'); set.systems.genesis = { romsDir: roms };
  let g = emu.runDoctor(set, o).systems.find(s => s.id === 'genesis');
  assert.strictEqual(g.reason, 'core_missing'); assert.deepStrictEqual(g.failed, ['core']);
  touch(path.join(path.dirname(exe), 'cores', 'genesis_plus_gx_libretro.dll'));
  g = emu.runDoctor(set, o).systems.find(s => s.id === 'genesis');
  assert.strictEqual(g.ok, true);
  set.systems.atari = { romsDir: path.join(root, 'missing-dir') };
  assert.strictEqual(emu.runDoctor(set, o).systems.find(s => s.id === 'atari').checks.find(c => c.id === 'games').reason, 'roms_missing');
  // Atari runs the stella_libretro core under RetroArch (installed above), so the emulator
  // check passes and the missing stella core is what is reported.
  const at = emu.runDoctor(set, o).systems.find(s => s.id === 'atari');
  assert.strictEqual(at.checks.find(c => c.id === 'core').reason, 'core_missing');
  assert.ok(at.checks.find(c => c.id === 'emulator').reason !== 'emu_missing');
  // PS1 defaults to the built-in HLE BIOS (no BIOS file needed); a real BIOS file flips it to the Beetle PSX HW core.
  const bios = tmp('bios'); set.systems.ps1 = { romsDir: tmp('p1'), biosDir: bios };
  let p = emu.runDoctor(set, o).systems.find(s => s.id === 'ps1');
  assert.strictEqual(p.emulator, 'retroarch'); // HLE: needs the rearmed core, not a BIOS
  assert.strictEqual(p.reason, 'core_missing');
  touch(path.join(bios, 'scph5501.bin'));
  p = emu.runDoctor(set, o).systems.find(s => s.id === 'ps1');
  assert.strictEqual(p.emulator, 'retroarch'); // Beetle PSX HW core now, still under RetroArch
  assert.strictEqual(p.reason, 'core_missing'); // the Beetle core is not in this fixture's cores dir yet
  touch(path.join(path.dirname(exe), 'cores', 'mednafen_psx_hw_libretro.dll'));
  p = emu.runDoctor(set, o).systems.find(s => s.id === 'ps1');
  assert.strictEqual(p.ok, true);
  // Opted out of HLE: the old BIOS gates still apply.
  set.systems.ps1 = { romsDir: tmp('p1'), biosDir: tmp('bios2'), hleMode: false };
  assert.strictEqual(emu.runDoctor(set, o).systems.find(s => s.id === 'ps1').reason, 'bios_missing');
  set.systems.ps1 = { romsDir: tmp('p1'), hleMode: false };
  assert.strictEqual(emu.runDoctor(set, o).systems.find(s => s.id === 'ps1').reason, 'bios_unset');
});
test('optional BIOS (GBA) never fails the check', () => {
  fresh(); const o = noWin(); const set = ctx.store.settings; set.doctor = { enabled: { gba: true } };
  const rex = touch(path.join(o.env.ProgramFiles, cand('retroarch')));
  touch(path.join(path.dirname(rex), 'cores', 'mgba_libretro.dll'));
  set.systems.gba = { romsDir: tmp('gba') };
  const g = emu.runDoctor(set, o).systems.find(s => s.id === 'gba'); assert.strictEqual(g.ok, true);
});

test('per-system enable flag: optional off by default, enabling shows it, disabling hides it', () => {
  fresh(); const set = ctx.store.settings;
  const ids = () => emu.enabledSystems(SYSTEMS, set).map(s => s.id);
  assert.ok(!ids().includes('gba') && !ids().includes('snes') && ids().includes('ps1'));
  assert.deepStrictEqual(Object.keys(emu.biosStatus(set)).sort(), ['ps1', 'ps2', 'switch']);
  const api = { ctx, storage };
  assert.strictEqual(doctor.setEnabled({ system: 'snes', enabled: true }, api).ok, true);
  assert.ok(ids().includes('snes'));
  doctor.setEnabled({ system: 'ps2', enabled: false }, api);
  assert.ok(!ids().includes('ps2')); assert.ok(!('ps2' in emu.biosStatus(set)));
  assert.ok(!emu.runDoctor(set, noWin()).systems.some(s => s.id === 'ps2'));
  assert.strictEqual(doctor.setEnabled({ system: 'nope', enabled: true }, api).ok, false);
  assert.strictEqual(doctor.setEnabled({ system: 'nes', enabled: 'yes' }, api).ok, false);
  // persisted
  storage.load(); assert.strictEqual(ctx.store.settings.doctor.enabled.snes, true);
});

test('doctor:fix only sets paths and validates input', () => {
  fresh(); const api = { ctx, storage };
  const d = tmp('fx');
  assert.deepStrictEqual(doctor.fix({ kind: 'roms', system: 'psp', path: d }, api), { ok: true, kind: 'roms', system: 'psp', path: d });
  assert.strictEqual(ctx.store.settings.systems.psp.romsDir, d);
  assert.strictEqual(doctor.fix({ kind: 'bios', system: 'ps1', path: d }, api).ok, true);
  assert.strictEqual(ctx.store.settings.systems.ps1.biosDir, d);
  assert.strictEqual(doctor.fix({ kind: 'bios', system: 'psp', path: d }, api).reason, 'no_bios_for_system');
  assert.strictEqual(doctor.fix({ kind: 'roms', system: 'psp', path: path.join(d, 'no') }, api).reason, 'not_a_folder');
  assert.strictEqual(doctor.fix({ kind: 'roms', system: '../x', path: d }, api).reason, 'unknown_system');
  assert.strictEqual(doctor.fix({ kind: 'emulator', emulator: 'ppsspp', path: touch(path.join(d, 'a.txt')) }, api).reason, 'not_an_exe');
  const exe = touch(path.join(d, 'p.exe'));
  assert.strictEqual(doctor.fix({ kind: 'emulator', emulator: 'ppsspp', path: exe }, api).ok, true);
  assert.strictEqual(ctx.store.settings.emulators.ppsspp.path, exe);
  assert.strictEqual(doctor.fix({ kind: 'emulator', emulator: 'zzz' }, api).reason, 'unknown_emulator');
  assert.strictEqual(doctor.fix({ kind: 'searchDir', path: d }, api).ok, true);
  assert.strictEqual(doctor.fix({ kind: 'searchDir', path: d }, api).searchDirs.length, 1);
  assert.strictEqual(doctor.fix(null, api).ok, false); assert.strictEqual(doctor.fix({ kind: 'x' }, api).reason, 'bad_kind');
  // saved search dir is used by detect()
  const sd = tmp('sd2'); touch(path.join(sd, 'mGBA', 'mGBA.exe')); doctor.fix({ kind: 'searchDir', path: sd }, api);
  assert.ok(emu.detect('mgba', noWin()).endsWith('mGBA.exe'));
});
test('handler registers its channels', () => {
  const ch = []; doctor.register({ handle: (c) => ch.push(c) }, { ctx, storage });
  assert.deepStrictEqual(ch.sort(), ['doctor:fix', 'doctor:repair', 'doctor:repair-status', 'doctor:run', 'doctor:setEnabled']);
});
