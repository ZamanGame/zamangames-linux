// Downloader, console picking and catalog merge. Uses a local HTTP server and tiny made-up files only.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const http = require('http');
const dl = require('../main/downloader'); const placer = require('../main/dl-place'); const catalog = require('../main/catalog');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'zgdl-'));
const BODY = Buffer.alloc(300000, 7);
function server(handler) { return new Promise((r) => { const s = http.createServer(handler); s.listen(0, '127.0.0.1', () => r(s)); }); }
const base = (s) => 'http://127.0.0.1:' + s.address().port;

test('safeName strips paths and bad characters', () => {
  assert.strictEqual(dl.safeName('..\\..\\evil:name?.gba'), 'evil_name_.gba');
  assert.strictEqual(dl.safeName('../a/b.iso'), 'b.iso');
  assert.strictEqual(dl.safeName(''), 'download.bin');
  assert.strictEqual(dl.nameFromDisposition("attachment; filename*=UTF-8''My%20Game.gba"), 'My Game.gba');
});
test('parseUrl accepts only http and https', () => {
  assert.ok(dl.parseUrl('https://a.example/x.gba')); assert.ok(dl.parseUrl('http://a.example/x'));
  for (const u of ['file:///etc/passwd', 'javascript:alert(1)', 'ftp://a/b', 'x', '']) assert.strictEqual(dl.parseUrl(u), null);
});
test('pickSystem: unique extension, ambiguous, none, forced', () => {
  assert.deepStrictEqual(placer.pickSystem('a.gba'), { system: 'gba' });
  assert.ok(placer.pickSystem('a.zip').ask.length > 1);
  assert.deepStrictEqual(placer.pickSystem('a.xyz'), { none: true });
  assert.deepStrictEqual(placer.pickSystem('a.iso', 'ps2'), { system: 'ps2' });
  assert.deepStrictEqual(placer.pickSystem('a.gba', 'nonsense'), { system: 'gba' });
});
test('download with progress, redirect, then resume from a partial file', async () => {
  const s = await server((req, res) => {
    if (req.url === '/r') { res.writeHead(302, { Location: '/f.gba' }); return res.end(); }
    const m = /bytes=(\d+)-/.exec(req.headers.range || '');
    if (m) { const from = Number(m[1]); res.writeHead(206, { 'Content-Length': BODY.length - from, 'Content-Range': `bytes ${from}-${BODY.length - 1}/${BODY.length}` }); return res.end(BODY.subarray(from)); }
    res.writeHead(200, { 'Content-Length': BODY.length }); res.end(BODY);
  });
  const dir = tmp(); let last = null;
  const r = await dl.download(base(s) + '/r', { stagingDir: dir, onProgress: (p) => { last = p; } });
  assert.strictEqual(r.name, 'f.gba'); assert.strictEqual(fs.statSync(r.file).size, BODY.length); assert.strictEqual(last.received, BODY.length);
  const url = base(s) + '/f.gba';
  fs.writeFileSync(dl.partPath(dir, url), BODY.subarray(0, 1000));
  const r2 = await dl.download(url, { stagingDir: dir });
  assert.ok(fs.readFileSync(r2.file).equals(BODY), 'resumed file is byte-identical');
  s.close();
});
test('http error and cancel', async () => {
  const s = await server((req, res) => { if (req.url === '/404') { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Length': 10000000 }); res.write(Buffer.alloc(1000)); });
  await assert.rejects(dl.download(base(s) + '/404', { stagingDir: tmp() }), (e) => e.code === 'http-404');
  const cancel = { cancelled: false }; setTimeout(() => { cancel.cancelled = true; }, 300);
  await assert.rejects(dl.download(base(s) + '/slow', { stagingDir: tmp(), cancel }), (e) => e.code === 'cancelled');
  s.close();
});
test('place moves into the console folder, never overwrites', () => {
  const root = tmp(), stage = tmp(); const settings = { systems: { gba: { romsDir: path.join(root, 'GBA') } } };
  for (let i = 0; i < 2; i++) { const f = path.join(stage, 'p' + i); fs.writeFileSync(f, 'x'); placer.place(f, 'g.gba', 'gba', settings); }
  assert.deepStrictEqual(fs.readdirSync(path.join(root, 'GBA')).sort(), ['g (2).gba', 'g.gba']);
});
test('catalog: drops unknown consoles, empty titles and non-http urls; user entries override', () => {
  const a = catalog.normalize({ consoles: [{ id: 'ps1', games: [{ title: 'A', url: 'javascript:1' }, { title: '' }] }, { id: 'zzz', games: [{ title: 'B' }] }] });
  assert.strictEqual(a.size, 1); assert.strictEqual([...a.get('ps1').values()][0].url, '');
  const b = catalog.normalize({ consoles: [{ id: 'ps1', games: [{ id: 'a', title: 'A', url: 'https://x.example/a.chd' }] }] });
  const m = catalog.merge(catalog.normalize({ consoles: [{ id: 'ps1', games: [{ id: 'a', title: 'A' }] }] }), b);
  assert.strictEqual(m[0].games[0].url, 'https://x.example/a.chd');
  for (const c of require('../src/data/library-catalog.json').consoles) for (const g of c.games) {
    if (!g.url) continue;
    assert.ok(/^https:\/\/github\.com\/[^/]+\/[^/]+\/releases\/download\//.test(g.url), 'bundled link must be a GitHub release: ' + g.id);
    assert.ok(/^[0-9a-f]{64}$/.test(g.sha256) && g.license && g.source, 'bundled link needs sha256, licence and source: ' + g.id);
  }
});
