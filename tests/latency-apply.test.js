// tests/latency-apply.test.js - low-latency seeding (main/latency-apply.js).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const L = require('../main/latency-apply');

function fixture(file, text) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zglat-'));
  const exe = path.join(dir, 'emu.exe'); fs.writeFileSync(exe, '');
  fs.writeFileSync(path.join(dir, file), text);
  return { dir, exe, cfg: path.join(dir, file) };
}

test('retroarch: seeds swapchain 2 add-only, quotes values, never overrides', () => {
  const { exe, cfg } = fixture('retroarch.cfg', 'audio_latency = "64"\n');
  const r = L.applyLatencyPresets('retroarch', exe, { tier: 'mid' });
  assert.equal(r.ok, true);
  const out = fs.readFileSync(cfg, 'utf8');
  assert.ok(out.includes('video_max_swapchain_images = "2"'));
  assert.ok(!out.includes('frame_delay_auto'), 'mid tier: no frame delay auto');
  assert.ok(fs.existsSync(cfg + '.zgbak'), 'one-time backup written');
  // Existing user value wins:
  fs.writeFileSync(cfg, 'video_max_swapchain_images = "4"\n');
  const r2 = L.applyLatencyPresets('retroarch', exe, { tier: 'high' });
  assert.equal(fs.readFileSync(cfg, 'utf8').includes('"4"'), true);
  assert.deepEqual(r2.changed, ['video_frame_delay_auto'], 'only the missing key is seeded');
});

test('retroarch: high tier also seeds video_frame_delay_auto', () => {
  const { exe, cfg } = fixture('retroarch.cfg', '');
  L.applyLatencyPresets('retroarch', exe, { tier: 'high' });
  const out = fs.readFileSync(cfg, 'utf8');
  assert.ok(out.includes('video_frame_delay_auto = "true"'));
});

test('ppsspp: seeds LowLatencyPresent in [Graphics], keeps other keys', () => {
  const { exe, cfg } = fixture('ppsspp.ini', '[Graphics]\nFrameSkip = 0\n[Sound]\n');
  L.applyLatencyPresets('ppsspp', exe, {});
  const out = fs.readFileSync(cfg, 'utf8');
  assert.ok(out.includes('LowLatencyPresent = True'));
  assert.ok(out.includes('FrameSkip = 0'));
});

test('pcsx2: minimal audio latency only on high tier, in [SPU2/Output]', () => {
  const { exe, cfg } = fixture('PCSX2.ini', '[EmuCore/GS]\nVsyncEnable = false\n');
  L.applyLatencyPresets('pcsx2', exe, { tier: 'mid' });
  assert.ok(!fs.readFileSync(cfg, 'utf8').includes('OutputLatencyMinimal'), 'mid tier: untouched');
  L.applyLatencyPresets('pcsx2', exe, { tier: 'high' });
  assert.ok(fs.readFileSync(cfg, 'utf8').includes('OutputLatencyMinimal = true'));
});

test('rpcs3 and duckstation: nothing seeded (defaults already low latency)', () => {
  const { exe } = fixture('config.yml', 'Video:\n  VSync Mode: 0\n');
  assert.equal(L.applyLatencyPresets('rpcs3', exe, {}).reason, 'nothing-to-seed');
  assert.equal(L.applyLatencyPresets('duckstation', exe, {}).reason, 'nothing-to-seed');
});

test('missing config file is a quiet no-op, never throws', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zglat-'));
  const exe = path.join(dir, 'emu.exe'); fs.writeFileSync(exe, '');
  assert.equal(L.applyLatencyPresets('retroarch', exe, { tier: 'high' }).reason, 'no-config');
  assert.equal(L.applyLatencyPresets('retroarch', null, {}).ok, false);
});
