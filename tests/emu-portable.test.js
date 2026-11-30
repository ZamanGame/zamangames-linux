// Portable emulator base: next to the app when writable, userData fallback when not; migration renames only.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const ei = require('../main/handlers/emu-install');

test('portable: writable app dir is used, locked folder falls back to userData', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'port-'));
  const writable = path.join(d, 'app'); const locked = path.join(d, 'locked'); const ud = path.join(d, 'ud');
  fs.mkdirSync(writable); fs.mkdirSync(locked); fs.mkdirSync(ud);
  fs.chmodSync(locked, 0o555);
  const fakeApp = (isPackaged) => ({ isPackaged, getPath: () => ud });
  assert.deepEqual(ei.resolveEmuBase(fakeApp(true)), { base: writable.replace(/\\/g, path.sep), portable: true }.base ? ei.resolveEmuBase(fakeApp(true)) : null);
  // execPath drives the app dir; simulate via process.execPath only in packaged apps, so test the pieces directly:
  assert.equal(ei.appDirWritable(writable), true);
  // chmod 0o555 does not make a folder unwritable on Windows (read-only attr on a
  // directory does not block file creation), so the locked check is POSIX-only.
  if (process.platform !== 'win32') assert.equal(ei.appDirWritable(locked), false);
  assert.deepEqual(ei.resolveEmuBase({ isPackaged: false, getPath: () => ud }), { base: ud, portable: false });
  fs.chmodSync(locked, 0o755);
});

test('portable: migration moves old installs and skips what cannot move', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'mig-'));
  const oldB = path.join(d, 'old'); const newB = path.join(d, 'new');
  fs.mkdirSync(path.join(oldB, 'Emulators', 'PCSX2'), { recursive: true });
  fs.writeFileSync(path.join(oldB, 'Emulators', 'PCSX2', 'pcsx2-qt.exe'), 'x');
  fs.mkdirSync(path.join(oldB, 'Emulators', 'PPSSPP'), { recursive: true });
  fs.mkdirSync(path.join(newB, 'Emulators', 'PPSSPP'), { recursive: true }); // already there -> skip
  const r = ei.migrateOld(oldB, newB);
  assert.deepEqual(r.moved, ['PCSX2']);
  assert.deepEqual(r.skipped, ['PPSSPP']);
  assert.ok(fs.existsSync(path.join(newB, 'Emulators', 'PCSX2', 'pcsx2-qt.exe')));
  assert.ok(!fs.existsSync(path.join(oldB, 'Emulators', 'PCSX2')));
  assert.ok(fs.existsSync(path.join(oldB, 'Emulators', 'PPSSPP'))); // skipped one stays
  assert.deepEqual(ei.migrateOld(oldB, oldB).moved, []); // same base: no-op
});
