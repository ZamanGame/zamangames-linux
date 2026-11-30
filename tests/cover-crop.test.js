// Cover front-crop: wraparound detection and front-panel geometry (pure layer).
const test = require('node:test'); const assert = require('node:assert');
const cc = require('../main/cover-crop');

// Synthetic bitmap: noisy panels (busy cover art) with a flat spine strip.
function wrapBmp(w, h, spineFrom, spineTo) {
  const b = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    if (x >= spineFrom && x < spineTo) { b[i] = b[i + 1] = b[i + 2] = 30; }
    else { const n = (x * 7 + y * 13) % 200; b[i] = n; b[i + 1] = (n * 3) % 255; b[i + 2] = (n * 7) % 255; }
  }
  return b;
}

test('wide image with a flat spine crops to the front panel on the right', () => {
  const w = 600, h = 400; // aspect 1.5, spine at 52-56%
  const r = cc.analyze(w, h, wrapBmp(w, h, 312, 336));
  assert.ok(r, 'wraparound detected');
  assert.equal(r.x, 336);           // front starts right after the spine
  assert.equal(r.width, w - 336);
  assert.equal(r.y, 0); assert.equal(r.height, h);
  assert.ok(r.width / h > 0.45 && r.width / h < 1.1, 'front looks like box art');
});

test('wraparound without a detectable spine falls back to the standard front fraction', () => {
  const w = 700, h = 400; // aspect 1.75, uniform noise: no flat band
  const b = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) { const n = (i * 31) % 253; b[i * 4] = n; b[i * 4 + 1] = (n * 5) % 255; b[i * 4 + 2] = (n * 11) % 255; }
  const r = cc.analyze(w, h, b);
  assert.ok(r, 'still a wraparound by aspect');
  assert.equal(Math.round(r.width / w * 100) / 100, 0.49);
});

test('front-only and odd shapes are left alone (smart-fit keeps the original)', () => {
  assert.equal(cc.analyze(300, 400, null), null);   // portrait front: not a wraparound
  assert.equal(cc.analyze(1000, 300, null), null);  // panorama: too wide for a case insert
  assert.equal(cc.analyze(50, 40, null), null);     // thumbnail: too small to judge
});

test('frontVariant names the cache file; originals are never rewritten', () => {
  assert.equal(cc.frontVariant('/covers/g1.jpg'), '/covers/g1.front-v3.png');
  assert.equal(cc.frontVariant('/covers/g2.PNG'), '/covers/g2.front-v3.png');
});
