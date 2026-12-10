// The exit path must never block the UI process.
// A game closing used to run the whole save backup (walk + copy of the RetroArch saves and states
// trees) synchronously on the main thread, and it did that BEFORE the window was told the game had
// ended. A real states folder is gigabytes, so Windows marked the app "not responding" and the
// window could not even restore from the taskbar until the copy was over.
// The copy now runs on a worker thread, after the notify. These tests pin that: the exit returns at
// once, the snapshot still lands, and the main thread never stalls for a fraction of the copy time.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gh-exit-'));
process.env.GH_USERDATA = path.join(root, 'ud');
const ctx = require('../main/ctx');
const storage = require('../main/storage');
const kv = require('../main/kv');
const launcher = require('../main/launcher');
const SB = require('../main/saves-backup');

const posix = process.platform !== 'win32';
const sent = [];
ctx.win = {
  webContents: { send: (c, p) => sent.push([c, p]), isDestroyed: () => false, invalidate() {} },
  isDestroyed: () => false, isMinimized: () => false, restore() {}, focus() {}, show() {}, moveTop() {}, minimize() {},
};
storage.load();
launcher.opts.minSeconds = 1; launcher.opts.nameGrace = 100;

// A fake RetroArch install whose saves/states trees look like a real one: a few hundred small SRAM
// files and a set of save states that add up to a few hundred MB (a real folder is far bigger).
const ra = path.join(root, 'RetroArch');
fs.mkdirSync(path.join(ra, 'saves'), { recursive: true });
fs.mkdirSync(path.join(ra, 'states'), { recursive: true });
fs.writeFileSync(path.join(ra, 'retroarch.exe'), 'x');
fs.writeFileSync(path.join(ra, 'retroarch.cfg'), 'savefile_directory = "default"\nsavestate_directory = "default"\n');
const sram = Buffer.alloc(128 * 1024, 1);
for (let i = 0; i < 200; i++) fs.writeFileSync(path.join(ra, 'saves', 'Game' + i + '.srm'), sram);
const state = Buffer.alloc(8 * 1024 * 1024, 7);
for (let i = 0; i < 60; i++) fs.writeFileSync(path.join(ra, 'states', 'Game' + (i % 20) + '.state' + (i % 3)), state);

ctx.store.settings.emulators = { ...(ctx.store.settings.emulators || {}), retroarch: { path: path.join(ra, 'retroarch.exe') } };
const backupRoot = path.join(root, 'Backup');
kv.writeJson('saves-backup.json', { enabled: true, dir: backupRoot, keep: 3 });

const sh = (name, body) => { const f = path.join(root, name); fs.writeFileSync(f, '#!/bin/sh\n' + body + '\n', { mode: 0o755 }); return f; };
fs.mkdirSync(path.join(root, 'cores'), { recursive: true });
fs.writeFileSync(path.join(root, 'cores', 'mednafen_psx_hw_libretro.dll'), 'x');
const romsDir = path.join(root, 'roms'); fs.mkdirSync(romsDir, { recursive: true });
const biosDir = path.join(root, 'bios'); fs.mkdirSync(biosDir, { recursive: true }); fs.writeFileSync(path.join(biosDir, 'scph5501.bin'), 'x');
ctx.store.settings.systems.ps1 = { romsDir, biosDir };
const { scan } = require('../main/scanner');
fs.writeFileSync(path.join(romsDir, 'quit.cue'), 'x');
const game = scan().find((x) => x.title === 'quit');
// The game itself runs from a fake emulator that plays for a moment and exits 0, the way RetroArch
// does when the player quits with Esc.
ctx.store.meta[game.id] = Object.assign(ctx.store.meta[game.id] || {}, { exe: sh('ra.sh', 'sleep 1.2; exit 0') });
scan();

const waitFor = async (fn, ms = 30000) => { const t = Date.now(); while (!fn()) { if (Date.now() - t > ms) throw new Error('timeout'); await new Promise((r) => setTimeout(r, 25)); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const snaps = () => { try { return fs.readdirSync(backupRoot).filter((n) => !n.endsWith('.partial')); } catch { return []; } };

// Heartbeat: a timer that must keep ticking while the app works. A synchronous copy shows up as one
// long gap, work handed to a worker thread does not.
function heartbeat() {
  const h = { last: Date.now(), max: 0, ticks: 0 };
  h.timer = setInterval(() => { const n = Date.now(); h.max = Math.max(h.max, n - h.last); h.last = n; h.ticks++; }, 10);
  h.stop = () => clearInterval(h.timer);
  return h;
}

test('a game exit returns at once, never blocks the main thread, and the backup still lands', { skip: !posix }, async () => {
  const hb = heartbeat();
  await sleep(50);
  assert.ok(launcher.launch(game.id).ok);
  await waitFor(() => sent.some(([c, p]) => c === 'game:ended' && p.id === game.id));
  const gapAtEnded = hb.max;
  const snapAtEnded = snaps().length;
  await waitFor(() => snaps().length > 0, 20000).catch(() => {});
  hb.stop();
  assert.ok(hb.ticks > 10, 'heartbeat ran');
  assert.strictEqual(snapAtEnded, 0, 'the copy must not run inside the exit handler (it was already done when game:ended fired)');
  assert.ok(snaps().length >= 1, 'the save backup still happened');
  assert.ok(fs.statSync(path.join(backupRoot, snaps()[0], 'manifest.json')).size > 0, 'snapshot manifest written');
  // 480 MB takes a few hundred ms even on a fast disk, far more on a real one with an antivirus;
  // the budget for a stall in the UI process is a tenth of a second.
  assert.ok(gapAtEnded < 120, `main thread stalled ${gapAtEnded} ms before game:ended`);
  assert.ok(hb.max < 120, `main thread stalled ${hb.max} ms during the exit`);
});

test('the heartbeat would catch a synchronous copy (so the test above means something)', { skip: !posix }, async () => {
  const hb = heartbeat();
  await sleep(30);
  const r = SB.backup({ root: path.join(root, 'SyncCheck'), keep: 1, kind: 'manual', force: true, emulatorPath: (id) => (id === 'retroarch' ? path.join(ra, 'retroarch.exe') : null), games: [] });
  await sleep(30);
  hb.stop();
  assert.strictEqual(r.ok, true);
  assert.ok(r.bytes > 400 * 1024 * 1024, 'copied the whole tree');
  assert.ok(hb.max > 20, `expected a visible stall from the synchronous copy, saw ${hb.max} ms`);
});
