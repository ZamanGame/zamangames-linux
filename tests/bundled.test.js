const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');

function withBundle(dir, fn) {
  const before = process.env.ZG_BUNDLE_DIR;
  process.env.ZG_BUNDLE_DIR = dir;
  delete require.cache[require.resolve('../main/bundled')];
  const m = require('../main/bundled');
  try { return fn(m); }
  finally { if (before === undefined) delete process.env.ZG_BUNDLE_DIR; else process.env.ZG_BUNDLE_DIR = before; delete require.cache[require.resolve('../main/bundled')]; }
}

test('Full pack seeds only missing emulator paths', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zg-bundle-'));
  const exe = path.join(dir, 'RetroArch', 'retroarch.exe');
  fs.mkdirSync(path.dirname(exe), { recursive: true }); fs.writeFileSync(exe, 'x');
  fs.writeFileSync(path.join(dir, 'bundled-emulators.json'), JSON.stringify({ edition: 'full', emulators: [
    { id: 'retroarch', path: 'RetroArch/retroarch.exe' },
    { id: 'gone', path: 'Gone/gone.exe' },
  ] }));
  const settings = { emulators: { retroarch: { path: 'C:\\old\\retroarch.exe' }, pcsx2: { path: 'C:\\mine\\pcsx2.exe' } } };
  withBundle(dir, (b) => {
    assert.equal(b.isFull(), true);
    const changed = b.seed(settings);
    assert.deepEqual(changed, ['retroarch'], 'user-chosen path replaced only when it no longer exists');
    assert.equal(settings.emulators.retroarch.path, exe);
    assert.equal(settings.emulators.pcsx2.path, 'C:\\mine\\pcsx2.exe', 'other emulators untouched');
    assert.equal(b.seed(settings).length, 0, 'second seed is a no-op');
  });
});

test('no manifest means Lite: nothing is seeded', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zg-bundle-lite-'));
  const settings = { emulators: {} };
  withBundle(dir, (b) => { assert.equal(b.isFull(), false); assert.deepEqual(b.seed(settings), []); });
});

function withLockedBundle(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zg-bundle-lock-'));
  const exe = path.join(dir, 'RPCS3', 'rpcs3.exe');
  fs.mkdirSync(path.dirname(exe), { recursive: true }); fs.writeFileSync(exe, 'x');
  fs.writeFileSync(path.join(dir, 'bundled-emulators.json'), JSON.stringify({ edition: 'full', emulators: [
    { id: 'rpcs3', path: 'RPCS3/rpcs3.exe' },
  ] }));
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'zg-udata-'));
  withBundle(dir, (b) => fn(b, { dir, exe, userData }));
}

test('locked bundled emulator is mirrored next to the user data and repointed', () => {
  withLockedBundle((b, { exe, userData }) => {
    const settings = { emulators: { rpcs3: { path: exe } } };
    const patched = [];
    const out = b.ensureRunnable('rpcs3', settings, { userDataDir: userData, writable: () => false, patchSettings: (p) => patched.push(p) });
    const mirror = path.join(userData, 'Emulators', 'RPCS3', 'rpcs3.exe');
    assert.equal(out, mirror);
    assert.equal(fs.readFileSync(mirror, 'utf8'), 'x', 'emulator folder copied');
    assert.equal(settings.emulators.rpcs3.path, mirror);
    assert.equal(patched.length, 1, 'mirror path persisted');
    assert.equal(fs.existsSync(exe), true, 'bundled original untouched');
  });
});

test('writable bundled emulator runs in place, nothing is copied', () => {
  withLockedBundle((b, { exe, userData }) => {
    const settings = { emulators: { rpcs3: { path: exe } } };
    const out = b.ensureRunnable('rpcs3', settings, { userDataDir: userData, writable: () => true });
    assert.equal(out, exe);
    assert.equal(fs.existsSync(path.join(userData, 'Emulators')), false);
  });
});

test('an existing mirror is reused as-is, never recopied over its data', () => {
  withLockedBundle((b, { exe, userData }) => {
    const settings = { emulators: { rpcs3: { path: exe } } };
    const first = b.ensureRunnable('rpcs3', settings, { userDataDir: userData, writable: () => false });
    fs.writeFileSync(first, 'saves'); // the emulator wrote its own data into the mirror
    const again = b.ensureRunnable('rpcs3', settings, { userDataDir: userData, writable: () => false });
    assert.equal(again, first);
    assert.equal(fs.readFileSync(first, 'utf8'), 'saves', 'mirror data preserved');
  });
});

test("the user's own emulator install is never touched", () => {
  withLockedBundle((b, { userData }) => {
    const own = path.join(userData, 'mine', 'rpcs3.exe');
    fs.mkdirSync(path.dirname(own), { recursive: true }); fs.writeFileSync(own, 'x');
    const settings = { emulators: { rpcs3: { path: own } } };
    const out = b.ensureRunnable('rpcs3', settings, { userDataDir: userData, writable: () => false });
    assert.equal(out, null);
    assert.equal(settings.emulators.rpcs3.path, own);
  });
});

test('Lite installs and unknown ids leave the launch path alone', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zg-bundle-lite2-'));
  withBundle(dir, (b) => {
    assert.equal(b.ensureRunnable('rpcs3', { emulators: {} }, { userDataDir: dir, writable: () => false }), null);
  });
  withLockedBundle((b, { userData }) => {
    assert.equal(b.ensureRunnable('pcsx2', { emulators: {} }, { userDataDir: userData, writable: () => false }), null);
  });
});

test('Standard (Portable) pack seeds the bundled RetroArch too (v1.0.4)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zg-bundle-'));
  const exe = path.join(dir, 'RetroArch', 'retroarch.exe');
  fs.mkdirSync(path.dirname(exe), { recursive: true }); fs.writeFileSync(exe, 'x');
  fs.writeFileSync(path.join(dir, 'bundled-emulators.json'), JSON.stringify({ edition: 'standard', emulators: [
    { id: 'retroarch', path: 'RetroArch/retroarch.exe' },
  ] }));
  withBundle(dir, (b) => {
    assert.equal(b.isFull(), false, 'standard stays a non-Full edition (updater keeps matching the Windows zip)');
    const settings = {};
    assert.deepEqual(b.seed(settings), ['retroarch']);
    assert.equal(settings.emulators.retroarch.path, exe);
  });
});
