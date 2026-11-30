// U5: unit tests for the pure helpers in src/ui/bigpicture-v2.js
const test = require('node:test');
const assert = require('node:assert/strict');
const v2 = require('../src/ui/bigpicture-v2.js');

test('extractCoverUrl pulls the url out of a background-image value', () => {
  assert.equal(v2.extractCoverUrl('url("file:///tmp/covers/sonic.png")'), 'file:///tmp/covers/sonic.png');
  assert.equal(v2.extractCoverUrl("url('file:///c/art/a b.png')"), 'file:///c/art/a b.png');
  assert.equal(v2.extractCoverUrl('url(file:///plain.png)'), 'file:///plain.png');
});

test('extractCoverUrl returns null for gradients, none and junk', () => {
  assert.equal(v2.extractCoverUrl('repeating-linear-gradient(135deg,red,blue)'), null);
  assert.equal(v2.extractCoverUrl('none'), null);
  assert.equal(v2.extractCoverUrl(''), null);
  assert.equal(v2.extractCoverUrl(null), null);
});

test('sounds are off by default and only an explicit "on" enables them', () => {
  assert.equal(v2.SOUND_DEFAULT, false);
  assert.equal(v2.soundsEnabled(null), false);
  assert.equal(v2.soundsEnabled(undefined), false);
  assert.equal(v2.soundsEnabled('off'), false);
  assert.equal(v2.soundsEnabled('true'), false);
  assert.equal(v2.soundsEnabled('1'), false);
  assert.equal(v2.soundsEnabled('on'), true);
});
