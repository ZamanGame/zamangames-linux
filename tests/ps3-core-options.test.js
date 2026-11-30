const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { ensurePs3CoreOptions, PS3_CORE_OPTIONS } = require('../main/emulators');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ps3opt-'));
const exeIn = (dir) => { const exe = path.join(dir, 'retroarch.exe'); fs.writeFileSync(exe, 'x'); fs.writeFileSync(path.join(dir, 'retroarch.cfg'), ''); return exe; };
const readOpts = (dir) => fs.readFileSync(path.join(dir, 'retroarch-core-options.cfg'), 'utf8');

test('writes every tuned rpcs3 core option into a fresh retroarch-core-options.cfg', () => {
  const dir = tmp(); const exe = exeIn(dir);
  assert.equal(ensurePs3CoreOptions(exe, { env: {} }), true);
  const txt = readOpts(dir);
  for (const [k, tuned] of PS3_CORE_OPTIONS) assert.ok(txt.includes(k + ' = "' + tuned + '"'), k);
});

test('upgrades keys still at the core default, keeps values he changed himself', () => {
  const dir = tmp(); const exe = exeIn(dir);
  fs.writeFileSync(path.join(dir, 'retroarch-core-options.cfg'),
    'rpcs3_shader_mode = "Async (Recommended)"\nrpcs3_multithreaded_rsx = "OFF"\nrpcs3_llvm_threads = "4"\n');
  ensurePs3CoreOptions(exe, { env: {} });
  const txt = readOpts(dir);
  assert.ok(txt.includes('rpcs3_shader_mode = "Async with Shader Interpreter (no stalls)"'), 'default upgraded');
  assert.ok(txt.includes('rpcs3_multithreaded_rsx = "ON"'), 'default upgraded');
  assert.ok(txt.includes('rpcs3_llvm_threads = "4"'), 'his own choice kept');
  assert.ok(txt.includes('rpcs3_use_rebar = "OFF"'), 'missing key added');
});

test('tuned values and defaults all come from the official rpcs3 core option list', () => {
  // docs.libretro.com/library/rpcs3/ lists exactly these value labels.
  const legal = {
    rpcs3_renderer: ['OpenGL', 'Vulkan', 'Null (No Video)'],
    rpcs3_shader_mode: ['Async (Recommended)', 'Async with Shader Interpreter (no stalls)', 'Async with Recompiler', 'Shader Interpreter only', 'Synchronous'],
    rpcs3_multithreaded_rsx: ['OFF', 'ON'],
    rpcs3_async_texture_streaming: ['OFF', 'ON'],
    rpcs3_llvm_precompilation: ['ON', 'OFF'],
    rpcs3_llvm_threads: ['Auto', '1', '2', '3', '4', '6', '8'],
    rpcs3_shader_compiler_threads: ['Auto', '1', '2', '3', '4', '6', '8'],
    rpcs3_spu_loop_detection: ['OFF', 'ON'],
    rpcs3_use_rebar: ['ON', 'OFF'],
    rpcs3_network_enabled: ['OFF', 'ON'],
    rpcs3_psn_status: ['OFF', 'Simulated', 'RPCN'],
  };
  for (const [k, tuned, dflt] of PS3_CORE_OPTIONS) {
    assert.ok(legal[k], k + ' is an official option');
    assert.ok(legal[k].includes(tuned), tuned + ' is a legal value for ' + k);
    assert.ok(legal[k].includes(dflt), dflt + ' is a legal value for ' + k);
  }
});

test('FPS stays game-native: nothing writes frame limit or vblank globally for the core', () => {
  // Per-title exceptions live only in ps3-config's wiki-cited KNOWN_GAME_KEYS (per-game custom
  // configs); a global rpcs3_frame_limit/rpcs3_vblank_rate write would fight the core defaults.
  const scan = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? scan(path.join(dir, e.name)) : (e.name.endsWith('.js') && !e.name.endsWith('.bundle.js') ? [path.join(dir, e.name)] : []));
  const files = [...scan(path.join(__dirname, '..', 'main')), ...scan(path.join(__dirname, '..', 'src'))];
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    assert.ok(!src.includes('rpcs3_frame_limit'), f + ' writes rpcs3_frame_limit');
    assert.ok(!src.includes('rpcs3_vblank_rate'), f + ' writes rpcs3_vblank_rate');
    assert.ok(!/input_autodetect_enable[^\n]*false/.test(src), f + ' disables RetroArch pad autodetect');
  }
});

test('the bundled RetroArch ships autoconfig profiles for Xbox and DualShock 4 pads', () => {
  const ac = path.join(__dirname, '..', 'build', 'full-emulators', 'RetroArch', 'RetroArch-Win64', 'autoconfig');
  if (!fs.existsSync(ac)) return; // emulator pack cache is not in git; verified in the build pipeline
  const xinput = fs.readdirSync(path.join(ac, 'xinput')).join('\n');
  const sdl2 = fs.readdirSync(path.join(ac, 'sdl2')).join('\n');
  assert.ok(/Xbox (One|360|Series)/.test(xinput), 'xinput Xbox profile ships');
  assert.ok(/PS4 Controller|DualShock 4/i.test(sdl2), 'sdl2 DualShock 4 profile ships');
});

test('the launcher applies the tuned options when a PS3 game boots the rpcs3 core', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'main', 'launcher.js'), 'utf8');
  const i = src.indexOf("eff.core === 'rpcs3_libretro.dll'");
  assert.ok(i > 0, 'rpcs3 core branch exists');
  assert.ok(src.slice(i, i + 600).includes('ensurePs3CoreOptions'), 'options applied in that branch');
});

test('per-game mode drives the rpcs3 ladder through the launch merge', () => {
  const G = require('../src/graphics');
  const { applyProfile } = require('../main/graphics-apply');
  const dir = tmp(); const exe = exeIn(dir);
  const st = { hwProfile: 'high', graphics: {}, graphicsPerGame: { g1: { profile: 'performance' } } };
  // g1 is pinned to ضعيفة by hand: Low shaders, MSAA off, Relaxed ZCULL, native resolution.
  const r1 = G.effectiveProfile('retroarch', 'g1', st, { core: 'rpcs3_libretro.dll' });
  assert.equal(r1.profile, 'performance'); assert.equal(r1.source, 'manual');
  const o1 = applyProfile('retroarch', exe, { profile: r1.profile, multiplier: r1.multiplier, core: 'rpcs3_libretro.dll' }, { seed: true });
  assert.ok(o1.ok);
  let txt = readOpts(dir);
  assert.ok(txt.includes('rpcs3_shader_quality = "Low"'), 'per-game performance: Low shaders');
  assert.ok(txt.includes('rpcs3_msaa = "OFF"'), 'per-game performance: MSAA off');
  assert.ok(txt.includes('rpcs3_zcull_accuracy = "Relaxed (Fastest)"'), 'per-game performance: Relaxed ZCULL');
  assert.ok(txt.includes('rpcs3_resolution_scale = "100% (Native)"'), 'per-game performance: native resolution');
  // g2 has no override: it follows the hardware auto-pick (high tier -> عالية, 200% + 16x aniso).
  const r2 = G.effectiveProfile('retroarch', 'g2', st, { core: 'rpcs3_libretro.dll' });
  assert.equal(r2.profile, 'quality'); assert.equal(r2.source, 'auto'); assert.equal(r2.multiplier, 2);
  const o2 = applyProfile('retroarch', exe, { profile: r2.profile, multiplier: r2.multiplier, core: 'rpcs3_libretro.dll' }, { seed: true });
  assert.ok(o2.ok);
  txt = readOpts(dir);
  assert.ok(txt.includes('rpcs3_shader_quality = "High"'), 'auto quality: High shaders');
  assert.ok(txt.includes('rpcs3_anisotropic_filter = "16x"'), 'auto quality: 16x aniso');
  assert.ok(txt.includes('rpcs3_resolution_scale = "200%"'), 'auto quality: 200% resolution');
});
