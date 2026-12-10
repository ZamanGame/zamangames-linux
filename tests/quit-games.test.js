// Safe quit: no orphaned emulator, no half-written save.
const test = require('node:test');
const assert = require('node:assert');
const { guardQuit } = require('../main/quit-games');

function fakeApp() {
  const handlers = {};
  const app = {
    on: (ev, fn) => { (handlers[ev] = handlers[ev] || []).push(fn); },
    quitCalls: 0,
    quit() { this.quitCalls++; },
  };
  return { app, fire: (ev) => (handlers[ev] || []).forEach((fn) => fn({ preventDefault: () => { app.prevented = (app.prevented || 0) + 1; } })) };
}

test('quit-games: nothing running quits straight away', () => {
  const { app, fire } = fakeApp();
  guardQuit({ app, sessions: { running: new Map() }, stop: () => { throw new Error('must not stop'); } });
  fire('before-quit');
  assert.strictEqual(app.prevented, undefined);
});

test('quit-games: a running game is stopped before the app quits', async () => {
  const { app, fire } = fakeApp();
  const stopped = [];
  guardQuit({ app, sessions: { running: new Map([['a', {}], ['b', {}]]) }, stop: (id) => { stopped.push(id); return Promise.resolve({ ok: true }); } });
  fire('before-quit');
  assert.strictEqual(app.prevented, 1);      // the quit waits for the stop
  assert.strictEqual(app.quitCalls, 0);
  await new Promise((r) => setTimeout(r, 20));
  assert.deepStrictEqual(stopped.sort(), ['a', 'b']);
  assert.strictEqual(app.quitCalls, 1);      // then quits once
});

test('quit-games: a failing stop still lets the app quit, and the second before-quit goes through', async () => {
  const { app, fire } = fakeApp();
  guardQuit({ app, sessions: { running: new Map([['a', {}]]) }, stop: () => Promise.reject(new Error('nope')) });
  fire('before-quit');
  await new Promise((r) => setTimeout(r, 20));
  assert.strictEqual(app.quitCalls, 1);
  fire('before-quit');                        // the quit we asked for: not prevented a second time
  assert.strictEqual(app.prevented, 1);
});
