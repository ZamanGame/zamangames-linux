// v1.0.2 freeze fixes: view switches must never rescan, big scans must not block the
// event loop, and the crash/hang log must work. (Report: app froze on grid<->list and
// on opening a game's dialog right after the first-run wizard.)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gh-f102-'));
process.env.GH_USERDATA = path.join(root, 'ud');
const ctx = require('../main/ctx');
const storage = require('../main/storage');
const scanner = require('../main/scanner');
const applog = require('../main/applog');

function mkRoms(n) {
  const dir = fs.mkdtempSync(path.join(root, 'roms-'));
  for (let i = 0; i < n; i++) fs.writeFileSync(path.join(dir, `Game Number ${i} (USA).md`), `rom-${i}`);
  return dir;
}

test('view switch (display mode) is a UI-only settings key: never triggers a rescan', () => {
  const ipc = fs.readFileSync(path.join(__dirname, '..', 'main', 'ipc.js'), 'utf8');
  const m = ipc.match(/const UI_ONLY = new Set\(\[([^\]]+)\]\)/);
  assert.ok(m, 'UI_ONLY set exists');
  const keys = m[1].match(/'([a-zA-Z]+)'/g).map((s) => s.replace(/'/g, ''));
  assert.ok(keys.includes('display'), "'display' (grid/list/rail/tv) must not rescan on every switch");
});

test('buildGamesAsync output is identical to sync buildGames', async () => {
  const dir = mkRoms(40);
  storage.load();
  ctx.store.settings.systems = { genesis: { romsDir: dir } };
  ctx.store.settings.display = { mode: 'list' };
  const { SYSTEMS } = require('../src/systems');
  const sys = SYSTEMS.find((s) => s.id === 'genesis');
  const per = [{ sys, files: fs.readdirSync(dir).map((f) => ({ path: path.join(dir, f), size: 1 })) }];
  const syncOut = scanner.buildGames(per);
  const asyncOut = await scanner.buildGamesAsync(per);
  assert.deepStrictEqual(asyncOut.map((g) => g.id).sort(), syncOut.map((g) => g.id).sort());
  assert.strictEqual(asyncOut.length, 40);
});

test('a big scanAsync yields to the event loop (the window never freezes mid-scan)', async () => {
  const dir = mkRoms(600);
  storage.load();
  ctx.store.settings.systems = { genesis: { romsDir: dir } };
  let ticks = 0, done = false;
  (async function spin() { while (!done) { await new Promise((r) => setImmediate(r)); ticks++; } })();
  const r = await scanner.scanAsync({ onProgress: () => {} });
  done = true;
  assert.strictEqual(r.count, 600);
  assert.ok(ticks > 0, 'the event loop ran while the scan was in flight');
});

test('the crash/hang log writes readable text lines, rotates, and never throws', () => {
  const dir = fs.mkdtempSync(path.join(root, 'logs-'));
  const f = applog.init(dir);
  assert.ok(f.endsWith('app.log'));
  applog.log('startup', { version: '1.0.2' });
  applog.log('bad', { circular: (() => { const o = {}; o.o = o; return o; })() }); // must not throw
  const lines = fs.readFileSync(f, 'utf8').trim().split('\n');
  assert.match(lines[0], /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d \[startup\] version=1\.0\.2$/);
  // rotation: fill past the cap and re-init
  fs.writeFileSync(f, 'x'.repeat(2700 * 1024));
  applog.init(dir);
  assert.ok(fs.existsSync(path.join(dir, 'app.log.old')), 'rotated to app.log.old');
  applog.log('after-rotate', {});
  assert.ok(fs.readFileSync(f, 'utf8').includes('after-rotate'));
});

test('ipc handlers are timed and logged (slow calls leave evidence)', () => {
  const ipc = fs.readFileSync(path.join(__dirname, '..', 'main', 'ipc.js'), 'utf8');
  assert.ok(ipc.includes("applog.log('ipc.slow'"), 'slow IPC calls are logged');
  assert.ok(ipc.includes("applog.log('ipc.error'"), 'handler errors are logged');
  assert.ok(ipc.includes("h('app:log'"), 'renderer error channel exists');
  assert.ok(ipc.includes('logFile: applog.file()'), 'state exposes the log path for the settings hint');
});

test('main wires renderer hang/crash events and startup into the log', () => {
  const m = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  for (const k of ["applog.init", "renderer.unresponsive", "renderer.responsive", "render-process-gone", "uncaughtException", "unhandledRejection"]) assert.ok(m.includes(k), k);
});

test('emulator installs unpack off the event loop and downloads have a stall timeout', () => {
  const s = fs.readFileSync(path.join(__dirname, '..', 'main', 'handlers', 'emu-install.js'), 'utf8');
  assert.ok(s.includes('await extractAsync('), 'install awaits the async unpack');
  assert.ok(s.includes('extractZipAsync'), 'zip unpack is async');
  assert.ok(s.includes('45000'), 'download stall timeout exists');
  const z = fs.readFileSync(path.join(__dirname, '..', 'src', 'lib', 'zipExtract.cjs'), 'utf8');
  assert.ok(z.includes('extractZipAsync'), 'async extractor exported');
});

test('extractZipAsync matches extractZip on a stored zip', async () => {
  const zlib = require('zlib');
  const { extractZip, extractZipAsync } = require('../src/lib/zipExtract.cjs');
  // Minimal stored (method 0) zip with one file, built by hand.
  const name = Buffer.from('hello.txt');
  const data = Buffer.from('hello world');
  const crcTable = (() => { const t = new Int32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); t[n] = c; } return t; })();
  let c = -1; for (const b of data) c = (c >>> 8) ^ crcTable[(c ^ b) & 0xFF]; const crc = (c ^ -1) >>> 0;
  const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(0, 8); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(name.length, 26);
  const cd = Buffer.alloc(46); cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt32LE(crc, 16); cd.writeUInt32LE(data.length, 20); cd.writeUInt32LE(data.length, 24); cd.writeUInt16LE(name.length, 28); cd.writeUInt32LE(0, 42);
  const local = Buffer.concat([lh, name, data]);
  const cdFull = Buffer.concat([cd, name]);
  const eocd = Buffer.alloc(22); eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(1, 8); eocd.writeUInt16LE(1, 10); eocd.writeUInt32LE(cdFull.length, 12); eocd.writeUInt32LE(local.length, 16);
  const zip = Buffer.concat([local, cdFull, eocd]);
  const dir = fs.mkdtempSync(path.join(root, 'zip-'));
  const zp = path.join(dir, 't.zip'); fs.writeFileSync(zp, zip);
  const d1 = path.join(dir, 'a'), d2 = path.join(dir, 'b');
  extractZip(zp, d1); await extractZipAsync(zp, d2);
  assert.strictEqual(fs.readFileSync(path.join(d2, 'hello.txt'), 'utf8'), 'hello world');
  assert.deepStrictEqual(fs.readdirSync(d2), fs.readdirSync(d1));
});

test('PS3 firmware button opens the official direct PUP link first, Sony page as fallback', () => {
  const s = fs.readFileSync(path.join(__dirname, '..', 'main', 'handlers', 'ps3-fw.js'), 'utf8');
  assert.ok(s.includes('dus01.ps3.update.playstation.net') && s.includes('PS3UPDAT.PUP'), 'direct official Sony link is the primary');
  assert.ok(s.includes('[SONY_PS3_FW_DIRECT, SONY_PS3_FW_PAGE]') && s.includes('shell.openExternal(u)'), 'support page stays the fallback');
  // The download itself lives in main/ps3-fw-download.js (one-click firmware, owner decision 2026-11-29); this handler file has none.
  assert.ok(!/fetch\(|https?\.get/.test(s), 'no firmware download code');
});
