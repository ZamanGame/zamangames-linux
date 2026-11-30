'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { applyScreenFilter } = require('../main/screen-filter');

function mk(text) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'zgsf-'));
  const exe = path.join(d, 'retroarch.exe'); fs.writeFileSync(exe, '');
  if (text != null) fs.writeFileSync(path.join(d, 'retroarch.cfg'), text);
  return { d, exe };
}

test('crt writes shader keys and copies the shader files', () => {
  const { d, exe } = mk('video_smooth = "true"\n');
  assert.ok(applyScreenFilter('retroarch', exe, 'crt').ok);
  const t = fs.readFileSync(path.join(d, 'retroarch.cfg'), 'utf8');
  assert.match(t, /video_shader_enable = "true"/);
  assert.match(t, /video_smooth = "false"/);
  assert.match(t, /video_shader = ".*zg-crt\.slangp"/);
  assert.ok(fs.existsSync(path.join(d, 'shaders', 'zg', 'zg-crt.slang')));
  assert.ok(fs.existsSync(path.join(d, 'retroarch.cfg.zgbak')));
});
test('smooth and sharp turn the shader off', () => {
  const { d, exe } = mk('video_shader_enable = "true"\n');
  applyScreenFilter('retroarch', exe, 'smooth');
  let t = fs.readFileSync(path.join(d, 'retroarch.cfg'), 'utf8');
  assert.match(t, /video_smooth = "true"/); assert.match(t, /video_shader_enable = "false"/);
  applyScreenFilter('retroarch', exe, 'sharp');
  t = fs.readFileSync(path.join(d, 'retroarch.cfg'), 'utf8');
  assert.match(t, /video_smooth = "false"/);
});
test('skips other emulators, bad values and a missing config', () => {
  const { exe } = mk('');
  assert.strictEqual(applyScreenFilter('ppsspp', exe, 'crt').ok, false);
  assert.strictEqual(applyScreenFilter('retroarch', exe, 'x').ok, false);
  const m = mk(null);
  assert.strictEqual(applyScreenFilter('retroarch', m.exe, 'crt').ok, false);
  assert.ok(!fs.existsSync(path.join(m.d, 'retroarch.cfg')));
});

test('resetSettings keeps library paths and drops the rest', () => {
  const storage = require('../main/storage');
  const ctx = require('../main/ctx');
  const prev = ctx.store;
  process.env.GH_USERDATA = fs.mkdtempSync(path.join(os.tmpdir(), 'zgrs-'));
  ctx.store = { settings: { ...storage.defaultSettings(), lang: 'en', clarity: 'hd', screenFilter: 'crt', systems: { ps1: { romsDir: 'X' } }, emulators: { a: { path: 'P' } }, f3: { wizardDone: true } }, meta: { g: { fav: true } } };
  try {
    storage.resetSettings();
    assert.strictEqual(ctx.store.settings.lang, 'ar');
    assert.strictEqual(ctx.store.settings.clarity, undefined);
    assert.strictEqual(ctx.store.settings.screenFilter, undefined);
    assert.strictEqual(ctx.store.settings.systems.ps1.romsDir, 'X');
    assert.strictEqual(ctx.store.settings.f3.wizardDone, true);
    assert.strictEqual(ctx.store.meta.g.fav, true);
  } finally { ctx.store = prev; }
});

test('shader failure lines are detected and fallback writes sharp keys', () => {
  const SF = require('../main/screen-filter');
  assert.ok(SF.shaderFailed(['[ERROR] [Shader] Failed to load preset']));
  assert.ok(SF.shaderFailed('Failed to compile shader pass 1'));
  assert.ok(!SF.shaderFailed(['[INFO] Loading core', 'game started']));
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'zgfb-'));
  fs.writeFileSync(path.join(d, 'retroarch.cfg'), 'video_shader_enable = "true"\nvideo_smooth = "false"\n');
  const exe = path.join(d, 'retroarch.exe'); fs.writeFileSync(exe, '');
  assert.strictEqual(SF.fallbackToSharp('retroarch', exe).ok, true);
  assert.match(fs.readFileSync(path.join(d, 'retroarch.cfg'), 'utf8'), /video_shader_enable = "false"/);
});
