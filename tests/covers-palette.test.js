// 1.3.3: distinct generated covers per game - the identical-navy wall was the library's weakness.
const test = require('node:test'); const assert = require('node:assert');
const covers = require('../src/ui/covers.js');

test('placeholderColor is deterministic per title', () => {
  assert.equal(covers.placeholderColor('سوبر ماريو كارت'), covers.placeholderColor('سوبر ماريو كارت'));
  assert.equal(covers.placeholderColor('Sonic'), covers.placeholderColor('Sonic'));
});

test('placeholderColor clearly distinguishes typical titles', () => {
  const names = ['سوبر ماريو كارت', 'سونيك القنفذ', 'مورتال كومبات', 'كراش بانديكوت', 'ميتال سلغ', 'فاينل فايت'];
  const colors = names.map(covers.placeholderColor);
  assert.equal(new Set(colors).size, names.length, 'every title gets its own color: ' + colors.join(', '));
});

test('placeholderColor stays a dark flat color so the light initial keeps contrast', () => {
  for (const t of ['أ', 'سونيك', 'Mario', 'Zelda 2', '١٩٨٨', 'x']) {
    const hex = covers.placeholderColor(t);
    assert.match(hex, /^#[0-9a-f]{6}$/);
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b; // simple luma proxy, 0..255
    assert.ok(lum < 120, `dark enough for light text: ${t} -> ${hex} (luma ${lum})`);
  }
});

test('hslHex converts known values', () => {
  assert.equal(covers.hslHex(0, 100, 50), '#ff0000');
  assert.equal(covers.hslHex(120, 100, 25), '#008000');
  assert.equal(covers.hslHex(240, 100, 50), '#0000ff');
  assert.equal(covers.hslHex(0, 0, 0), '#000000');
  assert.equal(covers.hslHex(0, 0, 100), '#ffffff');
});
