// The PS3 isolation ladder is an experiment the user turns on: it starts from the safest core options
// and climbs one option per clean session, and a session that never ended names the rung that hung.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ps3stage-'));
process.env.GH_USERDATA = dir;
const stage = require('../main/ps3-stage');
const ctx = require('../main/ctx');

test('the ladder is off unless the user turns it on, and rung 0 is the safe set', () => {
  assert.equal(stage.ladderEnabled(), false);
  assert.equal(stage.stage(), 0);
  const safe = stage.optionsFor(0);
  assert.equal(safe.rpcs3_shader_mode, 'sync');
  assert.equal(safe.rpcs3_async_texture_streaming, 'disabled');
  assert.equal(safe.rpcs3_multithreaded_rsx, 'disabled');
  assert.equal(safe.rpcs3_llvm_precompilation, 'disabled', 'precompilation is never turned on');
  assert.match(stage.label(0), /ladder=off/);
});

test('each rung adds exactly one option on top of the safe set', () => {
  assert.equal(stage.optionsFor(1).rpcs3_shader_mode, 'async');
  assert.equal(stage.optionsFor(1).rpcs3_async_texture_streaming, 'disabled');
  assert.equal(stage.optionsFor(2).rpcs3_async_texture_streaming, 'enabled');
  assert.equal(stage.optionsFor(3).rpcs3_multithreaded_rsx, 'enabled');
  assert.equal(stage.optionsFor(99).rpcs3_multithreaded_rsx, 'enabled', 'no rung above the top');
});

test('a session that never ended steps the ladder back and names the suspect', () => {
  ctx.store.settings.ps3Ladder = true;
  ctx.store.settings.ps3Stage = 2;
  assert.equal(stage.stage(), 2);
  const b = stage.begin({ game: 'x' });
  assert.equal(b.ok, true);
  assert.ok(fs.existsSync(b.file), 'the marker is on disk before the emulator starts');
  // simulate the next start: the marker survived, so the previous session never ended
  const d = stage.detectOnStartup();
  assert.equal(d.hang, true);
  assert.equal(d.stage, 2);
  assert.equal(d.next, 1, 'one rung down');
  assert.equal(d.suspect, 'rpcs3_async_texture_streaming', 'the option that rung added is named');
  assert.equal(stage.stage(), 1);
  assert.equal(ctx.store.settings.ps3Hang.stage, 2, 'the hang is remembered for the report');
  assert.equal(fs.existsSync(stage.markerPath()), false, 'the marker is cleared once it has been read');
});

test('a clean long session climbs one rung; a short one proves nothing', () => {
  ctx.store.settings.ps3Stage = 1;
  assert.deepEqual(stage.onCleanSession(30), { moved: false, why: 'short' });
  assert.equal(stage.stage(), 1);
  const r = stage.onCleanSession(stage.CLEAN_SECS + 5);
  assert.equal(r.moved, true);
  assert.equal(stage.stage(), 2);
});

test('with the ladder off nothing climbs and no marker is read as a hang', () => {
  ctx.store.settings.ps3Ladder = false;
  ctx.store.settings.ps3Stage = 3;
  assert.equal(stage.stage(), 0, 'off means the safe rung, whatever the stored number says');
  assert.deepEqual(stage.onCleanSession(600), { moved: false, why: 'ladder-off' });
  assert.deepEqual(stage.detectOnStartup(), { hang: false });
});

test('end() clears the marker a normal session leaves', () => {
  ctx.store.settings.ps3Ladder = true;
  stage.begin({});
  assert.equal(stage.end().ok, true);
  assert.equal(fs.existsSync(stage.markerPath()), false);
});

test('the rung options reach RetroArch only while the ladder is on', () => {
  const ra = fs.mkdtempSync(path.join(os.tmpdir(), 'ps3stage-ra-'));
  const exe = path.join(ra, 'retroarch');
  fs.writeFileSync(exe, 'x');
  fs.writeFileSync(path.join(ra, 'retroarch.cfg'), 'video_vsync = "true"\n');
  const file = path.join(ra, 'retroarch-core-options.cfg');
  // off: nothing is written, even though a stage number is stored
  ctx.store.settings.ps3Ladder = false;
  assert.deepEqual(stage.applyStageOptions(exe, 2), { ok: true, applied: false });
  assert.equal(fs.existsSync(file), false);
  // on: the rung's options land, and the file's other keys are untouched
  ctx.store.settings.ps3Ladder = true;
  fs.writeFileSync(file, 'rpcs3_renderer = "Vulkan"\n');
  const r = stage.applyStageOptions(exe, 1);
  assert.equal(r.applied, true);
  const txt = fs.readFileSync(file, 'utf8');
  assert.match(txt, /rpcs3_shader_mode = "async"/);
  assert.match(txt, /rpcs3_async_texture_streaming = "disabled"/, 'rung 1 adds one option, not two');
  assert.match(txt, /rpcs3_renderer = "Vulkan"/, 'an unrelated option is left as it was');
  assert.equal((txt.match(/rpcs3_shader_mode/g) || []).length, 1, 'no duplicate key');
});
