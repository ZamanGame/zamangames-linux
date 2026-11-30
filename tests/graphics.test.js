// Run: npm test   (plain node, no Electron needed; src/graphics.js is a pure CommonJS module)
const test = require('node:test');
const assert = require('node:assert');
const gfx = require('../src/graphics');

test('covers exactly the thirteen emulators the launcher ships', () => {
  assert.deepStrictEqual(gfx.listEmulators().sort(),
    ['azahar', 'desmume', 'duckstation', 'eden', 'flycast', 'melonds', 'mgba', 'pcsx2', 'play', 'ppsspp', 'retroarch', 'rpcs3', 'xenia']);
  assert.deepStrictEqual(gfx.PROFILES, ['performance', 'balanced', 'quality']);
});

test('every emulator entry cites at least one source URL', () => {
  for (const id of gfx.listEmulators()) {
    const e = gfx.getEmulator(id);
    assert.ok(Array.isArray(e.sources) && e.sources.length > 0, id + ' has no sources');
    for (const s of e.sources) assert.ok(/^https:\/\//.test(s), id + ' bad source: ' + s);
  }
});

test('duckstation: settings.ini [GPU] ResolutionScale, clamped to 1..32', () => {
  const r = gfx.build('duckstation', 'balanced', 2);
  assert.strictEqual(r.file, 'settings.ini');
  assert.strictEqual(r.section, 'GPU');
  assert.deepStrictEqual(r.keys, { ResolutionScale: '2' });
  assert.strictEqual(gfx.build('duckstation', 'quality', 5).keys.ResolutionScale, '5');
  assert.strictEqual(gfx.build('duckstation', 'quality', 99).keys.ResolutionScale, '32');
  assert.strictEqual(gfx.build('duckstation', 'performance').keys.ResolutionScale, '1');
});

test('pcsx2: PCSX2.ini [EmuCore/GS] upscale_multiplier, float, min 1', () => {
  const r = gfx.build('pcsx2', 'balanced', 2);
  assert.strictEqual(r.file, 'PCSX2.ini');
  assert.strictEqual(r.section, 'EmuCore/GS');
  assert.strictEqual(r.keys.upscale_multiplier, '2');
  assert.strictEqual(gfx.build('pcsx2', 'quality', 1.5).keys.upscale_multiplier, '1.5');
  assert.strictEqual(gfx.build('pcsx2', 'performance', 0.5).keys.upscale_multiplier, '1');
});

test('ppsspp: ppsspp.ini [Graphics] InternalResolution, 0..10 (0 = Auto)', () => {
  const r = gfx.build('ppsspp', 'balanced', 2);
  assert.strictEqual(r.file, 'ppsspp.ini');
  assert.strictEqual(r.section, 'Graphics');
  assert.deepStrictEqual(r.keys, { InternalResolution: '2' });
  assert.strictEqual(gfx.build('ppsspp', 'quality', 12).keys.InternalResolution, '10');
  assert.strictEqual(gfx.build('ppsspp', 'performance', 0).keys.InternalResolution, '1', 'profile default used when multiplier is 0');
});

test('eden: qt-config.ini [Renderer] resolution_setup snaps to enum steps', () => {
  const r = gfx.build('eden', 'balanced', 2); // 2x -> Res2X -> 6
  assert.strictEqual(r.file, 'qt-config.ini');
  assert.strictEqual(r.section, 'Renderer');
  assert.deepStrictEqual(r.keys, { resolution_setup: '6' });
  assert.strictEqual(gfx.build('eden', 'performance').keys.resolution_setup, '3'); // 1x
  assert.strictEqual(gfx.build('eden', 'quality').keys.resolution_setup, '8'); // 4x
  assert.strictEqual(gfx.build('eden', 'quality', 1.5).keys.resolution_setup, '5');
  assert.strictEqual(gfx.build('eden', 'quality', 2.3).keys.resolution_setup, '6', 'nearest step');
  assert.strictEqual(gfx.build('eden', 'quality', 16).keys.resolution_setup, '12', 'snapped to max 8x');
});

test('mgba: qt.ini root key videoScale, min 1', () => {
  const r = gfx.build('mgba', 'balanced', 2);
  assert.strictEqual(r.file, 'qt.ini');
  assert.strictEqual(r.section, null);
  assert.deepStrictEqual(r.keys, { videoScale: '2' });
  assert.strictEqual(gfx.build('mgba', 'performance', 0.2).keys.videoScale, '1');
});

test('rpcs3: config.yml Video "Resolution Scale" percent, 25..800', () => {
  const r = gfx.build('rpcs3', 'balanced', 2);
  assert.strictEqual(r.format, 'yaml');
  assert.strictEqual(r.file, 'config.yml');
  assert.strictEqual(r.section, 'Video');
  assert.deepStrictEqual(r.keys, { 'Shader Mode': 'Async Recompiler (multi-threaded)', 'Resolution Scale': '200' });
  assert.strictEqual(gfx.build('rpcs3', 'quality', 9).keys['Resolution Scale'], '800');
  assert.strictEqual(gfx.build('rpcs3', 'performance', 0.1).keys['Resolution Scale'], '25');
});

test('retroarch: no global resolution key, video_smooth per profile, multiplier lands on the core', () => {
  const r = gfx.build('retroarch', 'performance', 4);
  assert.strictEqual(r.file, 'retroarch.cfg');
  assert.deepStrictEqual(r.keys, { video_smooth: 'false' });
  assert.strictEqual(r.multiplierApplied, null); // no core named: nothing to scale
  assert.strictEqual(r.extraFiles, null);
  assert.deepStrictEqual(gfx.build('retroarch', 'quality').keys, { video_smooth: 'true' });
  const c = gfx.build('retroarch', 'performance', 4, null, null, null, 'mednafen_psx_hw_libretro.dll');
  assert.strictEqual(c.multiplierApplied, 4);
  assert.deepStrictEqual(c.extraFiles, [{ file: 'retroarch-core-options.cfg', keys: { beetle_psx_hw_internal_resolution: '4x' } }]);
  // balanced/quality add the cited PS1 quality extras (32bpp depth, adaptive smoothing)
  const cq = gfx.build('retroarch', 'balanced', 8, null, null, null, 'mednafen_psx_hw_libretro.dll');
  assert.deepStrictEqual(cq.extraFiles, [{ file: 'retroarch-core-options.cfg', keys: {
    beetle_psx_hw_internal_resolution: '8x', beetle_psx_hw_depth: '32bpp', beetle_psx_hw_adaptive_smoothing: 'enabled' } }]);
  // DS (melonDS core): the GL renderer must be on for the resolution option to count (cited in libretro/melonDS).
  const u = gfx.build('retroarch', 'balanced', 4, null, null, null, 'melonds_libretro.dll');
  assert.deepStrictEqual(u.extraFiles, [{ file: 'retroarch-core-options.cfg', keys: { melonds_opengl_resolution: '4x native (1024x768)', melonds_opengl_renderer: 'enabled' } }]);
  assert.deepStrictEqual(gfx.build('retroarch', 'performance', 1, null, null, null, 'melonds_libretro.dll').extraFiles[0].keys,
    { melonds_opengl_resolution: '1x native (256x192)', melonds_opengl_renderer: 'disabled' });
  // PS2 (LRPS2 core): 1x/2x/4x/8x only, values as the core lists them.
  const v = (m) => gfx.build('retroarch', 'balanced', m, null, null, null, 'pcsx2_libretro.dll').extraFiles[0].keys.pcsx2_upscale_multiplier;
  assert.deepStrictEqual([v(1), v(2), v(3), v(4), v(8), v(16)], ['1x (Native)', '2x', '2x', '4x', '8x', '8x']);
  // value formats the docs list for 3DS and Xbox 360 at the lowest steps
  assert.strictEqual(gfx.build('retroarch', 'balanced', 1, null, null, null, 'azahar_libretro.dll').extraFiles[0].keys.citra_resolution_factor, '1x (Native 400x240)');
  assert.strictEqual(gfx.build('retroarch', 'balanced', 2, null, null, null, 'xenia_edge_libretro.dll').extraFiles[0].keys.xenia_draw_resolution_scale, '2x (1440p)');
});

test('melonds: melonDS.toml [3D.GL] ScaleFactor 1..16 plus [3D] Renderer per profile', () => {
  const r = gfx.build('melonds', 'quality', 4);
  assert.strictEqual(r.file, 'melonDS.toml');
  assert.strictEqual(r.format, 'toml');
  assert.strictEqual(r.section, '3D.GL');
  assert.deepStrictEqual(r.keys, { ScaleFactor: '4' });
  assert.deepStrictEqual(r.extraSections, { '3D': { Renderer: '1' } });
  assert.strictEqual(gfx.build('melonds', 'quality', 99).keys.ScaleFactor, '16');
  assert.strictEqual(gfx.build('melonds', 'performance').keys.ScaleFactor, '1');
  assert.deepStrictEqual(gfx.build('melonds', 'performance').extraSections, { '3D': { Renderer: '0' } });
  assert.strictEqual(gfx.serialize(r), '[3D.GL]\nScaleFactor = 4\n[3D]\nRenderer = 1');
});

test('azahar: qt-config.ini [Renderer] resolution_factor, 1..18', () => {
  const r = gfx.build('azahar', 'balanced', 2);
  assert.strictEqual(r.file, 'qt-config.ini');
  assert.strictEqual(r.section, 'Renderer');
  assert.deepStrictEqual(r.keys, { resolution_factor: '2' });
  assert.strictEqual(gfx.build('azahar', 'quality', 99).keys.resolution_factor, '18');
  assert.strictEqual(gfx.build('azahar', 'performance').keys.resolution_factor, '1');
});

test('flycast: emu.cfg [config] rend.Resolution in 480px steps plus PerStripSorting', () => {
  const r = gfx.build('flycast', 'balanced', 2);
  assert.strictEqual(r.file, 'emu.cfg');
  assert.strictEqual(r.section, 'config');
  assert.deepStrictEqual(r.keys, { 'rend.PerStripSorting': 'false', 'rend.Resolution': '960' });
  assert.strictEqual(gfx.build('flycast', 'quality').keys['rend.Resolution'], '1920');
  assert.strictEqual(gfx.build('flycast', 'quality', 99).keys['rend.Resolution'], '1920', 'clamped to 4x');
  assert.strictEqual(gfx.build('flycast', 'performance').keys['rend.PerStripSorting'], 'true');
});

test('xenia: xenia.config.toml [GPU] draw_resolution_scale_x+y together, 1..3', () => {
  const r = gfx.build('xenia', 'balanced', 2);
  assert.strictEqual(r.file, 'xenia.config.toml');
  assert.strictEqual(r.format, 'toml');
  assert.strictEqual(r.section, 'GPU');
  assert.deepStrictEqual(r.keys, { draw_resolution_scale_x: '2', draw_resolution_scale_y: '2' });
  assert.strictEqual(gfx.build('xenia', 'quality', 99).keys.draw_resolution_scale_x, '3');
  assert.strictEqual(gfx.build('xenia', 'performance').keys.draw_resolution_scale_y, '1');
  assert.strictEqual(gfx.serialize(r), '[GPU]\ndraw_resolution_scale_x = 2\ndraw_resolution_scale_y = 2');
  // TV mode writes the verified vsync key (DEFINE_bool in gpu_flags.cc)
  assert.strictEqual(gfx.build('xenia', 'balanced', 2, undefined, 'widescreen').keys.vsync, 'true');
});

test('desmume: desmume.ini [3D] Renderer per profile + PrescaleHD 1..16', () => {
  const r = gfx.build('desmume', 'balanced', 2);
  assert.strictEqual(r.file, 'desmume.ini');
  assert.strictEqual(r.section, '3D');
  assert.deepStrictEqual(r.keys, { Renderer: '1', PrescaleHD: '2' }); // OpenGL 3.2 at 2x
  assert.deepStrictEqual(gfx.build('desmume', 'performance').keys, { Renderer: '2', PrescaleHD: '1' }); // SoftRasterizer native
  assert.strictEqual(gfx.build('desmume', 'quality', 99).keys.PrescaleHD, '16');
  assert.strictEqual(gfx.serialize(r), '[3D]\nRenderer = 1\nPrescaleHD = 2');
});

test('play: config.xml renderer.opengl.resfactor 1..2, Documents path and XML type carried', () => {
  const r = gfx.build('play', 'quality', 2);
  assert.strictEqual(r.file, 'config.xml');
  assert.strictEqual(r.format, 'playxml');
  assert.strictEqual(r.documentsSubdir, 'Play Data Files');
  assert.deepStrictEqual(r.keys, { 'renderer.opengl.resfactor': '2' });
  assert.strictEqual(gfx.build('play', 'quality', 99).keys['renderer.opengl.resfactor'], '2', 'capped at the documented 2x mode');
  assert.strictEqual(gfx.build('play', 'performance').keys['renderer.opengl.resfactor'], '1');
  assert.strictEqual(gfx.serialize(r),
    '<?xml version="1.0" encoding="utf-8"?>\n<Config>\n  <Preference Name="renderer.opengl.resfactor" Type="integer" Value="2" />\n</Config>');
});

test('invalid emulator or profile throws', () => {
  assert.throws(() => gfx.build('snes9x', 'balanced', 2), /unknown emulator/);
  assert.throws(() => gfx.build('duckstation', 'ultra'), /unknown profile/);
});

test('serialize renders ini, cfg and yaml previews', () => {
  assert.strictEqual(gfx.serialize(gfx.build('duckstation', 'balanced', 2)), '[GPU]\nResolutionScale = 2');
  assert.strictEqual(gfx.serialize(gfx.build('mgba', 'balanced', 2)), 'videoScale = 2');
  assert.strictEqual(gfx.serialize(gfx.build('rpcs3', 'balanced', 2)),
    'Video:\n  Shader Mode: Async Recompiler (multi-threaded)\n  Resolution Scale: 200\nCore:\n  PPU Decoder: Recompiler (LLVM)\n  LLVM Precompilation: true');
});

test('display modes are cited, separate from the quality profile', () => {
  assert.deepStrictEqual(gfx.DISPLAY_MODES, ['default', 'widescreen', 'pixelPerfect', 'stretch']);
  assert.equal(gfx.DISPLAY_MODE_DEFAULT, 'widescreen');
  assert.deepStrictEqual(gfx.displaySemantics('widescreen'), { aspect: '16:9', integer: 'off', fullscreen: 'on', vsync: 'on' });
  // No display argument and the explicit "default" mode must not touch display keys.
  for (const d of [undefined, 'default', { mode: 'default' }]) {
    assert.deepStrictEqual(gfx.build('duckstation', 'quality', 4, undefined, d).keys, { ResolutionScale: '4' });
    assert.deepStrictEqual(gfx.build('xenia', 'balanced', 2, undefined, d).keys, { draw_resolution_scale_x: '2', draw_resolution_scale_y: '2' });
  }
});

test('widescreen / 4K mode writes aspect, scaling, VSync and fullscreen keys', () => {
  const ds = gfx.build('duckstation', 'quality', 4, undefined, 'widescreen');
  // WidescreenHack joins [GPU] (duckstation's main section) so 16:9 renders true widescreen.
  assert.deepStrictEqual(ds.keys, { ResolutionScale: '4', WidescreenHack: 'true' });
  // DuckStation's display keys live in [Display], not the [GPU] section.
  assert.deepStrictEqual(ds.extraSections, { Display: { AspectRatio: '16:9', Scaling: 'Nearest', VSync: 'true' } });
  const ra = gfx.build('retroarch', 'balanced', undefined, undefined, 'widescreen');
  assert.deepStrictEqual(ra.keys, { video_smooth: 'true', aspect_ratio_index: '1', video_scale_integer: 'false', video_vsync: 'true', video_fullscreen: 'true' });
  const eden = gfx.build('eden', 'balanced', 2, undefined, 'widescreen');
  assert.deepStrictEqual(eden.keys, { resolution_setup: '6', aspect_ratio: 'R16_9', use_vsync: 'true', fullscreen_mode: 'Borderless' });
  const rpcs3 = gfx.build('rpcs3', 'balanced', 2, undefined, 'widescreen');
  assert.deepStrictEqual(rpcs3.keys, {
    'Shader Mode': 'Async Recompiler (multi-threaded)',
    'Resolution Scale': '200', 'Aspect ratio': '16:9', 'Stretch To Display Area': 'false', 'VSync Mode': 'Full',
  });
  assert.deepStrictEqual(rpcs3.extraSections, {
    Core: { 'PPU Decoder': 'Recompiler (LLVM)', 'LLVM Precompilation': 'true' },
    Miscellaneous: { 'Start games in fullscreen mode': 'true' },
  });
  assert.match(gfx.serialize(rpcs3), /Miscellaneous:\n  Start games in fullscreen mode: true/);
});

test('pixel-perfect and stretch modes use integer scaling and stretch keys', () => {
  const pixel = gfx.build('duckstation', 'quality', 4, undefined, 'pixelPerfect');
  assert.equal(pixel.extraSections.Display.AspectRatio, 'Auto (Game Native)');
  assert.equal(pixel.extraSections.Display.Scaling, 'NearestInteger');
  const stretch = gfx.build('flycast', 'balanced', 2, undefined, 'stretch');
  assert.equal(stretch.keys['rend.WideScreen'], 'true');
  assert.equal(stretch.keys['rend.SuperWideScreen'], 'true');
  assert.equal(stretch.keys['rend.IntegerScale'], 'false');
  assert.equal(stretch.extraSections.window.fullscreen, 'true');
  const melon = gfx.build('melonds', 'quality', 4, undefined, 'widescreen');
  assert.equal(melon.extraSections.Window0.ScreenAspectTop, '1');
  assert.equal(melon.extraSections.Window0.ScreenAspectBot, '1');
  assert.equal(melon.extraSections.Window0.IntegerScaling, 'false');
  assert.equal(melon.extraSections.Screen.VSync, 'true');
});

test('explicit display fields override the mode, and smoothing stays separate', () => {
  const r = gfx.build('ppsspp', 'quality', 5, 'off', { mode: 'widescreen', aspect: '4:3', integer: 'on', fullscreen: 'off' });
  assert.equal(r.keys.DisplayAspectRatio, '0.755556');
  assert.equal(r.keys.DisplayStretch, 'false');
  assert.equal(r.keys.DisplayIntegerScale, 'true');
  assert.equal(r.keys.FullScreen, 'false');
  assert.equal(r.keys.VerticalSync, 'true'); // inherited from widescreen
  assert.equal(r.keys.BufferFiltering, '2'); // explicit smoothing override
  assert.equal(r.keys.TextureFiltering, '2');
});

test('clarity levels: HD / Balanced / SD pick the table, at most one step above the hardware', () => {
  assert.deepStrictEqual(gfx.CLARITY_LEVELS, ['hd', 'balanced', 'sd']);
  assert.strictEqual(gfx.levelForTier('high'), 'hd');
  assert.strictEqual(gfx.levelForTier('mid'), 'balanced');
  assert.strictEqual(gfx.levelForTier('low'), 'sd');
  // no choice yet: the level matches the machine
  assert.strictEqual(gfx.clarityOf({ hwProfile: 'mid' }), 'balanced');
  assert.strictEqual(gfx.clarityOf({}), 'hd');
  assert.strictEqual(gfx.clarityOf({ hwProfile: 'low', clarity: 'bogus' }), 'sd');
  // one step above at most
  assert.strictEqual(gfx.effectiveTier('hd', 'high'), 'high');
  assert.strictEqual(gfx.effectiveTier('hd', 'mid'), 'high');
  assert.strictEqual(gfx.effectiveTier('hd', 'low'), 'mid');
  assert.strictEqual(gfx.effectiveTier('balanced', 'low'), 'mid');
  assert.strictEqual(gfx.effectiveTier('sd', 'high'), 'low');
});

test('clarity levels change the automatic multiplier per system on the same machine', () => {
  const mult = (clarity, hw, core) => gfx.effectiveProfile('retroarch', 'g', { hwProfile: hw, clarity }, { core }).multiplier;
  // desktop (high): PS1 8x / 4x / 1x, PS2 4x / 2x / 1x, PSP 4x / 2x / 1x
  assert.deepStrictEqual(['hd', 'balanced', 'sd'].map((c) => mult(c, 'high', 'mednafen_psx_hw_libretro.dll')), [8, 4, 1]);
  assert.deepStrictEqual(['hd', 'balanced', 'sd'].map((c) => mult(c, 'high', 'pcsx2_libretro.dll')), [4, 2, 1]);
  assert.deepStrictEqual(['hd', 'balanced', 'sd'].map((c) => mult(c, 'high', 'ppsspp_libretro.dll')), [4, 2, 1]);
  // iGPU laptop: HD reaches the strong table, balanced stays at mid, nothing above the strong caps
  assert.deepStrictEqual(['hd', 'balanced', 'sd'].map((c) => mult(c, 'mid', 'pcsx2_libretro.dll')), [4, 2, 1]);
  // weak machine: HD tops out at the mid table (PS2 2x), never the strong one
  assert.deepStrictEqual(['hd', 'balanced', 'sd'].map((c) => mult(c, 'low', 'pcsx2_libretro.dll')), [2, 2, 1]);
  assert.strictEqual(gfx.effectiveProfile('retroarch', 'g', { hwProfile: 'low', clarity: 'hd' }, { core: 'rpcs3_libretro.dll' }).profile, 'balanced');
  // a manual per-game multiplier still wins over the level
  assert.strictEqual(gfx.effectiveProfile('retroarch', 'g', { hwProfile: 'high', clarity: 'sd', graphicsPerGame: { g: { multiplier: 3 } } }, { core: 'pcsx2_libretro.dll' }).multiplier, 3);
});
