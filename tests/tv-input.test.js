// TV mode: pure input logic (layouts, hints, right-stick scrolling, paging, back order).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const I = require('../src/ui/input.js');
const B = require('../src/ui/bigpicture.js');

test('tv: Xbox, PlayStation and generic layouts are told apart', () => {
  assert.equal(I.detectLayout('Xbox 360 Controller (STANDARD GAMEPAD)'), 'xbox');
  assert.equal(I.detectLayout('Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)'), 'xbox');
  assert.equal(I.detectLayout('Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)'), 'ps');
  assert.equal(I.detectLayout('8BitDo Pro 2 (STANDARD GAMEPAD Vendor: 2dc8 Product: 6003)'), 'generic');
  assert.equal(I.detectLayout(''), 'xbox'); // no pad yet
});

test('tv: generic layout names buttons by position, never by a letter that may be wrong', () => {
  assert.equal(I.buttonName('generic', 0), 'Bottom');
  assert.equal(I.buttonName('generic', 1), 'Right');
  assert.equal(I.buttonName('generic', 9), 'Start');
  for (let i = 0; i < 12; i++) assert.ok(!/^[ABXY]$/.test(I.buttonName('generic', i)), 'no face letter at ' + i);
  assert.ok(I.LAYOUTS.includes('generic'));
});

test('tv: right stick fires scroll actions and holding it speeds up', () => {
  const tick = I.makeRepeater(400, 110, 55, 1200);
  const idle = { up: false, down: false, left: false, right: false, sUp: false, sDown: false, sLeft: false, sRight: false, btn: [] };
  assert.deepEqual(tick({ ...idle, sDown: true }, [], I.DEFAULT_MAP, 0), ['scrollDown']);
  assert.deepEqual(tick({ ...idle, sDown: true }, [], I.DEFAULT_MAP, 200), []);
  assert.deepEqual(tick({ ...idle, sDown: true }, [], I.DEFAULT_MAP, 420), ['scrollDown']);
  assert.deepEqual(tick({ ...idle, sDown: true }, [], I.DEFAULT_MAP, 1000), ['scrollDown']);
  // after 1.2 s the interval is 55 ms instead of 110 ms
  tick({ ...idle, sDown: true }, [], I.DEFAULT_MAP, 1200);
  assert.deepEqual(tick({ ...idle, sDown: true }, [], I.DEFAULT_MAP, 1260), ['scrollDown']);
  assert.deepEqual(tick(idle, [], I.DEFAULT_MAP, 1300), []);
});

test('tv: snapshot reads the right stick axes', () => {
  const s = I.snapshot({ axes: [0, 0, -0.9, 0.9], buttons: [] });
  assert.equal(s.sLeft, true); assert.equal(s.sDown, true); assert.equal(s.sUp, false); assert.equal(s.sRight, false);
});

test('tv: page jump moves a screen at a time, clamps at both ends, flips in RTL', () => {
  assert.equal(B.pageIndex(0, 30, 'right', 5, false), 5);
  assert.equal(B.pageIndex(27, 30, 'right', 5, false), 29);
  assert.equal(B.pageIndex(3, 30, 'left', 5, false), 0);
  assert.equal(B.pageIndex(10, 30, 'right', 5, true), 5); // screen-right is back in RTL
  assert.equal(B.pageIndex(0, 0, 'right', 5, false), -1);
});

test('tv: a page is one tile less than the row shows, so the eye keeps a landmark', () => {
  assert.equal(B.perPage(1600, 230, 25), 5);
  assert.equal(B.perPage(100, 230, 25), 1);
});

test('tv: back button order is keyboard, search text, header, start of list, then exit', () => {
  assert.equal(B.backStep({ osk: {}, query: 'a', header: false, row: 3, col: 4 }), 'closeKeyboard');
  assert.equal(B.backStep({ osk: null, query: 'a', header: false, row: 3, col: 4 }), 'clearSearch');
  assert.equal(B.backStep({ osk: null, query: '', header: true, row: 0, col: 0 }), 'leaveHeader');
  assert.equal(B.backStep({ osk: null, query: '', header: false, row: 3, col: 4 }), 'toStart');
  assert.equal(B.backStep({ osk: null, query: '', header: false, row: 0, col: 0 }), 'exit');
});

test('tv: header buttons are search then exit, in that order and flip in RTL', () => {
  assert.deepEqual(B.HEADER, ['f4Search', 'f4Exit']);
  assert.equal(B.headerStep(0, 'right', false), 1);
  assert.equal(B.headerStep(1, 'right', false), 1);
  assert.equal(B.headerStep(1, 'right', true), 0);
});

test('tv: English hint labels contain no Arabic (they used to leak into the English UI)', () => {
  const src = fs.readFileSync(path.join(__dirname, '../src/ui/input.js'), 'utf8');
  const en = src.slice(src.indexOf('Object.assign(I18N.en'), src.indexOf('const T = k =>'));
  const bad = en.split('\n').filter(l => /f4a_/.test(l) && /[\u0600-\u06FF]/.test(l));
  assert.deepEqual(bad, []);
});

test('tv: tv.css uses rem for sizes (no px lengths) and defines the TV tokens', () => {
  const css = fs.readFileSync(path.join(__dirname, '../src/css/tv.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.deepEqual(css.match(/[\d.]+px/g) || [], []);
  for (const t of ['--tv-ring-w', '--tv-tile-w', '--tv-text', '--tv-text-small', '--tv-key-h']) assert.ok(css.includes(t + ':'), t);
  for (const t of ['--tv-ring-w', '--tv-tile-w', '--tv-key-h']) assert.match(css, new RegExp(t + ':\\s*[\\d.]+rem'));
});
