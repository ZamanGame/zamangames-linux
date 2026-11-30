const test = require('node:test'); const assert = require('node:assert'); const fs = require('fs'); const path = require('path');
const { gen } = require('../scripts/gen-prereq-nsh.js');
const root = path.join(__dirname, '..', 'build');
const m = JSON.parse(fs.readFileSync(path.join(root, 'prerequisites.json'), 'utf8'));
test('generated NSIS matches the manifest (run: node scripts/gen-prereq-nsh.js)', () => {
  assert.strictEqual(fs.readFileSync(path.join(root, 'prereqs.generated.nsh'), 'utf8').replace(/^\ufeff/, '').replace(/\r\n/g, '\n'), gen(m));
});
test('every prerequisite is https, from a vendor host, with a signer, a documented source and silent args', () => {
  for (const it of m.items) {
    assert.ok(/^https:\/\/(aka\.ms|download\.microsoft\.com)\//.test(it.url), it.id);
    assert.ok(it.signer && it.args && it.registry.key && it.neededBy.length && it.detectDoc, it.id);
  }
});
test('installer hook includes the generated file', () => { assert.ok(fs.readFileSync(path.join(root, 'installer.nsh'), 'utf8').includes('prereqs.generated.nsh')); });
