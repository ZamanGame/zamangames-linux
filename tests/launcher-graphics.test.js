// The launcher must apply the EFFECTIVE emulator's graphics profile (RetroArch-first
// defaults, Play!, HLE) and merge the global TV mode + the app's Fullscreen switch into
// the config write.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zg-lgfx-'));
process.env.GH_USERDATA = path.join(root, 'ud');
const ctx = require('../main/ctx');
const storage = require('../main/storage');
ctx.win = { webContents: { send: () => {} }, isDestroyed: () => false, isMinimized: () => false, restore() {}, focus() {}, minimize() {} };
storage.load();

test('launch applies graphics to eff.emulator, with display mode and fullscreen state', () => {
  const launcher = require('../main/launcher');
  const ga = require('../main/graphics-apply');
  const calls = [];
  const orig = ga.applyProfile;
  ga.applyProfile = (...args) => { calls.push(args); return { ok: true, changed: false }; };
  const rom = path.join(root, 'game.nds'); fs.writeFileSync(rom, 'x');
  // RetroArch-first: ds runs the melonds_libretro core under RetroArch.
  const raDir = path.join(root, 'ra'); fs.mkdirSync(path.join(raDir, 'cores'), { recursive: true });
  fs.copyFileSync(process.execPath, path.join(raDir, 'retroarch'));
  fs.writeFileSync(path.join(raDir, 'cores', 'melonds_libretro.dll'), 'x');
  ctx.store.settings.systems.ds = {};
  ctx.store.settings.fullscreen = true;
  ctx.store.settings.graphics = { retroarch: { profile: 'quality', multiplier: 4 }, display: { mode: 'widescreen' } };
  ctx.store.settings.emulators = { retroarch: { path: path.join(raDir, 'retroarch') } };
  ctx.games = [{ id: 'ds1', system: 'ds', path: rom, title: 'ds1' }];
  const r = launcher.launch('ds1');
  ga.applyProfile = orig;
  assert.equal(calls.length, 1, JSON.stringify(r));
  assert.equal(calls[0][0], 'retroarch', 'effective emulator (ds runs the melonDS core under RetroArch)');
  assert.equal(calls[0][2].profile, 'quality');
  assert.equal(calls[0][2].display.mode, 'widescreen');
  assert.equal(calls[0][2].display.fullscreen, 'on');
  assert.deepEqual(calls[0][3], { seed: true });
  if (r.ok && !r.already) { try { launcher.stop('ds1'); } catch { /* already exited */ } }
});

test('graphics settings changes are UI-only (no library rescan)', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'main', 'ipc.js'), 'utf8');
  const m = /const UI_ONLY = new Set\(\[([^\]]+)\]\)/.exec(src);
  assert.ok(m, 'UI_ONLY set exists');
  assert.match(m[1], /'graphics'/);
});
