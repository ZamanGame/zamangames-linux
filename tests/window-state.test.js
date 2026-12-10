// Window placement memory: fullscreen by default, saved state wins, off-screen bounds rejected.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const WS = require('../main/window-state');

test('window-state: default is fullscreen with the classic fallback size', () => {
  const s = WS.load(path.join(os.tmpdir(), 'zg-ws-missing-' + Date.now() + '.json'));
  assert.deepStrictEqual(s, { width: 1280, height: 800, fullscreen: true });
});

test('window-state: saved state wins, including a windowed (non-fullscreen) choice', () => {
  const f = path.join(os.tmpdir(), 'zg-ws-' + Date.now() + '.json');
  fs.writeFileSync(f, JSON.stringify({ x: 40, y: 30, width: 1450, height: 800, maximized: false, fullscreen: false }));
  const s = WS.load(f);
  assert.strictEqual(s.fullscreen, false); // the user's F11 windowed choice is remembered
  assert.strictEqual(s.width, 1450); assert.strictEqual(s.x, 40);
  fs.unlinkSync(f);
});

test('window-state: absurd saved values are clamped, corrupt files fall back', () => {
  const f = path.join(os.tmpdir(), 'zg-ws-' + Date.now() + '.json');
  fs.writeFileSync(f, '{"width":10,"height":5}');
  const s = WS.load(f);
  assert.strictEqual(s.width, 900); assert.strictEqual(s.height, 600);
  assert.strictEqual(s.fullscreen, true); // absent means the default
  fs.writeFileSync(f, 'not json');
  assert.deepStrictEqual(WS.load(f), { width: 1280, height: 800, fullscreen: true });
  fs.unlinkSync(f);
});

test('window-state: saved coordinates must intersect a current display', () => {
  const displays = [{ workArea: { x: 0, y: 0, width: 1920, height: 1040 } }];
  assert.ok(WS.visibleOn(displays, { x: 100, y: 50, width: 1280, height: 800 }));
  assert.ok(!WS.visibleOn(displays, { x: 5000, y: 50, width: 1280, height: 800 }), 'removed monitor');
  assert.ok(!WS.visibleOn(displays, { x: 100, y: -500, width: 1280, height: 800 }), 'above the work area');
  assert.ok(!WS.visibleOn(displays, { width: 1280, height: 800 }), 'no coordinates');
});

test('window-state: snapshot captures normal bounds and the fullscreen flag', () => {
  const fake = { getNormalBounds: () => ({ x: 7, y: 8, width: 1000, height: 700 }), isMaximized: () => false, isFullScreen: () => true };
  assert.deepStrictEqual(WS.snapshot(fake), { x: 7, y: 8, width: 1000, height: 700, maximized: false, fullscreen: true });
});
