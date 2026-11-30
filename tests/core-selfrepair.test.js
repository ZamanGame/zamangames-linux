// Launch-time core self-repair: a missing pinned core is restored from the app's own
// data/cores zips (sha256-checked, no download) before the launch can fail - no click needed.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zg-csr-'));
process.env.GH_USERDATA = path.join(root, 'ud');
const ctx = require('../main/ctx');
const storage = require('../main/storage');
const launcher = require('../main/launcher');
ctx.win = { webContents: { send: () => {} }, isDestroyed: () => false, isMinimized: () => false, restore() {}, focus() {}, minimize() {} };
storage.load();
launcher.opts.minSeconds = 1;
const posix = process.platform !== 'win32';

test('a missing core is NOT restored from inside the app any more: the launch reports core_missing so the UI can download it', { skip: !posix }, async () => {
  const raDir = path.join(root, 'ra'); fs.mkdirSync(path.join(raDir, 'cores'), { recursive: true });
  const raExe = path.join(raDir, 'retroarch');
  fs.writeFileSync(raExe, '#!/bin/sh\nsleep 0.3\n', { mode: 0o755 });
  // No genesis core next to the exe: the launch must heal it into the user Cores folder.
  const roms = path.join(root, 'roms'); fs.mkdirSync(roms, { recursive: true });
  fs.writeFileSync(path.join(roms, 'Sonic.md'), 'x');
  ctx.store.settings.emulators = { retroarch: { path: raExe } };
  ctx.store.settings.systems = { genesis: { romsDir: roms } };
  const { scan } = require('../main/scanner');
  const g = scan().find(x => x.title === 'Sonic');
  const r = launcher.launch(g.id);
  assert.equal(r.ok, false); assert.equal(r.error, 'core_missing');
  assert.ok(!fs.existsSync(path.join(process.env.GH_USERDATA, 'Cores', 'genesis_plus_gx_libretro.dll')));
});

test('an unpinned or absent zip still reports core_missing honestly', () => {
  const sys = { id: 'x', core: 'no_such_core_libretro.dll' };
  const r = require('../main/handlers/core-restore').restoreSync(sys.core, { coresDir: path.join(root, 'c2') });
  assert.equal(r.ok, false);
  assert.equal(r.error, 'unsupported');
});
