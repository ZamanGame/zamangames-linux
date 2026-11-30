const test = require('node:test'); const assert = require('node:assert'); const fs = require('fs'); const os = require('os'); const path = require('path');
const { applyProfile, mergeIni, mergeYaml, mergePlayXml } = require('../main/graphics-apply');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'zg-gfx-'));
test('mergeIni replaces a key inside its section only and adds a missing key', () => {
  const t = '[Main]\nResolutionScale = 9\n[GPU]\nResolutionScale = 1\nOther = x\n';
  const o = mergeIni(t, 'GPU', { ResolutionScale: '4' }, false);
  assert.ok(o.includes('[Main]\nResolutionScale = 9')); assert.ok(o.includes('[GPU]\nResolutionScale = 4\nOther = x'));
  assert.ok(mergeIni('[GPU]\nA=1\n', 'GPU', { B: '2' }, false).includes('B = 2'));
  assert.ok(mergeIni('[X]\na=1\n', 'GPU', { B: '2' }, false).includes('[GPU]\nB = 2'));
});
test('mergeIni root keys (mGBA) and quoted cfg (RetroArch)', () => {
  assert.strictEqual(mergeIni('videoScale=1\n[ports.qt]\nx=1\n', null, { videoScale: '3' }, false), 'videoScale = 3\n[ports.qt]\nx=1\n');
  assert.ok(mergeIni('video_smooth = "true"\n', null, { video_smooth: 'false' }, true).includes('video_smooth = "false"'));
});
test('mergeYaml edits only an existing key under its section', () => {
  const y = 'Core:\n  Resolution Scale: 5\nVideo:\n  Resolution Scale: 100\n  Other: 1\n';
  assert.ok(mergeYaml(y, 'Video', { 'Resolution Scale': '300' }).includes('Video:\n  Resolution Scale: 300\n  Other: 1'));
  assert.strictEqual(mergeYaml('Video:\n  A: 1\n', 'Video', { 'Resolution Scale': '300' }), 'Video:\n  A: 1\n');
});
test('applyProfile edits an existing portable config with a backup, never creates one', () => {
  const d = tmp(); const exe = path.join(d, 'duckstation.exe'); fs.writeFileSync(exe, 'x');
  assert.strictEqual(applyProfile('duckstation', exe, { profile: 'quality' }).reason, 'config_not_found');
  assert.ok(!fs.existsSync(path.join(d, 'settings.ini')));
  fs.writeFileSync(path.join(d, 'settings.ini'), '[GPU]\nResolutionScale = 1\n');
  const r = applyProfile('duckstation', exe, { profile: 'quality' });
  assert.ok(r.ok && r.changed);
  assert.ok(fs.readFileSync(path.join(d, 'settings.ini'), 'utf8').includes('ResolutionScale = 4'));
  assert.strictEqual(fs.readFileSync(path.join(d, 'settings.ini.zgbak'), 'utf8'), '[GPU]\nResolutionScale = 1\n');
  assert.strictEqual(applyProfile('nope', exe, {}).reason, 'unsupported');
});
test('applyProfile edits melonDS.toml tables ([3D.GL] and [3D]) in one pass', () => {
  const d = tmp(); const exe = path.join(d, 'melonDS.exe'); fs.writeFileSync(exe, 'x');
  fs.writeFileSync(path.join(d, 'melonDS.toml'), '[3D]\nRenderer = 0\n[3D.GL]\nScaleFactor = 1\nHiresCoordinates = true\n');
  const r = applyProfile('melonds', exe, { profile: 'quality', multiplier: 4 });
  assert.ok(r.ok && r.changed);
  const out = fs.readFileSync(path.join(d, 'melonDS.toml'), 'utf8');
  assert.ok(out.includes('[3D]\nRenderer = 1'));
  assert.ok(out.includes('[3D.GL]\nScaleFactor = 4\nHiresCoordinates = true'));
});
test('seed: first launch of a fresh emulator gets a preset config (the preset-settings report)', () => {
  const d = tmp(); const exe = path.join(d, 'PPSSPPWindows64.exe'); fs.writeFileSync(exe, 'x');
  const r = applyProfile('ppsspp', exe, { profile: 'quality', multiplier: 5 }, { seed: true });
  assert.ok(r.ok && r.changed && r.seeded, JSON.stringify(r));
  const cfg = path.join(d, 'memstick', 'PSP', 'SYSTEM', 'ppsspp.ini');
  const txt = fs.readFileSync(cfg, 'utf8');
  assert.ok(txt.includes('[Graphics]') && txt.includes('InternalResolution = 5'), txt);
  assert.ok(!fs.existsSync(cfg + '.zgbak')); // nothing to back up on a fresh seed
  // second launch edits the seeded file in place
  const r2 = applyProfile('ppsspp', exe, { profile: 'quality', multiplier: 3 }, { seed: true });
  assert.ok(r2.ok && !r2.seeded);
  assert.ok(fs.readFileSync(cfg, 'utf8').includes('InternalResolution = 3'));
});
test('seed: never seeds RPCS3 YAML, and never seeds without the launch-path flag', () => {
  const d = tmp(); const exe = path.join(d, 'rpcs3.exe'); fs.writeFileSync(exe, 'x');
  assert.strictEqual(applyProfile('rpcs3', exe, { profile: 'balanced' }, { seed: true }).reason, 'config_not_found');
  assert.ok(!fs.existsSync(path.join(d, 'config.yml')));
  const d2 = tmp(); const exe2 = path.join(d2, 'duckstation.exe'); fs.writeFileSync(exe2, 'x');
  assert.strictEqual(applyProfile('duckstation', exe2, { profile: 'quality' }).reason, 'config_not_found');
  assert.ok(!fs.existsSync(path.join(d2, 'settings.ini')));
});
test('seed: PCSX2 lands in inis/ and Eden/Azahar in user/config/', () => {
  const d = tmp(); const exe = path.join(d, 'pcsx2-qt.exe'); fs.writeFileSync(exe, 'x');
  const r = applyProfile('pcsx2', exe, { profile: 'quality', multiplier: 4 }, { seed: true });
  assert.ok(r.ok && fs.existsSync(path.join(d, 'inis', 'PCSX2.ini')));
  const d2 = tmp(); const exe2 = path.join(d2, 'eden.exe'); fs.writeFileSync(exe2, 'x');
  const r2 = applyProfile('eden', exe2, { profile: 'balanced', multiplier: 2 }, { seed: true });
  assert.ok(r2.ok && fs.existsSync(path.join(d2, 'user', 'config', 'qt-config.ini')), JSON.stringify(r2));
});
test('TV mode lands in extra sections (RPCS3 Miscellaneous, Flycast [window])', () => {
  const d = tmp(); const exe = path.join(d, 'rpcs3.exe'); fs.writeFileSync(exe, 'x');
  // mergeYaml deliberately refuses to invent missing keys in RPCS3's real YAML, so the
  // fixture must contain every key the profile owns (as the emulator's own config does).
  fs.writeFileSync(path.join(d, 'config.yml'), 'Video:\n  Shader Mode: Async Recompiler with Shader Interpreter\n  Resolution Scale: 100\n  Aspect ratio: 4:3\n  Stretch To Display Area: false\n  VSync Mode: Disabled\nCore:\n  PPU Decoder: Interpreter (static)\n  LLVM Precompilation: false\nMiscellaneous:\n  Start games in fullscreen mode: false\n');
  const r = applyProfile('rpcs3', exe, { profile: 'balanced', display: { mode: 'widescreen' } });
  assert.ok(r.ok && r.changed, JSON.stringify(r));
  const y = fs.readFileSync(path.join(d, 'config.yml'), 'utf8');
  assert.match(y, /Shader Mode: Async Recompiler \(multi-threaded\)/);
  assert.match(y, /PPU Decoder: Recompiler \(LLVM\)/);
  assert.match(y, /LLVM Precompilation: true/);
  assert.match(y, /Aspect ratio: 16:9/);
  assert.match(y, /VSync Mode: Full/);
  assert.match(y, /Start games in fullscreen mode: true/);

  const d2 = tmp(); const exe2 = path.join(d2, 'flycast.exe'); fs.writeFileSync(exe2, 'x');
  fs.writeFileSync(path.join(d2, 'emu.cfg'), '[config]\nrend.Resolution = 480\n[window]\nfullscreen = false\n');
  const r2 = applyProfile('flycast', exe2, { profile: 'quality', display: { mode: 'widescreen' } });
  assert.ok(r2.ok && r2.changed, JSON.stringify(r2));
  const c = fs.readFileSync(path.join(d2, 'emu.cfg'), 'utf8');
  assert.match(c, /\[window\]\nfullscreen = true/);
  assert.match(c, /rend\.WideScreen = true/);
});
test('mergePlayXml edits a Preference value, adds a missing one, keeps the rest', () => {
  const t = '<?xml version="1.0" encoding="utf-8"?>\n<Config>\n  <Preference Name="renderer.opengl.resfactor" Type="integer" Value="1" />\n  <Preference Name="ui.lastuseddir" Type="string" Value="C:\\Games" />\n</Config>';
  const o = mergePlayXml(t, { 'renderer.opengl.resfactor': '2' }, { 'renderer.opengl.resfactor': 'integer' });
  assert.ok(o.includes('Name="renderer.opengl.resfactor" Type="integer" Value="2" />'), o);
  assert.ok(o.includes('Name="ui.lastuseddir" Type="string" Value="C:\\Games" />'), o);
  // missing preference is inserted before </Config>, unknown names untouched
  const o2 = mergePlayXml(t, { 'renderer.presentationmode': '1' }, { 'renderer.presentationmode': 'integer' });
  assert.ok(o2.includes('<Preference Name="renderer.presentationmode" Type="integer" Value="1" />\n</Config>'), o2);
  assert.ok(o2.includes('Value="1" />\n  <Preference Name="ui.lastuseddir"'), o2);
  // empty text (a seed) becomes a minimal well-formed document
  const o3 = mergePlayXml('', { 'renderer.opengl.resfactor': '2' }, { 'renderer.opengl.resfactor': 'integer' });
  assert.ok(o3.startsWith('<?xml version="1.0" encoding="utf-8"?>\n<Config>'), o3);
  assert.ok(o3.includes('Value="2" />\n</Config>'), o3);
});
test('applyProfile edits desmume.ini [3D] next to the exe and xenia TOML both axes', () => {
  const d = tmp(); const exe = path.join(d, 'DeSmuME.exe'); fs.writeFileSync(exe, 'x');
  fs.writeFileSync(path.join(d, 'desmume.ini'), '[3D]\nRenderer=2\nPrescaleHD=1\n[Video]\nWindow Size=0\n');
  const r = applyProfile('desmume', exe, { profile: 'quality', multiplier: 4 });
  assert.ok(r.ok && r.changed, JSON.stringify(r));
  const out = fs.readFileSync(path.join(d, 'desmume.ini'), 'utf8');
  assert.ok(out.includes('[3D]\nRenderer = 1\nPrescaleHD = 4'), out);
  assert.ok(out.includes('[Video]\nWindow Size=0'), out);
  const d2 = tmp(); const exe2 = path.join(d2, 'xenia.exe'); fs.writeFileSync(exe2, 'x');
  fs.writeFileSync(path.join(d2, 'xenia.config.toml'), '[GPU]\ndraw_resolution_scale_x = 1\ndraw_resolution_scale_y = 1\nvsync = true\n');
  const r2 = applyProfile('xenia', exe2, { profile: 'balanced', multiplier: 2 });
  assert.ok(r2.ok && r2.changed, JSON.stringify(r2));
  const out2 = fs.readFileSync(path.join(d2, 'xenia.config.toml'), 'utf8');
  assert.ok(out2.includes('draw_resolution_scale_x = 2'), out2);
  assert.ok(out2.includes('draw_resolution_scale_y = 2'), out2);
  assert.ok(out2.includes('vsync = true'), out2);
});
test('applyProfile finds and seeds Play! config.xml under Documents\\Play Data Files', () => {
  const home = tmp(); const docs = path.join(home, 'Documents', 'Play Data Files');
  fs.mkdirSync(docs, { recursive: true });
  fs.writeFileSync(path.join(docs, 'config.xml'), '<?xml version="1.0" encoding="utf-8"?>\n<Config>\n  <Preference Name="renderer.opengl.resfactor" Type="integer" Value="1" />\n</Config>');
  const d = tmp(); const exe = path.join(d, 'Play-x86-64.exe'); fs.writeFileSync(exe, 'x');
  const orig = os.homedir; os.homedir = () => home;
  try {
    const r = applyProfile('play', exe, { profile: 'quality', multiplier: 2 });
    assert.ok(r.ok && r.changed, JSON.stringify(r));
    const out = fs.readFileSync(path.join(docs, 'config.xml'), 'utf8');
    assert.ok(out.includes('Value="2"'), out);
    // fresh install: seed creates the folder + a minimal document
    const home2 = tmp();
    os.homedir = () => home2;
    const r2 = applyProfile('play', exe, { profile: 'quality', multiplier: 2 }, { seed: true });
    assert.ok(r2.ok && r2.seeded, JSON.stringify(r2));
    const seeded = fs.readFileSync(path.join(home2, 'Documents', 'Play Data Files', 'config.xml'), 'utf8');
    assert.ok(seeded.includes('Name="renderer.opengl.resfactor" Type="integer" Value="2"'), seeded);
  } finally { os.homedir = orig; }
});
test('seeded PPSSPP config includes the widescreen display keys on first launch', () => {
  const d = tmp(); const exe = path.join(d, 'PPSSPPWindows64.exe'); fs.writeFileSync(exe, 'x');
  const r = applyProfile('ppsspp', exe, { profile: 'quality', multiplier: 5, display: { mode: 'widescreen', fullscreen: 'on' } }, { seed: true });
  assert.ok(r.ok && r.seeded, JSON.stringify(r));
  const txt = fs.readFileSync(path.join(d, 'memstick', 'PSP', 'SYSTEM', 'ppsspp.ini'), 'utf8');
  for (const line of ['DisplayAspectRatio = 1.007407', 'DisplayStretch = false', 'DisplayIntegerScale = false', 'VerticalSync = true', 'FullScreen = true']) {
    assert.ok(txt.includes(line), line + '\n' + txt);
  }
});

test('per-game graphics override wins over the emulator profile at launch merge', () => {
  // The launcher merges: Object.assign({}, gs[emu] || {}, perGame || {}, { display })
  // (main/launcher.js). Mirror the merge to lock its semantics: per-game keys win,
  // display stays global, missing per-game keys fall back to the emulator profile.
  const gs = { pcsx2: { profile: 'quality', multiplier: 4 }, display: { mode: 'wide' } };
  const pg = { profile: 'performance' };
  const choice = Object.assign({}, gs.pcsx2 || {}, pg || {}, { display: Object.assign({}, gs.display || {}, { fullscreen: 'on' }) });
  assert.equal(choice.profile, 'performance', 'per-game profile wins');
  assert.equal(choice.multiplier, 4, 'emulator multiplier falls through');
  assert.equal(choice.display.fullscreen, 'on', 'display stays global');
  const noPg = Object.assign({}, gs.pcsx2 || {}, undefined || {}, { display: Object.assign({}, gs.display || {}) });
  assert.equal(noPg.profile, 'quality', 'no per-game entry: emulator profile untouched');
});
