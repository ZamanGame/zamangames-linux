// Quit watchdog (main/lib/quit-watchdog.js): a stalled quit is logged, then forced.
const test = require('node:test'); const assert = require('node:assert');
const qw = require('../main/lib/quit-watchdog');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('a stalled quit logs quit.stall then quit.forced and exits', async () => {
  const logs = []; let exited = null; let willQuit = null;
  const app = { once: (ev, fn) => { if (ev === 'will-quit') willQuit = fn; }, exit: (c) => { exited = c; } };
  const sessions = { running: new Map([['g1', {}]]) };
  qw.arm({ app, sessions, stallMs: 15, forceMs: 40, log: (tag, data) => logs.push([tag, data]) });
  await sleep(90);
  assert.equal(exited, 0);
  const tags = logs.map((l) => l[0]);
  assert.deepEqual(tags, ['quit.stall', 'quit.stall', 'quit.forced']);
  assert.equal(logs[0][1].runningGames, 1);
  assert.ok(Array.isArray(logs[0][1].handles));
  assert.equal(typeof willQuit, 'function');
});

test('a clean quit disarms the watchdog (will-quit clears the timers)', async () => {
  const logs = []; let exited = null; let willQuit = null;
  const app = { once: (ev, fn) => { if (ev === 'will-quit') willQuit = fn; }, exit: (c) => { exited = c; } };
  qw.arm({ app, stallMs: 15, forceMs: 40, log: (tag, data) => logs.push([tag, data]) });
  willQuit(); // quit completed before the stall window
  await sleep(90);
  assert.equal(exited, null);
  assert.equal(logs.length, 0);
});

test('handleNames survives a bare environment', () => {
  assert.ok(Array.isArray(qw.handleNames()));
});
