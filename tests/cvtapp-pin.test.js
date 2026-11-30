// The standalone converter pin installs from the published release in the converter's own public releases repo.
const test = require('node:test');
const assert = require('node:assert');

test('converter pin is installable from the published release', () => {
  const m = require('../main/handlers/emu-install');
  const pins = require('../data/emulator-pins.json');
  const pin = pins.zamanconverter;
  assert.ok(!pin._pending_release, 'pin is no longer pending');
  assert.ok(m.CATALOG.zamanconverter, 'pin must be in the install catalog');
  assert.strictEqual(pin.parts.length, 1);
  const part = pin.parts[0];
  assert.match(part.url, /^https:\/\/github\.com\/ZamanGame\/zamangames-converter-releases\/releases\/download\/v0\.1\.0\//);
  assert.match(part.sha256, /^[0-9a-f]{64}$/);
  assert.ok(part.bytes > 0);
});
