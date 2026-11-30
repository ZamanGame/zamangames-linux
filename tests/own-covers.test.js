const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { importOwnCover, clearOwnCover, sniffImage } = require('../main/covers');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'zgcov-'));
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(20)]);
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(20)]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.alloc(8)]);
test('sniffImage detects types', () => { assert.equal(sniffImage(PNG), '.png'); assert.equal(sniffImage(JPG), '.jpg'); assert.equal(sniffImage(WEBP), '.webp'); assert.equal(sniffImage(Buffer.from('hello world, text')), null); });
test('imports by real type, not extension, and copies (original kept)', () => {
  const d = tmp(), dest = path.join(d, 'covers'), src = path.join(d, 'pic.png'); fs.writeFileSync(src, JPG);
  const r = importOwnCover(src, dest, 'g1'); assert.ok(r.ok); assert.equal(path.basename(r.file), 'g1.jpg');
  assert.ok(fs.existsSync(src)); assert.ok(fs.existsSync(r.file)); assert.ok(!fs.existsSync(r.file + '.tmp'));
});
test('replacing with another type removes the old file', () => {
  const d = tmp(), dest = path.join(d, 'c'), a = path.join(d, 'a'), b = path.join(d, 'b'); fs.writeFileSync(a, JPG); fs.writeFileSync(b, PNG);
  importOwnCover(a, dest, 'g1'); const r = importOwnCover(b, dest, 'g1');
  assert.deepEqual(fs.readdirSync(dest), ['g1.png']); assert.ok(r.ok);
});
test('rejects non-images, missing files, directories, oversize, bad ids', () => {
  const d = tmp(), dest = path.join(d, 'c'), t = path.join(d, 't.txt'); fs.writeFileSync(t, 'just some text here');
  assert.equal(importOwnCover(t, dest, 'g1').ok, false);
  assert.equal(importOwnCover(path.join(d, 'nope.png'), dest, 'g1').ok, false);
  assert.equal(importOwnCover(d, dest, 'g1').ok, false);
  const p = path.join(d, 'p.png'); fs.writeFileSync(p, PNG);
  assert.equal(importOwnCover(p, dest, '../evil').ok, false); assert.equal(importOwnCover(p, dest, 'a/b').ok, false);
  const big = path.join(d, 'big.png'); fs.writeFileSync(big, Buffer.concat([PNG, Buffer.alloc(12 * 1024 * 1024)]));
  assert.equal(importOwnCover(big, dest, 'g1').ok, false);
  assert.ok(!fs.existsSync(dest) || fs.readdirSync(dest).length === 0);
});
test('clearOwnCover removes only our copy', () => {
  const d = tmp(), dest = path.join(d, 'c'), s = path.join(d, 's.webp'); fs.writeFileSync(s, WEBP);
  const r = importOwnCover(s, dest, 'g9'); assert.ok(clearOwnCover(dest, 'g9')); assert.ok(!fs.existsSync(r.file)); assert.ok(fs.existsSync(s));
  assert.equal(clearOwnCover(dest, '../x'), false);
});
test('covers.js makes no network call on import', () => {
  const https = require('https'); const orig = https.get; let called = false; https.get = () => { called = true; return orig.apply(https, arguments); };
  const d = tmp(), s = path.join(d, 's.png'); fs.writeFileSync(s, PNG); importOwnCover(s, path.join(d, 'c'), 'x'); https.get = orig; assert.equal(called, false);
});
