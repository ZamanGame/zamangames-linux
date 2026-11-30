'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const G = require('../src/graphics');

function load(settings, readiness) {
  let section;
  const GH = { esc: (s) => String(s), state: { settings }, registerModalSection: (f) => { section = f; }, invoke: async () => readiness };
  const win = { GH, ZGGraphics: G };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../src/ui/ps3-card.js'), 'utf8'), { window: win });
  return section;
}

test('ps3 card shows the tier and the picked mode, only for ps3', async () => {
  const sec = load({ lang: 'ar', hwProfile: 'mid' }, { state: 'ready' });
  assert.strictEqual(sec({ id: 'x', system: 'snes' }), null);
  const r = sec({ id: 'g1', system: 'ps3' });
  assert.match(r.html, /متوسط/);
  assert.match(r.html, /الوضع المختار/);
  assert.match(r.html, /سرعة/); // mid tier seeds the performance profile for PS3 (rpcs3 table), not balanced
  const el = { textContent: '' };
  await r.bind({ querySelector: () => el });
  assert.strictEqual(el.textContent, 'متثبت');
});

test('ps3 card follows a per-game profile override and reports firmware missing', async () => {
  const sec = load({ lang: 'en', hwProfile: 'low', graphicsPerGame: { g2: { profile: 'quality' } } }, { state: 'fix' });
  const r = sec({ id: 'g2', system: 'ps3' });
  assert.match(r.html, /weak/);
  assert.match(r.html, /Quality/);
  const el = { textContent: '' };
  await r.bind({ querySelector: () => el });
  assert.strictEqual(el.textContent, 'not installed yet');
});
