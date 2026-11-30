'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { applyFpsOverlay } = require('../main/fps-overlay');

function mk(text) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'zgfps-'));
  const exe = path.join(d, 'retroarch.exe'); fs.writeFileSync(exe, '');
  if (text != null) fs.writeFileSync(path.join(d, 'retroarch.cfg'), text);
  return { d, exe, cfg: path.join(d, 'retroarch.cfg') };
}

test('turns fps_show on and off, keeps other keys, backs up once', () => {
  const t = mk('video_vsync = "true"\nfps_show = "false"\n');
  assert.strictEqual(applyFpsOverlay('retroarch', t.exe, true).changed, true);
  let s = fs.readFileSync(t.cfg, 'utf8');
  assert.match(s, /fps_show = "true"/); assert.match(s, /video_vsync = "true"/);
  assert.ok(fs.existsSync(t.cfg + '.zgbak'));
  applyFpsOverlay('retroarch', t.exe, false);
  assert.match(fs.readFileSync(t.cfg, 'utf8'), /fps_show = "false"/);
  assert.strictEqual(fs.readFileSync(t.cfg + '.zgbak', 'utf8'), 'video_vsync = "true"\nfps_show = "false"\n');
});

test('adds the key when missing, and leaves the file alone when unset, non-retroarch or no config', () => {
  const t = mk('video_vsync = "true"\n');
  applyFpsOverlay('retroarch', t.exe, true);
  assert.match(fs.readFileSync(t.cfg, 'utf8'), /fps_show = "true"/);
  const u = mk('a = "1"\n');
  assert.strictEqual(applyFpsOverlay('retroarch', u.exe, undefined).ok, false);
  assert.strictEqual(applyFpsOverlay('pcsx2', u.exe, true).ok, false);
  assert.strictEqual(fs.readFileSync(u.cfg, 'utf8'), 'a = "1"\n');
  const n = mk(null);
  assert.strictEqual(applyFpsOverlay('retroarch', n.exe, true).reason, 'no-config');
  assert.ok(!fs.existsSync(n.cfg));
});
