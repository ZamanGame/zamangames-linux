const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const h = require('../main/handlers/bios');
test('bios: unknown system and empty paths are refused', () => {
  assert.equal(h.check('nope', ['/x']).error, 'unsupported'); assert.equal(h.check('ps2', []).error, 'no_paths');
});
test('bios: a wrong file is reported and nothing is copied', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bi-')); const f = path.join(d, 'random.bin'); fs.writeFileSync(f, 'not a bios');
  const out = path.join(d, 'out'); const r = h.doImport('ps2', [f], { biosDir: out });
  assert.equal(r.ok, true); assert.equal(r.report.summary.ok, 0); assert.ok(!fs.existsSync(path.join(out, 'random.bin')));
});
test('bios: ps3 firmware and switch keys are never copied', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bi-')); const f = path.join(d, 'PS3UPDAT.PUP'); fs.writeFileSync(f, 'x');
  const out = path.join(d, 'out'); h.doImport('ps3', [f], { biosDir: out });
  assert.ok(!fs.existsSync(path.join(out, 'PS3UPDAT.PUP')));
});
test('bios: known-hash table has PS1 and PS2 entries with lowercase md5 and attribution', () => {
  const d = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'bios-known.json'), 'utf8'));
  const e = Object.entries(d.entries);
  assert.ok(e.length >= 100); assert.match(d.source, /Abdess/);
  assert.ok(e.every(([k]) => /^[0-9a-f]{32}$/.test(k)));
  assert.equal(d.entries['924e392ed05558ffdb115408c263dccf'].system, 'ps1');
  assert.ok(e.some(([, v]) => v.system === 'ps2'));
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'third-party', 'retrobios', 'LICENSE.txt'), 'utf8'), /Copyright \(c\) 2020 Abdess/);
});
test('bios: a name-matching file with an unknown hash is not marked known', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bi-')); const f = path.join(d, 'scph1001.bin'); fs.writeFileSync(f, 'fake');
  const r = h.check('ps1', [f]);
  assert.ok(r.report.files.every((x) => !x.known));
});
