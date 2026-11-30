const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const { createHash } = require('crypto');
const m = require('../main/handlers/emu-install');
const body = Buffer.from('fake-archive-bytes');
const sha = createHash('sha256').update(body).digest('hex');
const mkFetch = (digest) => async (url) => {
  if (url.startsWith('https://api.github.com/')) return { ok: true, json: async () => ({ assets: [{ name: 'duckstation-windows-x64-release.zip', size: body.length, digest: digest, browser_download_url: 'https://github.com/x/y/releases/download/v/a.zip' }] }) };
  return { ok: true, status: 200, headers: { get: (k) => (k === 'content-length' ? String(body.length) : null) }, body: { getReader: () => { let d = false; return { read: async () => (d ? { done: true } : (d = true, { done: false, value: new Uint8Array(body) })) }; } } };
};
const fakeExtract = (type, a, dest) => { fs.mkdirSync(path.join(dest, 'sub'), { recursive: true }); fs.writeFileSync(path.join(dest, 'sub', 'duckstation-qt-x64-ReleaseLTCG.exe'), 'x'); };
test('installs when hash matches and registers the exe', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ei-')); let patched;
  const r = await m.install('duckstation', { fetch: mkFetch('sha256:' + sha), extract: fakeExtract, baseDir: base, patchSettings: (p) => { patched = p; } });
  assert.equal(r.ok, true); assert.ok(fs.existsSync(r.path)); assert.equal(patched.emulators.duckstation.path, r.path); assert.equal(m.status.duckstation.state, 'done');
});
test('refuses on hash mismatch and installs nothing', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ei-'));
  const r = await m.install('duckstation', { fetch: mkFetch('sha256:' + '0'.repeat(64)), extract: fakeExtract, baseDir: base });
  assert.equal(r.ok, false); assert.equal(r.error, 'sha_mismatch'); assert.ok(!fs.existsSync(path.join(base, 'Emulators', 'DuckStation')));
});
test('refuses when no published hash', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ei-'));
  const r = await m.install('duckstation', { fetch: mkFetch(null), extract: fakeExtract, baseDir: base });
  assert.equal(r.error, 'no_hash');
});
test('ppsspp is pinned: install never calls the GitHub release API', async () => {
  // CGNAT/shared IPs rate-limit api.github.com (the old flakiness behind "PSP emulator missing");
  // the pinned route downloads straight from the release asset URL with our own sha256.
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ei-'));
  const f = async (url) => {
    if (String(url).startsWith('https://api.github.com/')) throw new Error('api.github.com must not be called for ppsspp');
    return { ok: true, status: 200, headers: { get: () => null }, body: { getReader: () => { let d = false; return { read: async () => (d ? { done: true } : (d = true, { done: false, value: Buffer.from('tampered') })) }; } } };
  };
  const r = await m.install('ppsspp', { fetch: f, extract: fakeExtract, baseDir: base });
  assert.equal(r.error, 'sha_mismatch'); // served bytes are not the pinned official bytes
  assert.equal(m.CATALOG.ppsspp.pinned, true);
  const pin = require('../data/emulator-pins.json').ppsspp;
  assert.match(pin.parts[0].url, /^https:\/\/github\.com\/hrydgard\/ppsspp\/releases\/download\//);
  assert.match(pin.parts[0].sha256, /^[0-9a-f]{64}$/);
  assert.ok(pin.parts[0].bytes > 1000000);
});
test('host allowlist and unknown ids', async () => {
  assert.equal(m.hostOk('https://evil.example/a.zip'), false); assert.equal(m.hostOk('http://github.com/a'), false); assert.equal(m.hostOk('https://github.com/a'), true);
  assert.equal((await m.install('nope', { baseDir: os.tmpdir() })).error, 'unsupported');
});
test('catalog asset patterns match the official file names', () => {
  assert.ok(m.CATALOG.rpcs3.asset.test('rpcs3-v0.0.43-20663-0ca5eb0e_win64_msvc.7z'));
  assert.ok(m.CATALOG.pcsx2.asset.test('pcsx2-v2.8.2-windows-x64-Qt.7z')); assert.ok(!m.CATALOG.pcsx2.asset.test('pcsx2-v2.8.2-windows-x64-Qt-symbols.7z'));
  assert.ok(m.CATALOG.duckstation.asset.test('duckstation-windows-x64-release.zip')); assert.ok(!m.CATALOG.duckstation.asset.test('duckstation-windows-x64-release-symbols.7z'));
});
test('pinned route: wrong bytes for a pinned emulator are refused; every pin is https on an allowed host with a sha256', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ei-'));
  const f = async () => ({ ok: true, status: 200, headers: { get: () => null }, body: { getReader: () => { let d = false; return { read: async () => (d ? { done: true } : (d = true, { done: false, value: Buffer.from('tampered') })) }; } } });
  const r = await m.install('mgba', { fetch: f, extract: fakeExtract, baseDir: base });
  assert.equal(r.error, 'sha_mismatch'); assert.ok(!fs.existsSync(path.join(base, 'Emulators', 'mGBA')));
  const pins = require('../data/emulator-pins.json');
  for (const id of ['retroarch', 'mgba', 'stella', 'play', 'ppsspp', 'eden']) { assert.ok(m.CATALOG[id].pinned); for (const p of pins[id].parts) { assert.ok(m.hostOk(p.url), p.url); assert.match(p.sha256, /^[0-9a-f]{64}$/); } }
});
test('Eden is pinned from its official stable host and the host allowlist accepts it', () => {
  assert.equal(m.CATALOG.eden.pinned, true);
  assert.equal(m.hostOk('https://stable.eden-emu.dev/v0.2.1/Eden-Windows-v0.2.1-amd64-msvc-standard.zip'), true);
  assert.equal(m.hostOk('https://stable.eden-emu.dev.evil.example/a.zip'), false);
  const p = require('../data/emulator-pins.json').eden.parts[0];
  assert.equal(p.sha256, 'ff498e5da9630216926ac3cbe9fb493b14930665c728a40a8f5b59507fdd7ebf');
  assert.equal(p.bytes, 31319001);
});
test('portable marker is written next to the exe for PCSX2 and DuckStation only', () => {
  assert.equal(m.CATALOG.pcsx2.marker, 'portable.txt'); assert.equal(m.CATALOG.duckstation.marker, 'portable.txt');
  assert.equal(m.CATALOG.ppsspp.marker, undefined); assert.equal(m.CATALOG.rpcs3.marker, undefined);
});

// --- Hardening: partial downloads, retries, cancel, disk space, unicode paths, real zip extraction ---
const { deflateRawSync } = require('zlib');
const noWait = async () => {};
const RELEASE_URL = 'https://api.github.com/repos/stenzek/duckstation/releases/latest';
const DL_URL = 'https://github.com/x/y/releases/download/v/a.zip';
const releaseJson = (digest, size) => ({ ok: true, json: async () => ({ assets: [{ name: 'duckstation-windows-x64-release.zip', size: size === undefined ? body.length : size, digest, browser_download_url: DL_URL }] }) });
const dlRes = (bytes, announcedLen) => ({ ok: true, status: 200, headers: { get: (k) => (k === 'content-length' ? String(announcedLen === undefined ? bytes.length : announcedLen) : null) }, body: { getReader: () => { let d = false; return { read: async () => (d ? { done: true } : (d = true, { done: false, value: new Uint8Array(bytes) })) }; } } });
const tmpLeftovers = () => fs.readdirSync(os.tmpdir()).filter((f) => f.startsWith('zamanemu-'));

test('partial download is detected as incomplete, retried, and a complete retry installs', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ei-')); let dls = 0;
  const f = async (url) => {
    if (url === RELEASE_URL) return releaseJson('sha256:' + sha);
    dls++;
    return dls === 1 ? dlRes(body, body.length + 100) : dlRes(body); // first attempt stops early, second is whole
  };
  const r = await m.install('duckstation', { fetch: f, extract: fakeExtract, baseDir: base, sleep: noWait });
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(dls, 2); assert.ok(fs.existsSync(r.path));
});

test('a download that never completes fails as incomplete, tries 3 times, and leaves nothing behind', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ei-')); let dls = 0; const before = tmpLeftovers();
  const f = async (url) => { if (url === RELEASE_URL) return releaseJson('sha256:' + sha); dls++; return dlRes(body, body.length + 100); };
  const r = await m.install('duckstation', { fetch: f, extract: fakeExtract, baseDir: base, sleep: noWait });
  assert.equal(r.ok, false); assert.equal(r.error, 'incomplete'); assert.equal(dls, 3);
  assert.ok(!fs.existsSync(path.join(base, 'Emulators', 'DuckStation'))); assert.ok(!fs.existsSync(path.join(base, 'Emulators', 'DuckStation.new')));
  assert.deepEqual(tmpLeftovers(), before);
});

test('hash mismatch is a safety stop: the download is never retried', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ei-')); let dls = 0;
  const f = async (url) => { if (url === RELEASE_URL) return releaseJson('sha256:' + '0'.repeat(64)); dls++; return dlRes(body); };
  const r = await m.install('duckstation', { fetch: f, extract: fakeExtract, baseDir: base, sleep: noWait });
  assert.equal(r.error, 'sha_mismatch'); assert.equal(dls, 1);
});

test('no internet surfaces as offline after 3 attempts', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ei-')); let calls = 0;
  const f = async () => { calls++; throw new TypeError('fetch failed'); };
  const r = await m.install('duckstation', { fetch: f, extract: fakeExtract, baseDir: base, sleep: noWait });
  assert.equal(r.error, 'offline'); assert.equal(calls, 3);
  assert.ok(!fs.existsSync(path.join(base, 'Emulators', 'DuckStation')));
});

test('low disk space stops the install before a single byte is downloaded', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ei-')); let dls = 0;
  const f = async (url) => { if (url === RELEASE_URL) return releaseJson('sha256:' + sha); dls++; return dlRes(body); };
  const r = await m.install('duckstation', { fetch: f, extract: fakeExtract, baseDir: base, freeSpace: () => 1024 });
  assert.equal(r.error, 'no_space'); assert.equal(dls, 0);
  assert.ok(!fs.existsSync(path.join(base, 'Emulators', 'DuckStation')));
});

test('cancel mid-download stops the install and cleans up', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ei-')); const before = tmpLeftovers();
  let pending;
  const f = async (url) => {
    if (url === RELEASE_URL) return releaseJson('sha256:' + sha);
    return { ok: true, status: 200, headers: { get: () => null }, body: { getReader: () => ({ read: () => new Promise((res) => { pending = res; }), cancel: async () => { if (pending) { const p = pending; pending = null; p({ done: true }); } } }) } };
  };
  const p = m.install('duckstation', { fetch: f, extract: fakeExtract, baseDir: base, sleep: noWait });
  await new Promise((r) => setTimeout(r, 20)); // let the download start
  assert.equal(m.cancel('duckstation'), true);
  const r = await p;
  assert.equal(r.ok, false); assert.equal(r.error, 'cancelled'); assert.equal(m.status.duckstation.error, 'cancelled');
  assert.ok(!fs.existsSync(path.join(base, 'Emulators', 'DuckStation'))); assert.ok(!fs.existsSync(path.join(base, 'Emulators', 'DuckStation.new')));
  assert.deepEqual(tmpLeftovers(), before);
  assert.equal(m.cancel('duckstation'), false); // nothing running any more
});

test('install into a base path with spaces and Arabic letters', async () => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'ei-'));
  const base = path.join(parent, 'ألعاب زمان تجربة'); fs.mkdirSync(base, { recursive: true });
  let patched;
  const r = await m.install('duckstation', { fetch: mkFetch('sha256:' + sha), extract: fakeExtract, baseDir: base, patchSettings: (x) => { patched = x; } });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.ok(r.path.startsWith(base)); assert.ok(fs.existsSync(r.path)); assert.equal(patched.emulators.duckstation.path, r.path);
});

// Minimal zip builder (stored + deflate entries) so the real extractor runs in tests.
function buildZip(entries) {
  const locals = [], centrals = []; let off = 0;
  for (const e of entries) {
    const nameB = Buffer.from(e.name, 'utf8');
    const store = e.deflate ? deflateRawSync(e.data) : e.data;
    const method = e.deflate ? 8 : 0;
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(method, 8);
    lh.writeUInt32LE(store.length, 18); lh.writeUInt32LE(e.data.length, 22);
    lh.writeUInt16LE(nameB.length, 26); lh.writeUInt16LE(0, 28);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 12); ch.writeUInt16LE(method, 10);
    ch.writeUInt32LE(store.length, 20); ch.writeUInt32LE(e.data.length, 24); ch.writeUInt32LE(e.badCrc ? 1 : require('../src/lib/zipExtract.cjs').crc32(e.data), 16);
    ch.writeUInt16LE(nameB.length, 28); ch.writeUInt16LE(0, 30); ch.writeUInt16LE(0, 32); ch.writeUInt32LE(off, 42);
    locals.push(lh, nameB, store); centrals.push(ch, nameB); off += 30 + nameB.length + store.length;
  }
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(entries.length, 8); eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cd.length, 12); eocd.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, eocd]);
}

test('real zip extraction on a unicode path: stored and deflated entries land and the exe is found', async () => {
  const zip = buildZip([
    { name: 'DuckStation/duckstation-qt-x64-ReleaseLTCG.exe', data: Buffer.concat([Buffer.from('MZ'), Buffer.alloc(5000, 7)]) },
    { name: 'DuckStation/lang/عربي.ini', data: Buffer.from('[ui]'), deflate: true },
  ]);
  const zsha = createHash('sha256').update(zip).digest('hex');
  const f = async (url) => (url === RELEASE_URL ? releaseJson('sha256:' + zsha, zip.length) : dlRes(zip));
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'ei-')); const base = path.join(parent, 'زمان ci');
  const r = await m.install('duckstation', { fetch: f, baseDir: base }); // no deps.extract: the real extractor runs
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.ok(/duckstation-qt.*\.exe$/.test(r.path)); assert.equal(fs.statSync(r.path).size, 5002);
  assert.ok(fs.existsSync(path.join(path.dirname(r.path), 'lang', 'عربي.ini')));
});

test('a zip with a wrong checksum is refused', () => {
  const zip = buildZip([{ name: 'a/b.txt', data: Buffer.from('hello'), badCrc: true }]);
  const f = path.join(os.tmpdir(), 'zg-crc-' + process.pid + '.zip'); fs.writeFileSync(f, zip);
  assert.throws(() => require('../src/lib/zipExtract.cjs').extractZip(f, path.join(os.tmpdir(), 'zg-crc-out-' + process.pid)), /checksum/);
  fs.rmSync(f, { force: true });
});
test('a zip with a path-traversal entry is refused and nothing escapes the destination', async () => {
  const zip = buildZip([{ name: '../هروب-evil.txt', data: Buffer.from('x') }]);
  const zsha = createHash('sha256').update(zip).digest('hex');
  const f = async (url) => (url === RELEASE_URL ? releaseJson('sha256:' + zsha, zip.length) : dlRes(zip));
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ei-'));
  const r = await m.install('duckstation', { fetch: f, baseDir: base });
  assert.equal(r.ok, false); assert.match(r.error, /unsafe path/);
  assert.ok(!fs.existsSync(path.join(base, 'Emulators', 'هروب-evil.txt')));
  assert.ok(!fs.existsSync(path.join(base, 'Emulators', 'DuckStation')));
});

test('bare exe pin (Play! route) keeps the published file name through the real extract path', async () => {
  // Regression: the temp download name used to land in the install dir, so findExe missed it (CI no_exe).
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ei-'));
  m.CATALOG.testexe = { name: 'TestExe', pinned: true, parts: [{ url: 'https://purei.org/downloads/play/stable/9.99/TestExe-x86-64.exe', type: 'exe', sha256: sha, bytes: body.length }], exe: /^TestExe-x86-64\.exe$/i };
  const f = async () => ({ ok: true, status: 200, headers: { get: (k) => (k === 'content-length' ? String(body.length) : null) }, body: { getReader: () => { let d = false; return { read: async () => (d ? { done: true } : (d = true, { done: false, value: new Uint8Array(body) })) }; } } });
  const r = await m.install('testexe', { fetch: f, baseDir: base }); // no deps.extract: the real copy path runs
  assert.equal(r.ok, true); assert.equal(path.basename(r.path), 'TestExe-x86-64.exe'); assert.ok(fs.existsSync(r.path));
  delete m.CATALOG.testexe; delete m.status.testexe;
});
