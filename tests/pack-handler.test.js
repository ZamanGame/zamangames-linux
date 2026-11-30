const test = require('node:test'); const assert = require('node:assert');
const Module = require('module');
test('pack handler registers read-only channels and maps genesis->sega', () => {
  const handlers = {}; const ctx = require('../main/ctx'); ctx.store = ctx.store || { settings: { systems: {} } };
  require('../main/handlers/pack').register({ handle: (ch, fn) => { handlers[ch] = fn; } });
  assert.deepStrictEqual(Object.keys(handlers).sort(), ['zg:bios-status', 'zg:cover-placeholder', 'zg:homebrew', 'zg:platforms']);
  assert.ok(handlers['zg:platforms']().some((p) => p.id === 'genesis'));
  assert.ok(Array.isArray(handlers['zg:homebrew'](null, 'genesis')));
  assert.deepStrictEqual(handlers['zg:homebrew'](null, '../x'), []);
  assert.ok(/\.svg$/.test(handlers['zg:cover-placeholder'](null, 'ps1')));
});
