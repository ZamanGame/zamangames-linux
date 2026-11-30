const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { createHash } = require('crypto'); const { execFileSync } = require('child_process');
const m = require('../main/update-download');

// Build a real tiny zip on disk so run() exercises the real extractor.
function mkZip(dir, files) {
  const src = path.join(dir, 'zipsrc'); fs.mkdirSync(src, { recursive: true });
  for (const [n, c] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(src, n)), { recursive: true }); fs.writeFileSync(path.join(src, n), c); }
  const zip = path.join(dir, 'a.zip');
  // Windows names the launcher python.exe, Linux python3; allow PYTHON to override both.
  const py = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
  execFileSync(py, ['-c', 'import sys,zipfile;z=zipfile.ZipFile(sys.argv[1],"w");[z.write(sys.argv[2]+"/"+n,n) for n in sys.argv[3:]];z.close()', zip, src, ...Object.keys(files)]);
  return zip;
}
const exeBytes = Buffer.from('fake-setup-exe');
const exeSha = createHash('sha256').update(exeBytes).digest('hex');
const RELEASE = (tag) => ({ tag_name: 'v' + tag, assets: [
  { name: 'ZamanGames-Windows-v' + tag + '.zip', browser_download_url: 'https://github.com/ZamanGame/zamangames-releases/releases/download/v' + tag + '/z.zip' },
  { name: 'ZamanGames-Windows-v' + tag + '.zip.sha256', browser_download_url: 'https://github.com/ZamanGame/zamangames-releases/releases/download/v' + tag + '/s.sha256' },
  { name: 'ZamanGames-Full-v' + tag + '.zip', browser_download_url: 'https://github.com/ZamanGame/zamangames-releases/releases/download/v' + tag + '/f.zip' },
  { name: 'ZamanGames-Setup-Full-' + tag + '.exe.sha256', browser_download_url: 'https://github.com/ZamanGame/zamangames-releases/releases/download/v' + tag + '/fs.sha256' },
] });
function mkFetch(zipBytes, shaText) {
  return async (url) => {
    if (url.startsWith('https://api.github.com/')) return { ok: true, json: async () => RELEASE('9.9.9') };
    const data = url.endsWith('.sha256') ? Buffer.from(shaText) : zipBytes;
    return { ok: true, status: 200, text: async () => data.toString('utf8'), headers: { get: (k) => (k === 'content-length' ? String(data.length) : null) },
      body: { getReader: () => { let d = false; return { read: async () => (d ? { done: true } : (d = true, { done: false, value: new Uint8Array(data) })) }; } } };
  };
}

test('parseSha accepts sidecar formats, rejects junk', () => {
  assert.equal(m.parseSha(exeSha + '  ZamanGames-Setup-9.9.9.exe'), exeSha);
  assert.equal(m.parseSha('  ' + exeSha.toUpperCase()), exeSha);
  assert.equal(m.parseSha('not-a-hash'), null);
});
test('pickAssets finds the zip and standalone sha256 by name', () => {
  const a = m.pickAssets(RELEASE('9.9.9'));
  assert.ok(a.zipUrl.endsWith('/z.zip')); assert.ok(a.shaUrl.endsWith('/s.sha256')); assert.equal(a.tag, '9.9.9');
  assert.equal(m.pickAssets({ tag_name: 'v1', assets: [] }), null);
});
test('pickAssets selects Full-edition zip and sidecar, never the Lite ones', () => {
  const full = { tag_name: 'v9.9.9', assets: [
    { name: 'ZamanGames-Windows-v9.9.9.zip', browser_download_url: 'https://github.com/x/lite.zip' },
    { name: 'ZamanGames-Windows-v9.9.9.zip.sha256', browser_download_url: 'https://github.com/x/lite.sha256' },
    { name: 'ZamanGames-Full-v9.9.9.zip', browser_download_url: 'https://github.com/x/full.zip' },
    { name: 'ZamanGames-Setup-Full-9.9.9.exe.sha256', browser_download_url: 'https://github.com/x/full.sha256' },
  ] };
  const a = m.pickAssets(full, 'full');
  assert.ok(a.zipUrl.endsWith('/full.zip')); assert.ok(a.shaUrl.endsWith('/full.sha256'));
  const l = m.pickAssets(full, 'lite');
  assert.ok(l.zipUrl.endsWith('/lite.zip')); assert.ok(l.shaUrl.endsWith('/lite.sha256'));
});
test('host allowlist: github hosts only, https only', () => {
  assert.equal(m.hostOk('https://github.com/a'), true);
  assert.equal(m.hostOk('https://release-assets.githubusercontent.com/x'), true);
  assert.equal(m.hostOk('https://evil.example/a.zip'), false);
  assert.equal(m.hostOk('http://github.com/a'), false);
});
test('run: portable zip verified by its own sha256 -> ready with the staged app tree', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ud-'));
  const src = path.join(dir, 'portable-src');
  fs.mkdirSync(path.join(src, 'ZamanGames-Windows-v9.9.9'), { recursive: true });
  fs.writeFileSync(path.join(src, 'ZamanGames-Windows-v9.9.9', 'ZamanGames.exe'), exeBytes);
  const py = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
  const zip = path.join(dir, 'p.zip');
  execFileSync(py, ['-c', 'import sys,zipfile,os;z=zipfile.ZipFile(sys.argv[1],"w");[z.write(os.path.join(r,f),os.path.relpath(os.path.join(r,f),sys.argv[2])) for r,_,fs2 in os.walk(sys.argv[2]) for f in fs2];z.close()', zip, src]);
  const zipSha = createHash('sha256').update(fs.readFileSync(zip)).digest('hex');
  const r = await m.run(dir, () => {}, { fetch: mkFetch(fs.readFileSync(zip), zipSha + '  ZamanGames-Windows-v9.9.9.zip'), current: '1.3.2' });
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.version, '9.9.9');
  assert.equal(r.portable, true);
  assert.ok(fs.existsSync(r.exe)); assert.ok(r.exe.endsWith(path.join('app', 'ZamanGames.exe')));
  assert.deepEqual(fs.readFileSync(r.exe), exeBytes);
});
test('run: portable zip whose hash differs from the sidecar stops everything', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ud-'));
  const zip = mkZip(dir, { 'ZamanGames-Windows-v9.9.9/ZamanGames.exe': exeBytes });
  const r = await m.run(dir, () => {}, { fetch: mkFetch(fs.readFileSync(zip), '0'.repeat(64)), current: '1.3.2' });
  assert.equal(r.ok, false); assert.equal(r.error, 'hash_mismatch');
});
test('run: portable zip without the launcher exe is refused', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ud-'));
  const zip = mkZip(dir, { 'ZamanGames-Windows-v9.9.9/README.txt': 'nope' });
  const zipSha = createHash('sha256').update(fs.readFileSync(zip)).digest('hex');
  const r = await m.run(dir, () => {}, { fetch: mkFetch(fs.readFileSync(zip), zipSha), current: '1.3.2' });
  assert.equal(r.ok, false); assert.equal(r.error, 'no_exe');
});
test('run: Full edition extracts and verifies the Full-named setup', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ud-full-'));
  const zip = mkZip(dir, { 'ZamanGames-Setup-Full-9.9.9.exe': exeBytes, 'ZamanGames-Setup-Full-9.9.9.exe.sha256': exeSha + '  ZamanGames-Setup-Full-9.9.9.exe' });
  const r = await m.run(dir, () => {}, { fetch: mkFetch(fs.readFileSync(zip), exeSha + '  ZamanGames-Setup-Full-9.9.9.exe'), current: '1.3.2', edition: 'full' });
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.version, '9.9.9');
  assert.ok(path.basename(r.setup).startsWith('ZamanGames-Setup-Full-'));
  assert.ok(m.maxBytes('full') > m.maxBytes('lite'), 'Full update zip has its own size cap');
});
test('run: refuses when the release is not newer than the app', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ud-'));
  const r = await m.run(dir, () => {}, { fetch: mkFetch(Buffer.from('x'), exeSha), current: '9.9.9' });
  assert.equal(r.error, 'not_newer');
});
test('renderer: the download IPC is only reachable from the consent dialog', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'ui', 'update-notice.js'), 'utf8');
  const starts = [...src.matchAll(/update:dl:start/g)];
  assert.equal(starts.length, 1, 'exactly one start call');
  const consentIdx = src.indexOf('function showConsent');
  assert.ok(consentIdx >= 0 && starts[0].index > consentIdx, 'start lives inside showConsent');
  assert.ok(src.includes('upDlBody'), 'plain consent wording key present');
  assert.ok(src.includes('update:dl:install'), 'install path present');
});

// Single-exe publish (no zip asset): the updater must take the bare Setup exe.
const RELEASE_BARE = (tag) => ({ tag_name: 'v' + tag, assets: [
  { name: 'ZamanGames-Setup-Full-' + tag + '.exe', browser_download_url: 'https://github.com/ZamanGame/zamangames-releases/releases/download/v' + tag + '/ZamanGames-Setup-Full-' + tag + '.exe' },
  { name: 'ZamanGames-Setup-Full-' + tag + '.exe.sha256', browser_download_url: 'https://github.com/ZamanGame/zamangames-releases/releases/download/v' + tag + '/s.sha256' },
] });
function mkFetchBare(exeData, shaText, tag) {
  return async (url) => {
    if (url.startsWith('https://api.github.com/')) return { ok: true, json: async () => RELEASE_BARE(tag) };
    const data = url.endsWith('.sha256') ? Buffer.from(shaText) : exeData;
    return { ok: true, status: 200, text: async () => data.toString('utf8'), headers: { get: (k) => (k === 'content-length' ? String(data.length) : null) },
      body: { getReader: () => { let d = false; return { read: async () => (d ? { done: true } : (d = true, { done: false, value: new Uint8Array(data) })) }; } } };
  };
}
test('pickAssets: no zip on a Lite release is a hard fail (the bare-exe fallback is Full-only)', () => {
  assert.equal(m.pickAssets(RELEASE_BARE('9.9.9')), null);
  const a = m.pickAssets(RELEASE_BARE('9.9.9'), 'full');
  assert.equal(a.bare, true); assert.ok(a.exeUrl.endsWith('.exe')); assert.ok(a.shaUrl.endsWith('.sha256'));
  assert.equal(m.pickAssets({ tag_name: 'v1', assets: [] }), null); // neither zip nor exe -> still null
});
test('run() with no zip asset downloads the bare exe, verifies it, never touches the extractor', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zg-ud-bare-'));
  const r = await m.run(dir, null, { fetch: mkFetchBare(exeBytes, exeSha + '  ZamanGames-Setup-9.9.9.exe', '9.9.9'), current: '1.0.0', edition: 'full' });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(fs.readFileSync(r.setup, 'utf8'), 'fake-setup-exe');
  assert.ok(/ZamanGames-Setup-Full-9\.9\.9\.exe$/.test(r.setup));
});
test('run() bare exe with a wrong sidecar hash is refused and deleted', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zg-ud-bare2-'));
  const r = await m.run(dir, null, { fetch: mkFetchBare(exeBytes, '0'.repeat(64), '9.9.9'), current: '1.0.0', edition: 'full' });
  assert.deepEqual(r, { ok: false, error: 'hash_mismatch' });
  assert.equal(fs.readdirSync(dir).filter((f) => f.endsWith('.exe')).length, 0);
});

test('lite size cap fits the real portable zip (about 234 MB with the bundled Sony cores)', () => {
  assert.ok(m.MAX_BYTES >= 300 * 1024 * 1024, 'cap must not reject a 234 MB portable zip');
  assert.ok(m.maxBytes('lite') >= 300 * 1024 * 1024);
});

test('download resumes after a dropped connection (Range) and hashes the whole file', async () => {
  const fs = require('fs'), os = require('os'), path = require('path'), { createHash } = require('crypto');
  const data = Buffer.alloc(300000, 7); data[5] = 9;
  const dest = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'dl-')), 'f.zip');
  let calls = 0; const ranges = [];
  const fetch = async (url, o) => {
    calls++; ranges.push(o.headers.Range || null);
    if (calls === 1) {
      let sent = false; const body = new ReadableStream({ pull(c) { if (!sent) { sent = true; c.enqueue(new Uint8Array(data.subarray(0, 100000))); } else c.error(new Error('ECONNRESET')); } });
      return new Response(body, { status: 200, headers: { 'content-length': String(data.length) } });
    }
    const from = Number(/bytes=(\d+)-/.exec(o.headers.Range)[1]);
    return new Response(data.subarray(from), { status: 206, headers: { 'content-length': String(data.length - from) } });
  };
  const h = await m.download('https://github.com/ZamanGame/zamangames-releases/releases/download/v9/x.zip', dest, null, { fetch, edition: 'lite', retryDelayMs: 1 });
  assert.equal(h, createHash('sha256').update(data).digest('hex'));
  assert.equal(calls, 2); assert.ok(ranges[1] && ranges[1].startsWith('bytes='));
  assert.equal(fs.statSync(dest).size, data.length);
});

test('a 404 is fatal (no retry loop)', async () => {
  let calls = 0;
  await assert.rejects(m.download('https://github.com/ZamanGame/zamangames-releases/x.zip', '/tmp/zz-none.zip', null, { fetch: async () => { calls++; return new Response('', { status: 404 }); }, edition: 'lite', retryDelayMs: 1 }), /http_404/);
  assert.equal(calls, 1);
});
