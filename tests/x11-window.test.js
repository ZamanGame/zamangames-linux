// X11 window raising and leftover emulator processes: both must say plainly when they cannot act.
const test = require('node:test');
const assert = require('node:assert');
const W = require('../main/x11-window');
const S = require('../main/stale-emu');

test('x11-window: Wayland is reported as unavailable, never attempted', () => {
  const plan = W.planFocus(4242, { session: 'wayland', tools: ['xdotool', 'wmctrl'] });
  assert.strictEqual(plan.ok, false);
  assert.match(plan.why, /wayland/);
});

test('x11-window: xdotool is used when present, wmctrl needs a title', () => {
  const a = W.planFocus(4242, { session: 'x11', tools: ['xdotool', 'wmctrl'] });
  assert.strictEqual(a.ok, true);
  assert.deepStrictEqual(a.cmd.slice(0, 4), ['xdotool', 'search', '--onlyvisible', '--pid']);
  const b = W.planFocus(4242, { session: 'x11', tools: ['wmctrl'] });
  assert.strictEqual(b.ok, false);
  const c = W.planFocus(4242, { session: 'x11', tools: ['wmctrl'], title: 'RetroArch' });
  assert.deepStrictEqual(c.cmd, ['wmctrl', '-a', 'RetroArch']);
});

test('x11-window: no tool, no pid, no display all end in a reason, not a crash', () => {
  assert.strictEqual(W.planFocus(1, { session: 'x11', tools: [] }).ok, false);
  assert.strictEqual(W.planFocus(0, { session: 'x11', tools: ['xdotool'] }).ok, false);
  assert.strictEqual(W.planFocus(1, { session: 'unknown', tools: ['xdotool'] }).ok, false);
});

test('x11-window: the raise retries and stops at the first success', async () => {
  const calls = [];
  let n = 0;
  const run = (cmd) => { calls.push(cmd); n++; return { status: n >= 3 ? 0 : 1 }; };
  const r = await W.focusWindow(999, { session: 'x11', tools: ['xdotool'], run, wait: () => Promise.resolve(), attempts: [0, 0, 0, 0] });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(calls.length, 3);
});

test('x11-window: a window that never appears is reported as such', async () => {
  const r = await W.focusWindow(999, { session: 'x11', tools: ['xdotool'], run: () => ({ status: 1 }), wait: () => Promise.resolve(), attempts: [0, 0] });
  assert.strictEqual(r.ok, false);
  assert.match(r.why, /never appeared/);
});

test('x11-window: the title comes from xdotool, or from the wmctrl pid column', () => {
  const viaXdo = W.readTitle(77, { session: 'x11', tools: ['xdotool'], run: () => ({ stdout: 'RetroArch 1.22\nsecond line\n' }) });
  assert.strictEqual(viaXdo, 'RetroArch 1.22');
  const listing = '0x04000007  0 77    host RetroArch 1.22\n0x04000008  0 78    host Firefox\n';
  const viaWm = W.readTitle(77, { session: 'x11', tools: ['wmctrl'], run: () => ({ stdout: listing }) });
  assert.strictEqual(viaWm, 'RetroArch 1.22');
  assert.strictEqual(W.readTitle(77, { session: 'wayland', tools: ['xdotool'] }), '');
});

test('stale-emu: only our own emulator binary counts, and never a live session', () => {
  const exe = '/opt/zamangames/emulators/retroarch/retroarch';
  const argv = {
    100: [exe, '-L', '/cores/snes.so', 'game.sfc'],
    101: [exe],                                  // a leftover of ours
    102: ['/usr/bin/retroarch'],                 // the user's own install: not ours to kill
    103: ['/usr/bin/bash', '-c', exe],           // merely mentions it: not ours
  };
  const found = S.findStray({
    exePath: exe,
    running: [100],
    procDir: '/proc',
    readdir: () => Object.keys(argv),
    readCmdline: (pid) => argv[pid].join('\0') + '\0',
  });
  assert.deepStrictEqual(found.map((f) => f.pid), [101]);
});

test('stale-emu: a stray is stopped with SIGTERM, never SIGKILL', () => {
  const exe = '/opt/zg/retroarch';
  const signals = [];
  const r = S.killStray({
    exePath: exe,
    running: [],
    procDir: '/proc',
    readdir: () => ['200'],
    readCmdline: () => exe + '\0',
    kill: (pid, sig) => signals.push([pid, sig]),
  });
  assert.deepStrictEqual(r.found, [200]);
  assert.deepStrictEqual(signals, [[200, 'SIGTERM']]);
});

test('stale-emu: no emulator path means no scanning at all', () => {
  assert.deepStrictEqual(S.findStray({ exePath: '' }), []);
});
