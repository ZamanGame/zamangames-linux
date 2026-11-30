'use strict';
const test = require('node:test');
const assert = require('node:assert');
const C = require('../src/android/capability');

test('device tiers', () => {
  assert.strictEqual(C.deviceTier({ sdk: 34, ramMb: 8000, cores: 8, maxMhz: 3000, is64: true }), 'high');
  assert.strictEqual(C.deviceTier({ sdk: 31, ramMb: 4000, cores: 8, maxMhz: 2000, is64: true }), 'mid');
  assert.strictEqual(C.deviceTier({ sdk: 29, ramMb: 2000, cores: 4, maxMhz: 1500, is64: true }), 'low');
});
test('old, 32-bit or unknown devices are unsupported', () => {
  assert.strictEqual(C.deviceTier({ sdk: 28, ramMb: 8000, cores: 8, maxMhz: 3000, is64: true }), 'unsupported');
  assert.strictEqual(C.deviceTier({ sdk: 34, ramMb: 8000, cores: 8, maxMhz: 3000, is64: false }), 'unsupported');
  assert.strictEqual(C.deviceTier({}), 'unsupported');
});
test('system badges', () => {
  assert.strictEqual(C.systemStatus('nes', 'low'), 'runs');
  assert.strictEqual(C.systemStatus('psx', 'low'), 'slow');
  assert.strictEqual(C.systemStatus('ps1', 'low'), 'slow');
  assert.strictEqual(C.systemStatus('ds', 'mid'), 'runs');
  assert.strictEqual(C.systemStatus('atari', 'low'), 'runs');
  assert.strictEqual(C.systemStatus('dc', 'low'), 'slow');
  assert.strictEqual(C.systemStatus('dc', 'high'), 'runs');
  assert.strictEqual(C.systemStatus('n64', 'low'), 'unsupported');
  assert.strictEqual(C.systemStatus('n64', 'mid'), 'slow');
  assert.strictEqual(C.systemStatus('ps3', 'high'), 'unsupported');
  assert.strictEqual(C.systemStatus('nes', 'unsupported'), 'unsupported');
});
test('presets per tier', () => {
  assert.ok(C.presetFor('low').video_threaded === 'true');
  assert.strictEqual(C.presetFor('unsupported'), null);
  assert.match(C.cfgText(C.presetFor('mid')), /audio_latency = "64"/);
});
