// tests/perf-apply.test.js - per-console performance seeding (main/perf-apply.js).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const P = require('../main/perf-apply');

function fixture(file, text) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zgperf-'));
  const exe = path.join(dir, 'emu.exe'); fs.writeFileSync(exe, '');
  const p = path.join(dir, file); fs.writeFileSync(p, text);
  return { dir, exe, cfg: p };
}

test('rpcs3 yaml: flips defaults to fast values on mid tier, backs up', () => {
  const yml = 'Core:\n  SPU loop detection: false\n  SPU Block Size: Safe\nVideo:\n  Relaxed ZCULL Sync: false\n';
  const { exe, cfg } = fixture('config.yml', yml);
  const r = P.applyPerfPresets('rpcs3', exe, { tier: 'mid' });
  const out = fs.readFileSync(cfg, 'utf8');
  assert.ok(out.includes('SPU loop detection: true'));
  assert.ok(out.includes('SPU Block Size: Mega'));
  assert.ok(out.includes('Relaxed ZCULL Sync: true'));
  assert.ok(r.results.every((x) => x.applied));
  assert.ok(fs.existsSync(cfg + '.zgbak'));
});

test('rpcs3 yaml: high tier untouched, user-tuned values untouched', () => {
  const { exe, cfg } = fixture('config.yml', 'Core:\n  SPU Block Size: Giga\n');
  const r = P.applyPerfPresets('rpcs3', exe, { tier: 'high' });
  assert.equal(r.results.length, 0, 'high tier gets no rpcs3 perf keys');
  const r2 = P.applyPerfPresets('rpcs3', exe, { tier: 'low' });
  assert.equal(fs.readFileSync(cfg, 'utf8').includes('Giga'), true, 'user choice wins');
  assert.equal(r2.results[0].applied, false);
});

test('rpcs3 yaml: absent key is not invented', () => {
  const { exe, cfg } = fixture('config.yml', 'Core:\n  PPU Decoder: Recompiler (LLVM)\n');
  P.applyPerfPresets('rpcs3', exe, { tier: 'low' });
  assert.ok(!fs.readFileSync(cfg, 'utf8').includes('SPU'), 'no partial YAML');
});

test('azahar: async shader compilation seeded when default or absent', () => {
  const { exe, cfg } = fixture('qt-config.ini', '[Renderer]\nasync_shader_compilation=false\nresolution_factor=1\n');
  P.applyPerfPresets('azahar', exe, { tier: 'high' });
  assert.ok(fs.readFileSync(cfg, 'utf8').includes('async_shader_compilation = true'));
  const { exe: exe2, cfg: cfg2 } = fixture('qt-config.ini', '[Renderer]\nresolution_factor=1\n');
  P.applyPerfPresets('azahar', exe2, { tier: 'mid' });
  assert.ok(fs.readFileSync(cfg2, 'utf8').includes('async_shader_compilation = true'), 'absent key added');
});

test('eden: use_asynchronous_shaders seeded; true (user set) untouched', () => {
  const { exe, cfg } = fixture('qt-config.ini', '[Renderer]\nuse_asynchronous_shaders = true\n');
  const r = P.applyPerfPresets('eden', exe, { tier: 'high' });
  assert.equal(r.results[0].applied, false);
  assert.equal(r.results[0].reason, 'user-tuned');
});

test('unknown emulator and missing config are quiet no-ops', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zgperf-'));
  const exe = path.join(dir, 'emu.exe'); fs.writeFileSync(exe, '');
  assert.equal(P.applyPerfPresets('mgba', exe, {}).results.length, 0);
  assert.equal(P.applyPerfPresets('eden', exe, {}).results[0].reason, 'no-config');
});

test('maxfps rpcs3 mid: aggressive keys land, revert restores exactly', () => {
  const yml = 'Core:\n  Sleep Timers Accuracy: Usleep Only\nVideo:\n  Resolution Scale: 100\n  MSAA: Auto\n  Frame limit: Auto\n  Disable ZCull Occlusion Queries: false\n';
  const { exe, cfg } = fixture('config.yml', yml);
  P.applyMaxFps('rpcs3', exe, { tier: 'mid', on: true });
  const out = fs.readFileSync(cfg, 'utf8');
  assert.ok(out.includes('Resolution Scale: 50'));
  assert.ok(out.includes('MSAA: Disabled'));
  assert.ok(out.includes('Frame limit: Off'));
  assert.ok(out.includes('Sleep Timers Accuracy: All Timers'));
  assert.ok(out.includes('Disable ZCull Occlusion Queries: true'));
  P.applyMaxFps('rpcs3', exe, { tier: 'mid', on: false });
  const back = fs.readFileSync(cfg, 'utf8');
  assert.equal(back, yml, 'one-click revert restores byte-for-byte');
});

test('maxfps rpcs3 high: only frame limit flips; user edit since seed survives revert', () => {
  const yml = 'Video:\n  Resolution Scale: 100\n  Frame limit: Auto\n';
  const { exe, cfg } = fixture('config.yml', yml);
  P.applyMaxFps('rpcs3', exe, { tier: 'high', on: true });
  let out = fs.readFileSync(cfg, 'utf8');
  assert.ok(out.includes('Frame limit: Off'));
  assert.ok(out.includes('Resolution Scale: 100'), 'strong PC keeps native resolution');
  // user then changes Frame limit himself:
  fs.writeFileSync(cfg, out.replace('Frame limit: Off', 'Frame limit: 60'));
  P.applyMaxFps('rpcs3', exe, { tier: 'high', on: false });
  assert.ok(fs.readFileSync(cfg, 'utf8').includes('Frame limit: 60'), 'his value wins over revert');
});

test('maxfps xenia: vsync off, revert removes nothing the user wrote', () => {
  const { exe, cfg } = fixture('xenia.config.toml', '[GPU]\nvsync = true\n');
  P.applyMaxFps('xenia', exe, { tier: 'mid', on: true });
  assert.ok(fs.readFileSync(cfg, 'utf8').includes('vsync = false'));
  P.applyMaxFps('xenia', exe, { tier: 'mid', on: false });
  assert.ok(fs.readFileSync(cfg, 'utf8').includes('vsync = true'));
});

test('maxfps off with no history is a no-op; unknown emu quiet', () => {
  const { exe, cfg } = fixture('config.yml', 'Core:\n  PPU Decoder: Recompiler (LLVM)\n');
  const r = P.applyMaxFps('rpcs3', exe, { tier: 'mid', on: false });
  assert.equal(fs.readFileSync(cfg, 'utf8').includes('PPU Decoder'), true);
  assert.equal(P.applyMaxFps('mgba', exe, { on: true }).results.length, 0);
});
