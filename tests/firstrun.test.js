// First-run QA: a brand-new Windows user - no userData, no Games folders, no emulators, possibly no
// internet - must still come up clean. The whole flow runs here on a path with spaces and Arabic letters,
// because that is the audience. Plain node, no Electron: storage.js redirects through GH_USERDATA.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zg-firstrun-ألعاب '));
process.env.GH_USERDATA = path.join(root, 'userData جديد');
process.env.USERPROFILE = path.join(root, 'profile'); // a clean PC: no %USERPROFILE%\Games tree to adopt
const ctx = require('../main/ctx');
const storage = require('../main/storage');
const pack = require('../src/lib/emulatorPack.cjs');
const emu = require('../main/handlers/emu-install');

test('first launch: storage boots with defaults on an empty non-ASCII userData path', () => {
  storage.load();
  assert.equal(ctx.store.settings.lang, 'ar');
  storage.patchSettings({ theme: 'dark' }); // the first save stamps the schema
  assert.equal(ctx.store.schemaVersion, storage.SCHEMA_VERSION);
  assert.ok(fs.existsSync(storage.DATA())); assert.ok(fs.existsSync(storage.BAK()));
});

test('first launch on a clean PC: no Games folders to adopt and nothing is invented', () => {
  assert.ok(!fs.existsSync(path.join(process.env.USERPROFILE, 'Games')));
  for (const [id, c] of Object.entries(ctx.store.settings.systems)) assert.ok(!c.romsDir, id);
});

test('first launch: no emulator configured, but the catalog lists everything while fully offline', () => {
  assert.deepEqual(ctx.store.settings.emulators, {});
  const list = emu.list();
  for (const id of ['rpcs3', 'pcsx2', 'duckstation', 'ppsspp', 'melonds', 'azahar', 'flycast', 'retroarch', 'mgba', 'stella'])
    assert.ok(list.some((e) => e.id === id), id + ' missing from catalog');
  assert.ok(list.every((e) => typeof e.site === 'string' && e.site.startsWith('https://')));
});

test('folder tree: created from nothing under a path with spaces and Arabic, and a second run creates nothing', () => {
  const rootDir = path.join(root, 'ألعاب زمان');
  const created = pack.ensureFolderTree(rootDir);
  assert.ok(created.length > 0, 'expected folders to be created');
  for (const p of pack.getPlatforms()) for (const d of [p.romDir, p.bios.dir, p.covers.dir])
    assert.ok(fs.existsSync(path.join(rootDir, d)), d);
  assert.deepEqual(pack.ensureFolderTree(rootDir), [], 'second run must be a no-op');
});

test('first install with no internet: fails as offline and leaves no folders, staging dirs or temp files', async () => {
  const base = path.join(root, 'ألعاب زمان');
  const before = fs.readdirSync(os.tmpdir()).filter((f) => f.startsWith('zamanemu-'));
  const offlineFetch = async () => { throw new TypeError('fetch failed'); };
  const r = await emu.install('ppsspp', { fetch: offlineFetch, baseDir: base, sleep: async () => {} });
  assert.equal(r.ok, false); assert.equal(r.error, 'offline');
  assert.ok(!fs.existsSync(path.join(base, 'Emulators', 'PPSSPP')));
  assert.ok(!fs.existsSync(path.join(base, 'Emulators', 'PPSSPP.new')));
  const after = fs.readdirSync(os.tmpdir()).filter((f) => f.startsWith('zamanemu-'));
  assert.deepEqual(after, before);
});
