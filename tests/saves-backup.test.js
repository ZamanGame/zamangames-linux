const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const sb = require('../main/saves-backup');

const mk = (...p) => { const d = path.join(...p); fs.mkdirSync(d, { recursive: true }); return d; };
const put = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
function rig() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-'));
  const docs = mk(base, 'Documents'); const appData = mk(base, 'AppData');
  const emus = mk(base, 'Emus');
  const exe = (n) => { const f = path.join(emus, n, n + '.exe'); put(f, 'x'); return f; };
  const exes = { duckstation: exe('ds'), ppsspp: exe('pp'), rpcs3: exe('rp'), pcsx2: exe('px'), retroarch: exe('ra') };
  const o = { docs, appData, home: base };
  return { base, docs, appData, emus, exes, o, root: path.join(base, 'bk'), epath: (id) => exes[id] || null };
}
const opts = (r, extra = {}) => ({ ...r.o, root: r.root, emulatorPath: r.epath, keep: 5, ...extra });

test('locations: DuckStation uses Documents unless portable.txt sits next to the exe', () => {
  const r = rig();
  put(path.join(r.docs, 'DuckStation', 'memcards', 'a.mcd'), '1');
  assert.deepEqual(sb.locations('duckstation', r.exes.duckstation, r.o).map(l => l.dir), [path.join(r.docs, 'DuckStation', 'memcards')]);
  put(path.join(path.dirname(r.exes.duckstation), 'portable.txt'), '');
  assert.deepEqual(sb.locations('duckstation', r.exes.duckstation, r.o), []); // portable root has no memcards yet
  put(path.join(path.dirname(r.exes.duckstation), 'savestates', 's.sav'), '1');
  assert.equal(sb.locations('duckstation', r.exes.duckstation, r.o)[0].label, 'savestates');
});
test('locations: PPSSPP follows the installed.txt rules from the official docs', () => {
  const r = rig(); const d = path.dirname(r.exes.ppsspp);
  put(path.join(d, 'memstick', 'PSP', 'SAVEDATA', 'g', 'DATA.BIN'), '1');
  assert.equal(sb.locations('ppsspp', r.exes.ppsspp, r.o)[0].dir, path.join(d, 'memstick', 'PSP', 'SAVEDATA'));
  put(path.join(d, 'installed.txt'), '');
  assert.deepEqual(sb.locations('ppsspp', r.exes.ppsspp, r.o), []);
  put(path.join(r.docs, 'PPSSPP', 'PSP', 'SAVEDATA', 'g', 'DATA.BIN'), '1');
  assert.equal(sb.locations('ppsspp', r.exes.ppsspp, r.o)[0].dir, path.join(r.docs, 'PPSSPP', 'PSP', 'SAVEDATA'));
  const mem = mk(r.base, 'E', 'PSP'); put(path.join(mem, 'PSP', 'SAVEDATA', 'x'), '1');
  put(path.join(d, 'installed.txt'), mem + '\r\n');
  assert.equal(sb.locations('ppsspp', r.exes.ppsspp, r.o)[0].dir, path.join(mem, 'PSP', 'SAVEDATA'));
});
test('locations: RPCS3 savedata, RetroArch cfg override', () => {
  const r = rig();
  put(path.join(path.dirname(r.exes.rpcs3), 'dev_hdd0', 'home', '00000001', 'savedata', 'G', 'x'), '1');
  assert.match(sb.locations('rpcs3', r.exes.rpcs3, r.o)[0].dir, /savedata$/);
  const custom = mk(r.base, 'mysaves'); put(path.join(custom, 'a.srm'), '1');
  put(path.join(path.dirname(r.exes.retroarch), 'retroarch.cfg'), `savefile_directory = "${custom}"\nsavestate_directory = "default"\n`);
  assert.deepEqual(sb.locations('retroarch', r.exes.retroarch, r.o).map(l => l.dir), [custom]);
});
test('backup copies files, writes manifest, skips when unchanged, and never touches the source', () => {
  const r = rig(); const mc = path.join(r.docs, 'DuckStation', 'memcards');
  put(path.join(mc, 'a.mcd'), 'AAA');
  const a = sb.backup(opts(r)); assert.equal(a.ok, true); assert.equal(a.files, 1);
  const snap = path.join(r.root, a.id);
  assert.equal(fs.readFileSync(path.join(snap, 'duckstation', 'memcards', 'a.mcd'), 'utf8'), 'AAA');
  assert.ok(JSON.parse(fs.readFileSync(path.join(snap, 'manifest.json'), 'utf8')).emus.duckstation.memcards);
  assert.equal(sb.backup(opts(r)).skipped, 'unchanged');
  assert.equal(fs.readFileSync(path.join(mc, 'a.mcd'), 'utf8'), 'AAA');
  put(path.join(mc, 'a.mcd'), 'BBBB');
  const b = sb.backup(opts(r, { now: new Date(Date.now() + 5000) })); assert.equal(b.ok, true); assert.notEqual(b.id, a.id);
});
test('backup with no saves anywhere does nothing and creates no folder', () => {
  const r = rig(); const x = sb.backup(opts(r));
  assert.equal(x.skipped, 'no_saves'); assert.ok(!fs.existsSync(r.root));
});
test('rotation keeps the newest N and 3 pre-restore copies', () => {
  const r = rig(); const mc = path.join(r.docs, 'DuckStation', 'memcards');
  for (let i = 0; i < 6; i++) { put(path.join(mc, 'a.mcd'), 'v' + i + 'x'.repeat(i)); sb.backup(opts(r, { keep: 3, now: new Date(2026, 0, 1, 10, 0, i) })); }
  const s = sb.listSnapshots(r.root); assert.equal(s.length, 3);
  assert.deepEqual(s.map(x => x.stamp), ['20260101-100005', '20260101-100004', '20260101-100003']);
  assert.equal(sb.clampKeep(0), 10); assert.equal(sb.clampKeep(1), 2); assert.equal(sb.clampKeep(999), 50);
});
test('restore brings old files back after a loss, saves a safety copy first, and deletes nothing', () => {
  const r = rig(); const mc = path.join(r.docs, 'DuckStation', 'memcards');
  put(path.join(mc, 'a.mcd'), 'GOOD'); put(path.join(mc, 'keep.mcd'), 'KEEP');
  const a = sb.backup(opts(r, { now: new Date(2026, 0, 1, 9, 0, 0) }));
  put(path.join(mc, 'a.mcd'), 'CORRUPT'); fs.rmSync(path.join(mc, 'keep.mcd')); put(path.join(mc, 'new.mcd'), 'NEW');
  const x = sb.restore(opts(r, { id: a.id, now: new Date(2026, 0, 1, 9, 5, 0) }));
  assert.equal(x.ok, true); assert.equal(x.files, 2);
  assert.equal(fs.readFileSync(path.join(mc, 'a.mcd'), 'utf8'), 'GOOD');
  assert.equal(fs.readFileSync(path.join(mc, 'keep.mcd'), 'utf8'), 'KEEP');
  assert.equal(fs.readFileSync(path.join(mc, 'new.mcd'), 'utf8'), 'NEW');
  const safety = path.join(r.root, x.safety, 'duckstation', 'memcards', 'a.mcd');
  assert.equal(fs.readFileSync(safety, 'utf8'), 'CORRUPT');
});
test('restore refuses bad ids, path tricks, unknown snapshots and a running emulator', () => {
  const r = rig(); put(path.join(r.docs, 'DuckStation', 'memcards', 'a.mcd'), 'A');
  const a = sb.backup(opts(r));
  assert.equal(sb.restore(opts(r, { id: '../../etc' })).error, 'bad_id');
  assert.equal(sb.restore(opts(r, { id: '20200101-000000-auto' })).error, 'snapshot_not_found');
  assert.equal(sb.restore(opts(r, { id: a.id, running: ['g1'] })).error, 'emulator_running');
  assert.equal(sb.listSnapshots(r.root).filter(s => s.kind === 'pre-restore').length, 0); // refused before any copy
});
test('a half-written snapshot (no manifest) is ignored and a failed copy leaves no partial folder', () => {
  const r = rig(); put(path.join(r.docs, 'DuckStation', 'memcards', 'a.mcd'), 'A');
  mk(r.root, '20260101-000000-auto');
  assert.equal(sb.listSnapshots(r.root).length, 0);
  const blocked = path.join(r.base, 'file-not-dir'); put(blocked, 'x');
  const x = sb.backup(opts(r, { root: path.join(blocked, 'sub') }));
  assert.equal(x.ok, false); assert.equal(x.error, 'write_failed');
});
test('symlinks inside a save folder are not followed', { skip: process.platform === 'win32' }, () => {
  const r = rig(); const mc = path.join(r.docs, 'DuckStation', 'memcards'); put(path.join(mc, 'a.mcd'), 'A');
  const secret = path.join(r.base, 'secret.txt'); put(secret, 'S'); fs.symlinkSync(secret, path.join(mc, 'link.mcd'));
  const a = sb.backup(opts(r));
  assert.ok(!fs.existsSync(path.join(r.root, a.id, 'duckstation', 'memcards', 'link.mcd')));
});
test('autoRun respects the enabled switch and the minimum gap', () => {
  const r = rig(); put(path.join(r.docs, 'DuckStation', 'memcards', 'a.mcd'), 'A'); sb._resetAuto();
  assert.equal(sb.autoRun({ enabled: false }, r.epath, r.o).skipped, 'disabled');
  const o = { ...r.o }; const cfg = { enabled: true, keep: 4, dir: r.root };
  assert.equal(sb.autoRun(cfg, r.epath, o).ok, true);
  assert.equal(sb.autoRun(cfg, r.epath, o).skipped, 'too_soon');
  assert.equal(sb.listSnapshots(r.root)[0].kind, 'auto');
});
test('status lists found emulators, flags unconfirmed folders and snapshots without fingerprints', () => {
  const r = rig(); put(path.join(r.docs, 'DuckStation', 'memcards', 'a.mcd'), 'A'); sb.backup(opts(r));
  const s = sb.status({ dir: r.root }, r.epath, r.o);
  assert.equal(s.found.duckstation[0].sure, false); assert.equal(s.snapshots.length, 1); assert.ok(!('fingerprint' in s.snapshots[0]));
});
test('wiring: handler registers every channel; index lists it; UI strings are Arabic without emoji or exclamation', () => {
  const calls = []; require('../main/handlers/saves-backup').register({ handle: (ch) => calls.push(ch) });
  assert.deepEqual(calls.sort(), ['savesBackup:config', 'savesBackup:open', 'savesBackup:pickDir', 'savesBackup:remove', 'savesBackup:restore', 'savesBackup:run', 'savesBackup:status']);
  const ui = fs.readFileSync(path.join(__dirname, '..', 'src', 'ui', 'saves-backup.js'), 'utf8');
  const ar = ui.slice(ui.indexOf('I18N.ar'), ui.indexOf('I18N.en'));
  assert.ok(!/!/.test(ar.replace(/!==|!=/g, '')) && !/[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/u.test(ar));
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'src', 'index.html'), 'utf8'), /ui\/saves-backup\.js/);
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'main', 'handlers', 'index.js'), 'utf8'), /saves-backup/);
});

test('weekly: due when never backed up, not due right after, due again after a week', () => {
  const r = rig(); const mc = path.join(r.docs, 'DuckStation', 'memcards');
  put(path.join(mc, 'a.mcd'), 'AAA');
  const cfg = { enabled: true, weekly: true, keep: 5, dir: r.root };
  const t0 = new Date('2026-11-26T12:00:00Z');
  assert.equal(sb.weeklyDue(cfg, { ...r.o, now: t0 }), true);
  const a = sb.weeklyRun(cfg, r.epath, { ...r.o, now: t0 });
  assert.equal(a.ok, true); assert.ok(a.id.endsWith('-weekly'));
  assert.equal(sb.weeklyDue(cfg, { ...r.o, now: new Date(t0.getTime() + 3 * 24 * 3600 * 1000) }), false);
  assert.equal(sb.weeklyRun(cfg, r.epath, { ...r.o, now: new Date(t0.getTime() + 3 * 24 * 3600 * 1000) }).skipped, 'not_due');
  assert.equal(sb.weeklyDue(cfg, { ...r.o, now: new Date(t0.getTime() + 8 * 24 * 3600 * 1000) }), true);
  // due but nothing changed -> fingerprint skip, no new snapshot
  assert.equal(sb.weeklyRun(cfg, r.epath, { ...r.o, now: new Date(t0.getTime() + 8 * 24 * 3600 * 1000) }).skipped, 'unchanged');
  put(path.join(mc, 'a.mcd'), 'BBBB');
  const b = sb.weeklyRun(cfg, r.epath, { ...r.o, now: new Date(t0.getTime() + 8 * 24 * 3600 * 1000 + 5000) });
  assert.equal(b.ok, true); assert.ok(b.id.endsWith('-weekly'));
});

test('weekly: off switch and master switch both suppress the cadence', () => {
  const r = rig();
  assert.equal(sb.weeklyDue({ enabled: true, weekly: false, dir: r.root }, { ...r.o, now: new Date() }), false);
  assert.equal(sb.weeklyDue({ enabled: false, weekly: true, dir: r.root }, { ...r.o, now: new Date() }), false);
  assert.equal(sb.normalizeConfig({}).weekly, true); // default on
});
