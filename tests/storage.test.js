// B1 storage tests: schema migration, corrupt-file recovery, atomic writes, export/import, auto-backup.
// Run: npm test   (plain node, temp GH_USERDATA, no Electron)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gh-b1-test-'));
process.env.GH_USERDATA = path.join(root, 'ud');
const ctx = require('../main/ctx');
const storage = require('../main/storage');
const backup = require('../main/handlers/backup');

test('save writes schemaVersion, a .bak, and leaves no .tmp behind', () => {
  storage.load();
  storage.patchSettings({ lang: 'en' });
  storage.patchGame('g1', { fav: true });
  const data = JSON.parse(fs.readFileSync(storage.DATA(), 'utf8'));
  assert.strictEqual(data.schemaVersion, storage.SCHEMA_VERSION);
  assert.ok(fs.existsSync(storage.BAK()));
  assert.ok(!fs.existsSync(storage.DATA() + '.tmp'));
  assert.ok(!fs.existsSync(storage.BAK() + '.tmp'));
});

test('corrupt data.json recovers from .bak without losing favorites', () => {
  storage.load();
  assert.strictEqual(ctx.store.meta.g1.fav, true); // sanity: state from previous test
  fs.writeFileSync(storage.DATA(), '{corrupt!!!');
  storage.load();
  assert.strictEqual(ctx.store.meta.g1.fav, true, 'favorite survived recovery');
  assert.strictEqual(ctx.store.settings.lang, 'en');
  // recovery re-saves, so data.json is valid again
  assert.doesNotThrow(() => JSON.parse(fs.readFileSync(storage.DATA(), 'utf8')));
});

test('a partial .tmp from a killed save never breaks load', () => {
  storage.load();
  fs.writeFileSync(storage.DATA() + '.tmp', '{"settings": partial write'); // simulate kill mid-save
  storage.load();
  assert.strictEqual(ctx.store.meta.g1.fav, true);
  // worse case: data.json itself gone, only .bak and the stale tmp remain
  fs.unlinkSync(storage.DATA());
  fs.writeFileSync(storage.DATA() + '.tmp', 'partial');
  storage.load();
  assert.strictEqual(ctx.store.meta.g1.fav, true);
  assert.ok(fs.existsSync(storage.DATA()), 'data.json restored from .bak');
});

test('settings of removed systems (gc, wii, dolphin) are dropped on load', () => {
  const cur = {
    schemaVersion: storage.SCHEMA_VERSION,
    settings: { systems: { gc: { romsDir: 'D:\\roms\\gc' }, wii: {}, ps1: { romsDir: 'D:\\roms\\ps1' } }, emulators: { dolphin: { path: 'C:\\emu\\d.exe' } }, graphics: { dolphin: { profile: 'quality' } }, doctor: { enabled: { gc: true, wii: true, snes: true } } },
    meta: {},
  };
  fs.writeFileSync(storage.DATA(), JSON.stringify(cur));
  storage.load();
  const st = ctx.store.settings;
  assert.ok(!st.systems.gc && !st.systems.wii && st.systems.ps1, 'gc/wii gone, ps1 kept');
  assert.ok(!st.emulators.dolphin, 'dolphin emulator path gone');
  assert.ok(!st.graphics.dolphin, 'dolphin graphics profile gone');
  assert.deepStrictEqual(st.doctor.enabled, { snes: true });
});

test('a v1.1 data.json (no schemaVersion) migrates without data loss', () => {
  const v11 = {
    settings: { lang: 'ar', theme: 'light', systems: { ps1: { romsDir: 'D:\\roms\\ps1' } }, emulators: {} },
    meta: { g2: { fav: true, plays: 7, seconds: 3600, last: 123 } },
  };
  fs.writeFileSync(storage.DATA(), JSON.stringify(v11));
  storage.load();
  assert.strictEqual(ctx.store.schemaVersion, storage.SCHEMA_VERSION);
  assert.strictEqual(ctx.store.settings.theme, 'light');
  assert.strictEqual(ctx.store.settings.systems.ps1.romsDir, 'D:\\roms\\ps1');
  assert.deepStrictEqual(ctx.store.meta.g2, v11.meta.g2);
  assert.strictEqual(JSON.parse(fs.readFileSync(storage.DATA(), 'utf8')).schemaVersion, storage.SCHEMA_VERSION);
});

test('export then import into an empty userData restores identical settings and meta (incl. covers)', () => {
  process.env.GH_USERDATA = path.join(root, 'ud1');
  storage.load();
  storage.patchSettings({ lang: 'en', theme: 'light', b1: { autoBackup: false } });
  storage.patchSettings({ systems: { ps1: { romsDir: '/x/ps1' } } });
  storage.patchGame('g1', { fav: true });
  ctx.store.meta.g1.plays = 3; ctx.store.meta.g1.seconds = 900; // play time written by the launcher
  fs.mkdirSync(storage.COVERS(), { recursive: true });
  fs.writeFileSync(path.join(storage.COVERS(), 'g1.png'), 'fake-png');
  storage.patchGame('g1', { cover: path.join(storage.COVERS(), 'g1.png') });
  const dest = path.join(root, 'export'); fs.mkdirSync(dest);
  const { dir, covers } = backup.exportBackup(dest);
  assert.strictEqual(covers, 1);
  assert.ok(fs.existsSync(path.join(dir, 'data.json')));
  assert.ok(fs.existsSync(path.join(dir, 'covers', 'g1.png')));
  const exported = JSON.parse(fs.readFileSync(path.join(dir, 'data.json'), 'utf8'));
  assert.strictEqual(exported.meta.g1.cover, path.join('covers', 'g1.png'), 'cover path is relative in the bundle');

  process.env.GH_USERDATA = path.join(root, 'ud2-empty'); // fresh machine
  storage.load();
  assert.deepStrictEqual(ctx.store.meta, {});
  backup.importBackup(dir);
  assert.strictEqual(ctx.store.settings.lang, 'en');
  assert.strictEqual(ctx.store.settings.theme, 'light');
  assert.strictEqual(ctx.store.settings.systems.ps1.romsDir, '/x/ps1');
  assert.strictEqual(ctx.store.settings.b1.autoBackup, false);
  assert.strictEqual(ctx.store.meta.g1.fav, true);
  assert.strictEqual(ctx.store.meta.g1.plays, 3);
  assert.strictEqual(ctx.store.meta.g1.seconds, 900);
  assert.ok(path.isAbsolute(ctx.store.meta.g1.cover), 'cover path remapped to the new userData');
  assert.strictEqual(fs.readFileSync(ctx.store.meta.g1.cover, 'utf8'), 'fake-png');
  // re-importing over an existing state keeps a safety snapshot of the pre-import data
  backup.importBackup(dir);
  assert.ok(backup.listBackups().some(b => b.name.startsWith('pre-import-')));
  assert.strictEqual(ctx.store.meta.g1.fav, true);
});

test('import rejects folders that are not backups', () => {
  const bogus = path.join(root, 'bogus'); fs.mkdirSync(bogus);
  assert.throws(() => backup.importBackup(bogus), /not a Zaman Games backup/);
  fs.writeFileSync(path.join(bogus, 'data.json'), '{"hello":1}');
  assert.throws(() => backup.importBackup(bogus), /not a Zaman Games backup/);
});

test('auto-backup keeps only the last 5 and respects the setting', () => {
  process.env.GH_USERDATA = path.join(root, 'ud3');
  storage.load();
  for (let i = 0; i < 7; i++) {
    ctx.store.meta['g' + i] = { fav: true }; // make each snapshot distinct
    storage.autoBackup();
  }
  const listed = backup.listBackups().filter(b => b.name.startsWith('backup-'));
  assert.strictEqual(listed.length, storage.KEEP_BACKUPS);
  storage.patchSettings({ b1: { autoBackup: false } });
  assert.strictEqual(storage.autoBackup(), null, 'disabled in settings.b1.autoBackup');
  assert.strictEqual(backup.listBackups().filter(b => b.name.startsWith('backup-')).length, storage.KEEP_BACKUPS);
});
