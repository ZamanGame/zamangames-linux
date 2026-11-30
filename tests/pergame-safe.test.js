const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zg-pgs-'));
process.env.GH_USERDATA = path.join(root, 'ud');
const ctx = require('../main/ctx');
const storage = require('../main/storage');
const sent = [];
ctx.win = { webContents: { send: (c, p) => sent.push([c, p]) }, isDestroyed: () => false, isMinimized: () => false, restore() {}, focus() {}, minimize() {} };
storage.load();

test('graphicsPerGame patch replaces, so removing a game entry sticks', () => {
  storage.patchSettings({ graphicsPerGame: { a: { profile: 'quality' }, b: { profile: 'performance' } } });
  storage.patchSettings({ graphicsPerGame: { b: { profile: 'performance' } } });
  assert.deepEqual(Object.keys(ctx.store.settings.graphicsPerGame), ['b']);
  storage.patchSettings({ graphicsPerGame: {} });
  assert.deepEqual(ctx.store.settings.graphicsPerGame, {});
});

test('per-game fullscreen overrides the global switch in launch args', () => {
  const emu = require('../main/emulators');
  const sys = { id: 'x', args: ['{rom}', '{fullscreen}'], fullscreenArg: ['-f'] };
  ctx.store.settings.fullscreen = false;
  ctx.store.settings.graphicsPerGame = { g1: { fullscreen: true } };
  assert.deepEqual(emu.buildArgs(sys, { id: 'g1', path: 'r' }, 'e'), ['r', '-f']);
  assert.deepEqual(emu.buildArgs(sys, { id: 'g2', path: 'r' }, 'e'), ['r']);
  ctx.store.settings.fullscreen = true;
  ctx.store.settings.graphicsPerGame = { g1: { fullscreen: false } };
  assert.deepEqual(emu.buildArgs(sys, { id: 'g1', path: 'r' }, 'e'), ['r']);
});

test('a game that dies at startup is retried once with safe graphics and the old entry is kept', async () => {
  const launcher = require('../main/launcher');
  const rom = path.join(root, 'game.nds'); fs.writeFileSync(rom, 'x');
  const raDir = path.join(root, 'ra'); fs.mkdirSync(path.join(raDir, 'cores'), { recursive: true });
  fs.writeFileSync(path.join(raDir, 'retroarch'), '#!/bin/sh\nexit 3\n', { mode: 0o755 });
  fs.writeFileSync(path.join(raDir, 'cores', 'melonds_libretro.dll'), 'x');
  ctx.store.settings.systems.ds = {};
  ctx.store.settings.emulators = { retroarch: { path: path.join(raDir, 'retroarch') } };
  ctx.store.settings.graphicsPerGame = { ds1: { profile: 'quality', multiplier: 4 } };
  ctx.games = [{ id: 'ds1', system: 'ds', path: rom, title: 'ds1' }];
  const r = launcher.launch('ds1');
  assert.ok(r.ok, JSON.stringify(r));
  const t0 = Date.now();
  while (Date.now() - t0 < 15000 && !sent.some((x) => x[0] === 'game:safe-failed')) await new Promise((res) => setTimeout(res, 100));
  assert.ok(sent.some((x) => x[0] === 'game:safe-retry'), 'retry announced');
  assert.ok(sent.some((x) => x[0] === 'game:safe-failed'), 'second failure announced');
  assert.deepEqual(ctx.store.settings.graphicsPerGame.ds1, { profile: 'quality', multiplier: 4 }, 'original restored');
  assert.ok(sent.some((x) => x[0] === 'game:ended' && x[1].failed), 'final failure reported once');
  assert.equal(sent.filter((x) => x[0] === 'game:ended').length, 1);
});
