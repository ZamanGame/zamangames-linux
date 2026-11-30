const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { imgSize, createJob } = require('../main/covers');

const png = (w, h) => { const b = Buffer.alloc(64); Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b); b.writeUInt32BE(13, 8); b.write('IHDR', 12); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return b; };

test('imgSize reads PNG and JPEG headers', () => {
  assert.deepEqual(imgSize(png(256, 341)), { w: 256, h: 341 });
  const j = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0, 0, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x04, 0x00, 0x03, 0x00, 0x03, 1, 0x11, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(imgSize(j), { w: 768, h: 1024 });
  assert.equal(imgSize(Buffer.from('hello')), null);
});

async function run(game, extra, small = png(256, 341)) {
  const srv = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'image/png' }); res.end(small); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hd-'));
  try {
    const job = createJob([game], { baseUrl: `http://127.0.0.1:${srv.address().port}`, destDir: dir, extraSources: extra });
    const [r] = await job.promise;
    return { r, size: r.file ? fs.statSync(r.file).size : 0 };
  } finally { srv.close(); }
}

test('small libretro cover + exact code: a bigger source wins', async () => {
  const big = png(1000, 1400);
  const { r } = await run({ id: 'g1', system: 'ds', path: 'x.nds', title: 'Foo', code: 'ABCD' }, [async () => ({ body: big, name: 'GameTDB ABCD', source: 'gametdb' })]);
  assert.equal(r.status, 'found'); assert.equal(r.source, 'gametdb');
});

test('no code or serial: never swapped by guess', async () => {
  const { r } = await run({ id: 'g2', system: 'ds', path: 'x.nds', title: 'Foo' }, [async () => ({ body: png(1000, 1400), name: 'x', source: 'gametdb' })]);
  assert.equal(r.status, 'found'); assert.equal(r.source, 'libretro');
});

test('an alternative that is not clearly bigger is ignored; already-big libretro art is kept', async () => {
  let r = (await run({ id: 'g3', system: 'ds', path: 'x.nds', title: 'Foo', code: 'ABCD' }, [async () => ({ body: png(300, 400), name: 'x', source: 'gametdb' })])).r;
  assert.equal(r.source, 'libretro');
  let called = false;
  r = (await run({ id: 'g4', system: 'ds', path: 'x.nds', title: 'Foo', code: 'ABCD' }, [async () => { called = true; return null; }], png(700, 900))).r;
  assert.equal(r.source, 'libretro'); assert.equal(called, false);
});
