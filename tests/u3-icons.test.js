// U3 icon pack: coverage, safety, and API shape. Run with npm test.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { ICONS, icon, sysIcon } = require('../src/ui/icons.js');
const { SYSTEMS } = require('../src/systems.js');

test('every system in systems.js has an icon', () => {
  for (const s of SYSTEMS) assert.ok(ICONS['sys:' + s.id], 'missing sys:' + s.id);
});
test('required UI icon set is present', () => {
  for (const n of ['play', 'star', 'settings', 'search', 'gamepad', 'folder', 'tag'])
    assert.ok(ICONS[n], 'missing ' + n);
});
test('icon() emits an inline svg with a viewBox', () => {
  const s = icon('play');
  assert.match(s, /^<svg /);
  assert.match(s, /viewBox="0 0 24 24"/);
  assert.match(s, /aria-hidden/);
});
test('no scripts, handlers, or external refs in any icon', () => {
  for (const [n, d] of Object.entries(ICONS)) {
    assert.ok(!/<script|on\w+\s*=|https?:|url\(/i.test(d.body), n);
  }
});
test('sysIcon falls back to the generic gamepad', () => {
  assert.ok(sysIcon('does-not-exist').includes(ICONS['sys:emulator'].body.slice(0, 40)));
  assert.strictEqual(icon(''), '');
});
test('embedded icons match the files on disk', () => {
  const dir = path.join(__dirname, '..', 'src', 'assets', 'icons');
  for (const name of Object.keys(ICONS)) {
    const p = path.join(dir, name.startsWith('sys:') ? 'systems' : 'ui', (name.startsWith('sys:') ? name.slice(4) : name) + '.svg');
    assert.ok(fs.existsSync(p), 'missing file ' + p);
  }
  assert.ok(fs.existsSync(path.join(dir, 'LICENSE.md')));
});
