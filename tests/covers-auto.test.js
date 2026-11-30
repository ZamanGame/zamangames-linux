const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { createAutoCovers, NOTICE_AR } = require('../main/covers-auto');
const covers = require('../main/covers');

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32, 1)]);
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'zgauto-'));
function setup(extra = {}) {
  const dir = tmp();
  return { dir, own: path.join(dir, 'own'), make: (o = {}) => createAutoCovers({ stateFile: path.join(dir, 'state.json'), cacheDir: path.join(dir, 'auto'), ...extra, ...o }) };
}
// Local server standing in for the libretro host.
function serve(handler) {
  return new Promise((res) => { const s = http.createServer(handler); s.listen(0, '127.0.0.1', () => res({ s, url: `http://127.0.0.1:${s.address().port}` })); });
}

test('on by default (owner decision): fetch runs without any opt-in step', async () => {
  let called = 0;
  const { make } = setup({ createJob: () => { called++; return { promise: Promise.resolve([]), cancel() {} }; } });
  const a = make();
  assert.strictEqual(a.getState().enabled, true);
  const r = await a.fetchForGame({ id: 'g1', system: 'ps1', path: 'x.bin', title: 'X' });
  assert.notStrictEqual(r.status, 'disabled', 'no opt-in step any more');
  assert.strictEqual(called, 1, 'the fetch job ran');
});

test('disable is sticky; enable restores without any gate', () => {
  const { make } = setup();
  const a = make();
  assert.strictEqual(a.getState().enabled, true, 'default on');
  assert.strictEqual(a.disable().ok, true);
  assert.strictEqual(a.getState().enabled, false);
  assert.strictEqual(make().getState().enabled, false, 'disable persists across restarts');
  assert.strictEqual(a.enable().ok, true);
  assert.strictEqual(a.getState().enabled, true);
  assert.ok(make().getState().enabled, 'persists across restarts');
});

test('notice says the key facts and follows the voice rules', () => {
  const t = NOTICE_AR.body.join(' ');
  assert.match(t, /ملك الشركات/);
  assert.match(t, /libretro-thumbnails/);
  assert.match(t, /مالهاش رخصة/);
  assert.match(t, /مش بشحنها/);
  assert.doesNotMatch(t + NOTICE_AR.accept + NOTICE_AR.decline, /!|[\u{1F300}-\u{1FAFF}]/u);
});

test('downloads one cover on demand from a name match, caches it, second call is cached', async () => {
  const hits = [];
  const { s, url } = await serve((req, res) => {
    hits.push(decodeURIComponent(req.url));
    if (decodeURIComponent(req.url).endsWith('/Named_Boxarts/Crash Bandicoot (USA).png')) { res.writeHead(200); res.end(PNG); } else { res.writeHead(404); res.end(); }
  });
  try {
    const { make } = setup();
    const a = make({ createJob: (g, o) => covers.createJob(g, { ...o, baseUrl: url, retries: 0 }) });
    a.enable({ acknowledged: true });
    const game = { id: 'abc123', system: 'ps1', path: 'D:/g/Crash Bandicoot (USA).bin', title: 'Crash Bandicoot' };
    const r = await a.fetchForGame(game);
    assert.strictEqual(r.status, 'found');
    assert.ok(fs.existsSync(r.file));
    assert.ok(hits.some(h => h.startsWith('/Sony - PlayStation/Named_Boxarts/')));
    const n = hits.length;
    const r2 = await a.fetchForGame(game);
    assert.strictEqual(r2.status, 'cached');
    assert.strictEqual(hits.length, n, 'no second request');
    assert.deepStrictEqual(a.cacheInfo().count, 1);
  } finally { s.close(); }
});

test('unsupported system makes no request; missing cover is notfound', async () => {
  const { s, url } = await serve((req, res) => { res.writeHead(404); res.end(); });
  try {
    const { make } = setup();
    const a = make({ createJob: (g, o) => covers.createJob(g, { ...o, baseUrl: url, retries: 0 }) });
    a.enable({ acknowledged: true });
    assert.strictEqual((await a.fetchForGame({ id: 'sw1', system: 'switch', path: 'a.nsp', title: 'A' })).status, 'unsupported');
    assert.strictEqual((await a.fetchForGame({ id: 'p1', system: 'ps2', path: 'Nope.iso', title: 'Nope' })).status, 'notfound');
  } finally { s.close(); }
});

test('same game requested twice at once makes one job', async () => {
  let jobs = 0;
  const { make, dir } = setup();
  const a = make({ createJob: (g, o) => { jobs++; const p = new Promise(r => setTimeout(() => { const f = path.join(o.destDir, g[0].id + '.png'); fs.mkdirSync(o.destDir, { recursive: true }); fs.writeFileSync(f, PNG); r([{ id: g[0].id, status: 'found', file: f }]); }, 20)); return { promise: p, cancel() {} }; } });
  a.enable({ acknowledged: true });
  const g = { id: 'dup1', system: 'ps1', path: 'a.bin', title: 'A' };
  const [x, y] = await Promise.all([a.fetchForGame(g), a.fetchForGame(g)]);
  assert.strictEqual(jobs, 1);
  assert.strictEqual(x.status, 'found'); assert.strictEqual(y.status, 'found');
  void dir;
});

test('unsafe ids are refused (no path traversal)', async () => {
  const { make } = setup({ createJob: () => { throw new Error('should not run'); } });
  const a = make(); a.enable({ acknowledged: true });
  assert.strictEqual((await a.fetchForGame({ id: '../evil', system: 'ps1', path: 'a', title: 'a' })).status, 'bad-id');
  assert.strictEqual(a.removeCover('../x'), false);
  assert.strictEqual(a.resolveCover('../x'), null);
});

test('own image wins over automatic cover', () => {
  const { make, own, dir } = setup();
  const a = make();
  fs.mkdirSync(path.join(dir, 'auto'), { recursive: true }); fs.mkdirSync(own, { recursive: true });
  fs.writeFileSync(path.join(dir, 'auto', 'g.png'), PNG);
  assert.strictEqual(a.resolveCover('g', own).source, 'auto');
  fs.writeFileSync(path.join(own, 'g.jpg'), 'x');
  assert.strictEqual(a.resolveCover('g', own).source, 'own');
  assert.strictEqual(a.resolveCover('none', own), null);
});

test('remove one, remove all, disable with cache removal; own covers untouched', () => {
  const { make, own, dir } = setup();
  const a = make(); a.enable({ acknowledged: true });
  const auto = path.join(dir, 'auto'); fs.mkdirSync(auto, { recursive: true }); fs.mkdirSync(own, { recursive: true });
  for (const n of ['a.png', 'b.png', 'c.jpg']) fs.writeFileSync(path.join(auto, n), PNG);
  fs.writeFileSync(path.join(auto, 'keep.txt'), 'not ours');
  fs.writeFileSync(path.join(own, 'a.png'), PNG);
  assert.strictEqual(a.cacheInfo().count, 3);
  a.removeCover('a');
  assert.strictEqual(a.cacheInfo().count, 2);
  assert.strictEqual(a.removeAll().removed, 2);
  assert.strictEqual(a.cacheInfo().count, 0);
  assert.ok(fs.existsSync(path.join(auto, 'keep.txt')));
  assert.ok(fs.existsSync(path.join(own, 'a.png')));
  fs.writeFileSync(path.join(auto, 'd.png'), PNG);
  const d = a.disable({ removeCache: true });
  assert.strictEqual(d.removed, 1);
  assert.strictEqual(a.getState().enabled, false);
});

test('disable keeps cache by default and stops further fetches', async () => {
  const { make, dir } = setup();
  const a = make(); a.enable({ acknowledged: true });
  fs.mkdirSync(path.join(dir, 'auto'), { recursive: true }); fs.writeFileSync(path.join(dir, 'auto', 'k.png'), PNG);
  a.disable();
  assert.strictEqual(a.cacheInfo().count, 1);
  assert.strictEqual((await a.fetchForGame({ id: 'k', system: 'ps1', path: 'k', title: 'k' })).status, 'disabled');
});

test('network failure gives error, not a crash', async () => {
  const { make } = setup();
  const a = make({ createJob: (g, o) => covers.createJob(g, { ...o, baseUrl: 'http://127.0.0.1:1', retries: 0, timeoutMs: 500 }) });
  a.enable({ acknowledged: true });
  assert.strictEqual((await a.fetchForGame({ id: 'n1', system: 'ps1', path: 'a.bin', title: 'A' })).status, 'error');
});
