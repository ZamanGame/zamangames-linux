// B2 tests: node --test tests/scanner.test.js (no Electron)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gh-b2-'));
process.env.GH_USERDATA = path.join(root, 'ud');
const ctx = require('../main/ctx');
const storage = require('../main/storage');
const scanner = require('../main/scanner');
const covers = require('../main/covers');
const { cleanTitle } = scanner;

test('cleanTitle: region, revision, disc tags and trailing ", The"', () => {
  assert.strictEqual(cleanTitle('/x/Sonic_The_Hedgehog (USA) [!].md'), 'Sonic The Hedgehog');
  assert.strictEqual(cleanTitle('Legend of Zelda, The - A Link to the Past (USA) (Rev 1).md'), 'The Legend of Zelda - A Link to the Past');
  assert.strictEqual(cleanTitle('Final Fantasy VII (USA) (Disc 1).cue'), 'Final Fantasy VII');
  assert.strictEqual(cleanTitle('Tekken 3 Rev A.iso'), 'Tekken 3');
  assert.strictEqual(cleanTitle('Game v1.1.a26'), 'Game');
  assert.deepStrictEqual(scanner.regionsOf('Game (USA, Europe) (Rev 1).md'), ['USA', 'Europe']);
});

test('libretro name rules and URL building', () => {
  assert.strictEqual(covers.libretroName("Q*Bert's Qubes (USA)"), "Q_Bert's Qubes (USA)");
  assert.strictEqual(covers.libretroName('A&B: C/D?E<F>G|H\\I`J'), 'A_B_ C_D_E_F_G_H_I_J');
  assert.strictEqual(covers.buildUrl('https://thumbnails.libretro.com/', 'Sega - Mega Drive - Genesis', 'Sonic The Hedgehog (USA, Europe)'),
    'https://thumbnails.libretro.com/Sega%20-%20Mega%20Drive%20-%20Genesis/Named_Boxarts/Sonic%20The%20Hedgehog%20(USA%2C%20Europe).png');
  assert.strictEqual(covers.folderFor('switch'), null);
  assert.strictEqual(covers.folderFor('ps1'), 'Sony - PlayStation');
  const c = covers.candidateNames('/r/Legend of Zelda.md', 'The Legend of Zelda');
  assert.ok(c.includes('Legend of Zelda, The (USA)') || c.includes('Legend of Zelda (USA)'));
  assert.strictEqual(c[0], 'Legend of Zelda');
});

function mkRoms(dir, n, ext = 'a26') {
  fs.mkdirSync(dir, { recursive: true });
  for (let i = 0; i < n; i++) {
    const sub = path.join(dir, 'sub' + (i % 50)); if (i < 50) fs.mkdirSync(sub, { recursive: true });
    fs.writeFileSync(path.join(sub, `Game ${i} (USA).${ext}`), 'x');
  }
}

test('5,000 fake files scan quickly, async, without blocking the event loop', async () => {
  const d = path.join(root, 'big'); mkRoms(d, 5000);
  storage.load(); ctx.store.settings.systems.atari = { romsDir: d };
  let maxGap = 0, last = Date.now(); const iv = setInterval(() => { const n = Date.now(); maxGap = Math.max(maxGap, n - last); last = n; }, 5);
  const t = Date.now(); const events = [];
  const r = await scanner.scanAsync({ onProgress: (e) => events.push(e) });
  clearInterval(iv);
  assert.strictEqual(r.count, 5000); assert.strictEqual(ctx.games.length, 5000);
  // Windows CI runners can be busy with antivirus/build I/O; keep the regression guard
  // meaningful (a healthy scan here takes ~0.7 s) without failing on a loaded machine.
  assert.ok(Date.now() - t < 4000, 'took ' + (Date.now() - t));
  assert.ok(maxGap < 800, 'event loop blocked ' + maxGap + 'ms');
  assert.ok(events.length && events[events.length - 1].done === true);
  console.log(`# scan 5000 files: ${Date.now() - t} ms, max loop gap ${maxGap} ms`);
});

test('incremental scan only re-reads changed folders', async () => {
  const d = path.join(root, 'big');
  scanner.resetCache();
  const full = await scanner.scanAsync({ incremental: true });
  assert.ok(full.stats.dirsRead >= 51);
  const same = await scanner.scanAsync({ incremental: true });
  assert.strictEqual(same.stats.dirsRead, 0);
  assert.ok(same.stats.dirsReused >= 51);
  fs.writeFileSync(path.join(d, 'sub7', 'New Game.a26'), 'x');
  const future = new Date(Date.now() + 5000); fs.utimesSync(path.join(d, 'sub7'), future, future);
  const inc = await scanner.scanAsync({ incremental: true });
  assert.strictEqual(inc.stats.dirsRead, 1);
  assert.strictEqual(inc.count, 5001);
  assert.ok(ctx.games.some(g => g.title === 'New Game'));
});

test('scanAsync and sync scan agree', async () => {
  const a = (await scanner.scanAsync({})).count; const b = scanner.scan().length;
  assert.strictEqual(a, b);
});

test('.m3u groups discs into one game, and duplicates are reported', async () => {
  const d = path.join(root, 'ps1'); fs.mkdirSync(d, { recursive: true });
  for (const f of ['FF7 (Disc 1).cue', 'FF7 (Disc 1).bin', 'FF7 (Disc 2).cue', 'FF7 (Disc 2).bin', 'Crash.chd', 'Crash (Rev 1).chd'])
    fs.writeFileSync(path.join(d, f), 'x');
  fs.writeFileSync(path.join(d, 'FF7.m3u'), 'FF7 (Disc 1).cue\nFF7 (Disc 2).cue\n');
  ctx.store.settings.systems = { ps1: { romsDir: d } };
  await scanner.scanAsync({});
  assert.deepStrictEqual(ctx.games.map(g => g.title).sort(), ['Crash', 'Crash', 'FF7']);
  const info = scanner.getInfo();
  assert.strictEqual(info.groups.length, 1); assert.strictEqual(info.groups[0].discs.length, 2);
  assert.strictEqual(info.duplicates.length, 1); assert.strictEqual(info.duplicates[0].title, 'Crash');
  scanner.scan();
  assert.deepStrictEqual(ctx.games.map(g => g.title).sort(), ['Crash', 'Crash', 'FF7']);
});

test('cached covers are found offline by game id', async () => {
  const d = path.join(root, 'a2'); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'Pitfall.a26'), 'x');
  ctx.store.settings.systems = { atari: { romsDir: d } };
  scanner.scan(); const g = ctx.games[0]; assert.strictEqual(g.cover, null);
  fs.mkdirSync(storage.COVERS(), { recursive: true }); fs.writeFileSync(path.join(storage.COVERS(), g.id + '.png'), 'png');
  scanner.scan(); assert.strictEqual(ctx.games[0].cover, path.join(storage.COVERS(), g.id + '.png'));
});

// ---- download against a local fixture server ----
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);
function fixture(handler) {
  return new Promise(res => { const hits = []; const s = http.createServer((q, r) => { hits.push(decodeURIComponent(q.url)); handler(q, r, hits); });
    s.listen(0, '127.0.0.1', () => res({ s, hits, url: 'http://127.0.0.1:' + s.address().port })); });
}
const G = (id, system, name) => ({ id, system, path: `/roms/${name}.md`, title: name.replace(/ \(.*\)/, '') });

test('download: found / notfound / unsupported, PNG saved, max 4 parallel', async () => {
  let cur = 0, peak = 0;
  const fx = await fixture((q, r, hits) => {
    cur++; peak = Math.max(peak, cur);
    setTimeout(() => {
      cur--;
      const u = decodeURIComponent(q.url);
      if (u.startsWith('/Sega - Mega Drive - Genesis/Named_Boxarts/Game') && u.endsWith('.png')) { r.writeHead(200, { 'content-type': 'image/png' }); r.end(PNG); }
      else { r.writeHead(404); r.end('no'); }
    }, 30);
  });
  const dest = path.join(root, 'cov1'); const events = [];
  const games = [...Array.from({ length: 10 }, (_, i) => G('g' + i, 'genesis', `Game ${i} (USA)`)), G('nf', 'genesis', 'Unknown Thing (USA)'), G('sw', 'switch', 'Zelda')];
  const job = covers.createJob(games, { baseUrl: fx.url, destDir: dest, backoffMs: 5, onProgress: e => events.push(e) });
  const res = await job.promise; fx.s.close();
  const by = Object.fromEntries(res.map(r => [r.id, r]));
  assert.strictEqual(by.g3.status, 'found'); assert.ok(fs.readFileSync(by.g3.file).equals(PNG));
  assert.strictEqual(by.nf.status, 'notfound'); assert.strictEqual(by.sw.status, 'unsupported');
  assert.ok(peak <= 4, 'peak ' + peak);
  assert.strictEqual(events.length, 12); assert.strictEqual(events[events.length - 1].done, 12);
  assert.ok(!fx.hits.some(u => u.includes('Zelda')), 'switch must not hit the network');
});

test('download: retries 5xx with backoff, then succeeds', async () => {
  let n = 0;
  const fx = await fixture((q, r) => { if (++n < 3) { r.writeHead(503); r.end(); } else { r.writeHead(200); r.end(PNG); } });
  const res = await covers.createJob([G('r1', 'atari', 'Combat')], { baseUrl: fx.url, destDir: path.join(root, 'cov2'), backoffMs: 5, retries: 3, snaps: false }).promise;
  fx.s.close(); assert.strictEqual(res[0].status, 'found'); assert.strictEqual(n, 3);
});

function pngOfWidth(w, h) {
  const b = Buffer.from(PNG); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return b;
}
test('download: a big Named_Snaps image is saved beside the cover, a small one is not', async () => {
  for (const [w, saved] of [[640, true], [256, false]]) {
    const big = pngOfWidth(w, 480);
    const fx = await fixture((q, r) => { r.writeHead(200); r.end(/Named_Snaps/.test(q.url) ? big : PNG); });
    const dest = path.join(root, 'snap' + w);
    const res = await covers.createJob([G('s' + w, 'atari', 'Combat')], { baseUrl: fx.url, destDir: dest, backoffMs: 5 }).promise;
    fx.s.close(); assert.strictEqual(res[0].status, 'found');
    assert.strictEqual(fs.existsSync(path.join(dest, 'snaps', 's' + w + '.png')), saved, 'snap width ' + w);
  }
});

test('download: non-PNG body is not saved as a cover', async () => {
  const fx = await fixture((q, r) => { r.writeHead(200); r.end('<html>captive portal</html>'); });
  const dest = path.join(root, 'cov3');
  const res = await covers.createJob([G('x1', 'atari', 'Combat')], { baseUrl: fx.url, destDir: dest, backoffMs: 5 }).promise;
  fx.s.close(); assert.strictEqual(res[0].status, 'notfound'); assert.ok(!fs.existsSync(path.join(dest, 'x1.png')));
});

test('download: cancel stops work and marks the rest cancelled', async () => {
  const fx = await fixture((q, r) => { setTimeout(() => { r.writeHead(404); r.end(); }, 200); });
  const games = Array.from({ length: 20 }, (_, i) => G('c' + i, 'atari', 'Game ' + i));
  const job = covers.createJob(games, { baseUrl: fx.url, destDir: path.join(root, 'cov4'), backoffMs: 5 });
  setTimeout(() => job.cancel(), 100);
  const t = Date.now(); const res = await job.promise; fx.s.closeAllConnections && fx.s.closeAllConnections(); fx.s.close();
  assert.ok(Date.now() - t < 1500); assert.strictEqual(res.length, 20);
  assert.ok(res.filter(r => r.status === 'cancelled').length >= 16);
});

test('network blocked: no throw, no hang, per-game error', async () => {
  const dead = await fixture(() => {}); const port = dead.url; dead.s.close();      // nothing listens there any more
  const t = Date.now();
  const res = await covers.createJob([G('e1', 'atari', 'Combat'), G('e2', 'atari', 'Pitfall')], { baseUrl: port, destDir: path.join(root, 'cov5'), backoffMs: 5, retries: 1, timeoutMs: 500 }).promise;
  assert.ok(Date.now() - t < 5000); assert.deepStrictEqual(res.map(r => r.status), ['error', 'error']); assert.ok(res[0].reason);
});

// ---- handler: toggle gate, nothing at startup ----
function fakeIpc() { const m = {}; return { handle: (c, f) => { m[c] = f; }, call: (c, ...a) => m[c]({}, ...a), m }; }
test('handler: cover downloads default on; register stays quiet; disable gates', async () => {
  const dir = path.join(root, 'hh'); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'Combat.a26'), 'x');
  storage.load(); ctx.store.settings.systems.atari = { romsDir: dir }; scanner.scan();
  const orig = http.get, origS = require('https').get; let calls = 0;
  http.get = (...a) => { calls++; return orig(...a); }; require('https').get = (...a) => { calls++; return origS(...a); };
  try {
    const ipc = fakeIpc();
    require('../main/handlers/library').register(ipc, { scan: scanner.scan, ctx, storage });
    assert.strictEqual(calls, 0, 'register must not touch the network');
    assert.strictEqual((await ipc.call('covers:status')).enabled, true, 'default on (owner decision)');
    assert.deepStrictEqual(await ipc.call('covers:download', 'bogus'), { ok: false, reason: 'bad-arguments' });
    assert.strictEqual(calls, 0, 'a bogus call must not touch the network');
    // turning it off gates downloads again, no notice step needed to turn it back on
    assert.deepStrictEqual(await ipc.call('covers:setEnabled', false), { enabled: false });
    assert.deepStrictEqual(await ipc.call('covers:download', 'missing'), { ok: false, reason: 'disabled' });
    assert.deepStrictEqual(await ipc.call('covers:setEnabled', true), { enabled: true });
    assert.strictEqual(ctx.store.settings.library.coversEnabled, true);
    const r = await ipc.call('library:scanAsync', { incremental: false }); assert.strictEqual(r.count, 1);
  } finally { http.get = orig; require('https').get = origS; require('../main/covers-auto-svc').svc().disable({ removeCache: true }); ctx.store.settings.library = { watch: false, coversEnabled: true }; }
});

test('handler: a manual missing tap retries games with a recent cached notfound', async () => {
  // Regression: after one failed run the button looked dead because the notfound cache
  // filtered every uncovered game out of the list. A manual tap is an explicit retry.
  const dir = path.join(root, 'hh2'); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'Combat.a26'), 'x');
  storage.load(); ctx.store.settings.systems = { atari: { romsDir: dir } }; scanner.scan();
  const game = ctx.games.find(g => g.system === 'atari');
  require('../main/kv').writeJson('covers-cache.json', { [game.id]: { status: 'notfound', at: Date.now() } });
  const fx = await fixture((q, r) => { r.writeHead(200, { 'content-type': 'image/png' }); r.end(PNG); });
  covers.testJobOpts = { baseUrl: fx.url, backoffMs: 1, retries: 0, timeoutMs: 2000 };
  try {
    const ipc = fakeIpc();
    require('../main/handlers/library').register(ipc, { scan: scanner.scan, ctx, storage });
    require('../main/covers-auto-svc').svc().enable({ acknowledged: true });
    await ipc.call('covers:setEnabled', true);
    const r = await ipc.call('covers:download', 'missing');
    assert.strictEqual(r.ok, true);
    assert.strictEqual(r.summary.found, 1, 'the cached-notfound game must be retried, not skipped');
    assert.ok(fx.hits.length > 0, 'the fixture server must have been hit');
  } finally {
    delete covers.testJobOpts; fx.s.close();
    require('../main/covers-auto-svc').svc().disable({ removeCache: true });
    try { fs.unlinkSync(path.join(process.env.GH_USERDATA, 'covers-cache.json')); } catch { }
  }
});

test('folder watching triggers a debounced incremental rescan', async () => {
  const dir = path.join(root, 'watch'); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'A.a26'), 'x');
  ctx.store.settings.systems = { atari: { romsDir: dir } };
  await scanner.scanAsync({});
  let changes = 0;
  const n = scanner.startWatching({ debounceMs: 100, onChange: () => { changes++; } });
  if (!n) return scanner.stopWatching();
  for (let i = 0; i < 5; i++) fs.writeFileSync(path.join(dir, `B${i}.a26`), 'x');
  await new Promise(r => setTimeout(r, 1200));
  scanner.stopWatching();
  assert.strictEqual(changes, 1); assert.strictEqual(ctx.games.length, 6);
});

// ---- PS3 content detection: an ISO with /PS3_GAME/PARAM.SFO is PS3 no matter the folder ----
function ps3Rec(name, lba, len, flags) {
  const n = Buffer.from(name, 'ascii');
  const rl = 33 + n.length + (n.length % 2 === 0 ? 1 : 0);
  const b = Buffer.alloc(rl);
  b[0] = rl; b.writeUInt32LE(lba, 2); b.writeUInt32BE(lba, 6);
  b.writeUInt32LE(len, 10); b.writeUInt32BE(len, 14); b[25] = flags;
  b.writeUInt32LE(1, 28); b.writeUInt32BE(1, 30);
  b[32] = n.length; n.copy(b, 33);
  return b;
}
function ps3Sfo(titleId, title) {
  const keys = ['TITLE_ID\0', 'TITLE\0'];
  const vals = [Buffer.from(titleId + '\0\0\0', 'ascii'), Buffer.from(title + '\0', 'ascii')];
  const count = vals.length;
  const keyStart = 20 + count * 16;
  let kp = keyStart; const keyBuf = Buffer.concat(keys.map(k => Buffer.from(k, 'ascii')));
  const dataStart = keyStart + keyBuf.length;
  const b = Buffer.alloc(dataStart + vals.reduce((a, v) => a + v.length, 0));
  b.writeUInt32LE(0x46534600, 0); b.writeUInt32LE(0x101, 4);
  b.writeUInt32LE(keyStart, 8); b.writeUInt32LE(dataStart, 12); b.writeUInt32LE(count, 16);
  let dp = 0;
  vals.forEach((v, i) => {
    const e = 20 + i * 16;
    b.writeUInt16LE(i === 0 ? 0 : keys[0].length, e);
    b.writeUInt16LE(0x0004, e + 2); b.writeUInt32LE(v.length, e + 4); b.writeUInt32LE(Math.max(v.length, 16), e + 8); b.writeUInt32LE(dp, e + 12);
    v.copy(b, dataStart + dp); dp += v.length;
  });
  keyBuf.copy(b, keyStart);
  return b;
}
function ps3Iso(titleId, title) {
  const sfoBuf = ps3Sfo(titleId, title);
  const ROOT = 20, GAME = 21, SFO = 22;
  const gameDir = Buffer.concat([ps3Rec('\x00', GAME, 2048, 2), ps3Rec('\x01', ROOT, 2048, 2), ps3Rec('PARAM.SFO;1', SFO, sfoBuf.length, 0)]);
  const rootDir = Buffer.concat([ps3Rec('\x00', ROOT, 2048, 2), ps3Rec('\x01', ROOT, 2048, 2), ps3Rec('PS3_GAME', GAME, gameDir.length, 2)]);
  const iso = Buffer.alloc(23 * 2048);
  const pvd = 16 * 2048;
  iso[pvd] = 1; iso.write('CD001', pvd + 1, 'ascii'); iso[pvd + 6] = 1;
  ps3Rec('\x00', ROOT, rootDir.length, 2).copy(iso, pvd + 156);
  rootDir.copy(iso, ROOT * 2048); gameDir.copy(iso, GAME * 2048); sfoBuf.copy(iso, SFO * 2048);
  return iso;
}

test('a PS3 ISO in the PS1 folder is reassigned to ps3 and titled from its SFO', () => {
  const d = path.join(root, 'ps1roms'); fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, 'Minecraft PlayStation 3.iso'), ps3Iso('BLES01976', 'Minecraft: PlayStation 3 Edition'));
  fs.writeFileSync(path.join(d, 'Crash Bandicoot.iso'), Buffer.alloc(21 * 2048)); // ordinary unreadable-as-ps3 ISO stays ps1
  storage.load(); ctx.store.settings.systems.ps1 = { romsDir: d };
  const games = scanner.scan();
  const mc = games.find(g => g.path.includes('Minecraft'));
  assert.ok(mc, 'minecraft scanned');
  assert.strictEqual(mc.system, 'ps3');
  // the console-edition suffix is display noise: the card shows the game's name
  assert.strictEqual(mc.title, 'Minecraft');
  const crash = games.find(g => g.path.includes('Crash'));
  assert.strictEqual(crash.system, 'ps1', 'a non-PS3 ISO keeps its folder system');
});

test('cleanPs3Title strips only the console-edition suffix', () => {
  const { cleanPs3Title } = require('../main/scanner');
  assert.equal(cleanPs3Title('Minecraft: PlayStation 3 Edition'), 'Minecraft');
  assert.equal(cleanPs3Title('Minecraft - PlayStation 3 Edition'), 'Minecraft');
  assert.equal(cleanPs3Title('Call of Duty: Black Ops'), 'Call of Duty: Black Ops');
  assert.equal(cleanPs3Title('Gran Turismo 5'), 'Gran Turismo 5');
  assert.equal(cleanPs3Title(null), null);
});

test('auto-cover lookup prefers the cropped front variant', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'main', 'scanner.js'), 'utf8');
  const i = src.indexOf('COVERS_AUTO()');
  assert.ok(i > 0);
  const branch = src.slice(i, i + 400);
  assert.ok(branch.includes('return frontOr(f)'), 'auto branch returns frontOr(f)');
});
