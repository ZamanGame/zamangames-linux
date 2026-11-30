// RetroArch graphics profiles: frontend keys land in retroarch.cfg, the per-core
// resolution multiplier lands in retroarch-core-options.cfg - both cited keys only.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const G = require('../src/graphics');
const ga = require('../main/graphics-apply');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'zg-ragfx-'));

test('build: frontend keys + per-core options file, cited value formats', () => {
  const r = G.build('retroarch', 'balanced', 4, 'on', { mode: 'widescreen', fullscreen: 'on' }, null, 'mednafen_psx_hw_libretro.dll');
  assert.equal(r.keys.video_smooth, 'true');
  assert.equal(r.keys.video_fullscreen, 'true');
  assert.deepEqual(r.extraFiles, [{ file: 'retroarch-core-options.cfg', keys: { beetle_psx_hw_internal_resolution: '4x', beetle_psx_hw_depth: '32bpp', beetle_psx_hw_adaptive_smoothing: 'enabled' } }]);
  assert.equal(r.multiplierApplied, 4);
  // clamps to the documented values: 3 -> 2x for Beetle, native below 1
  assert.equal(G.build('retroarch', 'balanced', 3, null, null, null, 'mednafen_psx_hw_libretro.dll').extraFiles[0].keys.beetle_psx_hw_internal_resolution, '2x');
  // RPCS3: the mode owns the resolution (G2's ladder: 100%/100%/200%), never the
  // multiplier carried in from lighter cores - whatever multiplier arrives.
  assert.equal(G.build('retroarch', 'balanced', 3, null, null, null, 'rpcs3_libretro.dll').extraFiles[0].keys.rpcs3_resolution_scale, '100% (Native)');
  assert.equal(G.build('retroarch', 'quality', 40, null, null, null, 'rpcs3_libretro.dll').extraFiles[0].keys.rpcs3_resolution_scale, '200%');
  assert.equal(G.build('retroarch', 'performance', 8, null, null, null, 'rpcs3_libretro.dll').extraFiles[0].keys.rpcs3_resolution_scale, '100% (Native)');
  assert.equal(G.build('retroarch', 'balanced', 2, null, null, null, 'ppsspp_libretro.dll').extraFiles[0].keys.ppsspp_internal_resolution, '960x544');
  assert.equal(G.build('retroarch', 'balanced', 2, null, null, null, 'azahar_libretro.dll').extraFiles[0].keys.citra_resolution_factor, '2x (800x480)');
  // a core without a cited option keeps native and says so
  const none = G.build('retroarch', 'balanced', 4, null, null, null, 'genesis_plus_gx_libretro.dll');
  assert.equal(none.extraFiles, null);
  assert.ok(none.notes[0].includes('genesis'));
});

test('effectiveProfile: per-core auto caps keep PS3 native on an iGPU; manual wins', () => {
  const st = { hwProfile: 'mid', graphics: {}, graphicsPerGame: {} };
  assert.equal(G.effectiveProfile('retroarch', 'g', st, { core: 'rpcs3_libretro.dll' }).multiplier, 1);
  assert.equal(G.effectiveProfile('retroarch', 'g', st, { core: 'mednafen_psx_hw_libretro.dll' }).multiplier, 4); // PS1 is light: mid defaults to 4x
  assert.equal(G.effectiveProfile('retroarch', 'g', { hwProfile: 'high', graphics: {}, graphicsPerGame: {} }, { core: 'mednafen_psx_hw_libretro.dll' }).multiplier, 8); // high tier: 8x
  const manual = { hwProfile: 'mid', graphics: {}, graphicsPerGame: { g: { multiplier: 8 } } };
  assert.equal(G.effectiveProfile('retroarch', 'g', manual, { core: 'rpcs3_libretro.dll' }).multiplier, 8);
});

test('rpcs3 quality ladder: each mode writes its official core options', () => {
  const keys = (p, m) => G.build('retroarch', p, m, null, null, null, 'rpcs3_libretro.dll').extraFiles[0].keys;
  const perf = keys('performance', 1);
  assert.equal(perf.rpcs3_shader_quality, 'Low');
  assert.equal(perf.rpcs3_msaa, 'OFF');
  assert.equal(perf.rpcs3_zcull_accuracy, 'Relaxed (Fastest)');
  assert.equal(perf.rpcs3_resolution_scale, '100% (Native)'); // native on ضعيفة too: PS3 is CPU-bound
  const bal = keys('balanced', 1);
  assert.equal(bal.rpcs3_shader_quality, 'High');
  assert.equal(bal.rpcs3_anisotropic_filter, 'Auto');
  assert.equal(bal.rpcs3_zcull_accuracy, 'Precise (Default)');
  const qual = keys('quality', 2);
  assert.equal(qual.rpcs3_shader_quality, 'High');
  assert.equal(qual.rpcs3_anisotropic_filter, '16x');
  assert.equal(qual.rpcs3_msaa, 'Auto');
  assert.equal(qual.rpcs3_resolution_scale, '200%');
  // every emitted value is a label from the official option list (docs.libretro.com/library/rpcs3/)
  const legal = {
    rpcs3_shader_quality: ['Low', 'High', 'Ultra'],
    rpcs3_anisotropic_filter: ['Auto', '2x', '4x', '8x', '16x'],
    rpcs3_msaa: ['Auto', 'OFF'],
    rpcs3_zcull_accuracy: ['Precise (Default)', 'Approximate', 'Relaxed (Fastest)'],
  };
  for (const p of ['performance', 'balanced', 'quality']) {
    const ks = keys(p, 1);
    for (const [k, vals] of Object.entries(legal)) assert.ok(vals.includes(ks[k]), p + ' ' + k + '=' + ks[k]);
  }
});

test('effectiveProfile: auto tier picks the PS3 mode (strong PC -> quality ladder), manual wins', () => {
  const mk = (tier) => ({ hwProfile: tier, graphics: {}, graphicsPerGame: {} });
  const hi = G.effectiveProfile('retroarch', 'g', mk('high'), { core: 'rpcs3_libretro.dll' });
  assert.equal(hi.profile, 'quality'); assert.equal(hi.multiplier, 2);
  const mid = G.effectiveProfile('retroarch', 'g', mk('mid'), { core: 'rpcs3_libretro.dll' });
  assert.equal(mid.profile, 'balanced'); assert.equal(mid.multiplier, 1);
  const low = G.effectiveProfile('retroarch', 'g', mk('low'), { core: 'rpcs3_libretro.dll' });
  assert.equal(low.profile, 'performance'); assert.equal(low.multiplier, 1);
  // a manual per-game profile and a user-tuned emulator profile both beat the auto override
  const manual = { hwProfile: 'high', graphics: {}, graphicsPerGame: { g: { profile: 'performance' } } };
  assert.equal(G.effectiveProfile('retroarch', 'g', manual, { core: 'rpcs3_libretro.dll' }).profile, 'performance');
  const userEmu = { hwProfile: 'high', graphics: { retroarch: { profile: 'performance', multiplier: 1, custom: true } }, graphicsPerGame: {} };
  assert.equal(G.effectiveProfile('retroarch', 'g', userEmu, { core: 'rpcs3_libretro.dll' }).profile, 'performance');
});

test('applyProfile writes retroarch.cfg and retroarch-core-options.cfg side by side', () => {
  const d = tmp();
  const exe = path.join(d, 'retroarch.exe'); fs.writeFileSync(exe, 'x');
  fs.writeFileSync(path.join(d, 'retroarch.cfg'), 'video_smooth = "false"\nvideo_vsync = "false"\n');
  const r = ga.applyProfile('retroarch', exe, { profile: 'balanced', multiplier: 4, smooth: 'on', core: 'mednafen_psx_hw_libretro.dll', display: { mode: 'widescreen', fullscreen: 'on' } }, { seed: true });
  assert.equal(r.ok, true, JSON.stringify(r));
  const cfg = fs.readFileSync(path.join(d, 'retroarch.cfg'), 'utf8');
  assert.match(cfg, /video_smooth = "true"/);      // explicit smoothing choice
  assert.match(cfg, /video_vsync = "true"/);       // widescreen display semantics
  assert.match(cfg, /aspect_ratio_index = "1"/);   // 16:9, cited enum index
  assert.match(cfg, /video_fullscreen = "true"/);  // merged display switch
  const opts = fs.readFileSync(path.join(d, 'retroarch-core-options.cfg'), 'utf8');
  assert.match(opts, /beetle_psx_hw_internal_resolution = "4x"/);
  // one-time backups for both files
  assert.ok(fs.existsSync(path.join(d, 'retroarch.cfg.zgbak')));
  assert.ok(!fs.existsSync(path.join(d, 'retroarch-core-options.cfg.zgbak')), 'no backup for a file that did not exist');
});

test('seeding a fresh retroarch.cfg writes only the profile keys', () => {
  const d = tmp();
  const exe = path.join(d, 'retroarch.exe'); fs.writeFileSync(exe, 'x');
  const r = ga.applyProfile('retroarch', exe, { profile: 'performance', core: 'flycast_libretro.dll', multiplier: 2 }, { seed: true });
  assert.equal(r.ok, true); assert.equal(r.seeded, true);
  const cfg = fs.readFileSync(path.join(d, 'retroarch.cfg'), 'utf8');
  assert.match(cfg, /video_smooth = "false"/);     // performance profile owns the filter
  assert.ok(fs.readFileSync(path.join(d, 'retroarch-core-options.cfg'), 'utf8').includes('flycast_internal_resolution = "1280x960"'));
});
