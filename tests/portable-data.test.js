// Portable data dir: everything next to the app when writable; AppData + clear flag when locked.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const pd = require('../main/lib/portable-data');

test('portable-data: choose picks Data next to a writable packaged app, with migration from AppData', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'pdc-'));
  const exeDir = path.join(d, 'app'); const roaming = path.join(d, 'Roaming');
  fs.mkdirSync(exeDir); fs.mkdirSync(path.join(roaming, 'ZamanGames'), { recursive: true });
  fs.writeFileSync(path.join(roaming, 'ZamanGames', 'data.json'), '{}');
  const dec = pd.choose({ packaged: true, exeDir, appDataDir: roaming, dataDirName: 'ZamanGames' });
  assert.equal(dec.userData, path.join(exeDir, 'Data'));
  assert.equal(dec.portable, true);
  assert.equal(dec.blocked, false);
  assert.equal(dec.migrateFrom, path.join(roaming, 'ZamanGames'));
  // once Data has its own data.json, no migration is offered again
  fs.mkdirSync(dec.userData, { recursive: true }); fs.writeFileSync(path.join(dec.userData, 'data.json'), '{}');
  assert.equal(pd.choose({ packaged: true, exeDir, appDataDir: roaming, dataDirName: 'ZamanGames' }).migrateFrom, null);
});

test('portable-data: locked install folder falls back to AppData and flags blocked', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'pdb-'));
  const exeDir = path.join(d, 'Program Files', 'ZG'); const roaming = path.join(d, 'Roaming');
  fs.mkdirSync(exeDir, { recursive: true }); fs.mkdirSync(roaming);
  fs.chmodSync(exeDir, 0o555);
  // chmod 0o555 does not make a folder unwritable on Windows (see emu-portable test),
  // so the locked-folder branch is POSIX-only; the not-packaged fallback below runs everywhere.
  if (process.platform !== 'win32') {
    const dec = pd.choose({ packaged: true, exeDir, appDataDir: roaming, dataDirName: 'ZamanGames' });
    assert.equal(dec.userData, path.join(roaming, 'ZamanGames'));
    assert.equal(dec.portable, false);
    assert.equal(dec.blocked, true);
  }
  fs.chmodSync(exeDir, 0o755);
  assert.deepEqual(pd.choose({ packaged: false, exeDir, appDataDir: roaming, dataDirName: 'ZamanGames' }), { userData: path.join(roaming, 'ZamanGames'), portable: false, blocked: false, migrateFrom: null });
});

test('portable-data: migrate moves entries and never clobbers existing portable data', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'pdm-'));
  const oldD = path.join(d, 'old'); const newD = path.join(d, 'new');
  fs.mkdirSync(path.join(oldD, 'BIOS'), { recursive: true }); fs.writeFileSync(path.join(oldD, 'BIOS', 'x.bin'), '1');
  fs.writeFileSync(path.join(oldD, 'data.json'), '{"a":1}');
  fs.mkdirSync(newD); fs.writeFileSync(path.join(newD, 'data.json'), '{"b":2}');
  const r = pd.migrate(oldD, newD);
  assert.deepEqual(r.moved, ['BIOS']);
  assert.deepEqual(r.failed, []);
  assert.equal(fs.readFileSync(path.join(newD, 'data.json'), 'utf8'), '{"b":2}'); // kept
  assert.equal(fs.readFileSync(path.join(newD, 'BIOS', 'x.bin'), 'utf8'), '1');
  assert.ok(fs.existsSync(path.join(oldD, 'data.json'))); // clobber-guarded entry stays behind
});
