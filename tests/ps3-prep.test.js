// The PS3 preparing watcher reads the core's own log while a session has not shown a picture yet: the
// module counter it really prints, a rate measured from those samples, and the moment the game itself
// begins. It never invents a number and never kills a session.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const prep = require('../main/ps3-prep');

const line = (done, total, file = 75) => `[RPCS3] Compiling PPU Modules... file ${file} of 75, module ${done} of ${total}\n`;

function harness(initial = '') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ps3prep-'));
  const logFile = path.join(dir, 'rpcs3_detailed.log');
  fs.writeFileSync(logFile, initial);
  let t = 1000000;
  const events = [], reveals = [], logs = [];
  const h = prep.start({
    logFile,
    pollMs: 1e9,          // the timers never fire: the test drives _tick itself
    now: () => t,
    notify: (o) => events.push(o),
    onReveal: (o) => reveals.push(o),
    log: (ev, o) => logs.push({ ev, o }),
  });
  return {
    h, events, reveals, logs, logFile,
    write: (s) => fs.appendFileSync(logFile, s),
    advance: (ms) => { t += ms; },
    tick: () => h._tick(),
    beat: () => h._beat(),
  };
}

test('the module counter is read from the core line, not from a timer', () => {
  assert.deepEqual(prep.parseProgress(line(136, 274)), { done: 136, total: 274, pct: 50 });
  assert.equal(prep.parseProgress('no numbers here'), null);
  assert.equal(prep.parseProgress(line(300, 274)), null, 'a count above the total is not shown');
});

test('a rate and an estimate need ten modules of real movement first', () => {
  assert.equal(prep.rateFrom([{ t: 0, done: 5, total: 274 }]), null);
  assert.equal(prep.rateFrom([{ t: 0, done: 100, total: 274 }, { t: 5000, done: 105, total: 274 }]), null, 'five modules is not enough');
  const r = prep.rateFrom([{ t: 0, done: 100, total: 274 }, { t: 10000, done: 120, total: 274 }]);
  assert.equal(r.perSec, 2);
  assert.equal(r.etaSecs, 77, 'the remaining modules at that rate');
});

test('compiling shows the real percentage, then the game is declared started when the lines stop', () => {
  const x = harness();
  x.write(line(100, 274)); x.advance(2000); x.tick();
  assert.equal(x.events.length, 1);
  assert.equal(x.events[0].compiling, true);
  assert.equal(x.events[0].progress.pct, 36, 'one hundred of 274, rounded');
  assert.equal(x.events[0].eta, null, 'no estimate from a single sample');
  x.write(line(120, 274)); x.advance(6000); x.tick();
  const last = x.events[x.events.length - 1];
  assert.equal(last.eta, 46, 'twenty modules in six seconds, and 154 left');
  assert.equal(last.step, '120 / 274');
  // the compile lines stop: that is the game starting
  x.advance(prep.QUIET_MS + 1000); x.tick();
  assert.deepEqual(x.reveals.map((r) => r.reason), ['compiled']);
  assert.equal(x.reveals[0].compiled, true);
  const s = x.h.stop();
  assert.equal(s.compiled, true);
  assert.ok(s.prepSecs != null);
});

test('a PPU thread line reveals at once, but never in the middle of a game-data install', () => {
  const a = harness();
  a.write('[RPCS3] {PPU[0x1000019] Thread (WORKER THREAD) done\n');
  a.advance(3000); a.tick();
  assert.deepEqual(a.reveals.map((r) => r.reason), ['started']);

  const b = harness();
  b.write('[RPCS3] {PPU[0x1000020] Thread (GameData(HDD)) writing\n');
  b.advance(3000); b.tick();
  assert.equal(b.reveals.length, 0, 'the install branch owns this case');
  const ev = b.events[b.events.length - 1];
  assert.equal(ev.installing, true);
});

test('a log that never grows is reported as blind and does not give up early', () => {
  const x = harness();
  x.advance(13000); x.tick();
  assert.ok(x.logs.some((l) => l.ev === 'ps3.prep_blind'), 'the blind case is logged with the file sizes');
  assert.equal(x.reveals.length, 0, 'nothing was revealed at eleven seconds');
  assert.equal(x.events[x.events.length - 1].blind, true);
  x.advance(prep.LONG_CAP_MS); x.tick();
  assert.deepEqual(x.reveals.map((r) => r.reason), ['no-signal-blind']);
});

test('the countdown between reads ticks down without pretending the percentage moved', () => {
  const x = harness();
  x.write(line(100, 274)); x.advance(2000); x.tick();
  x.write(line(120, 274)); x.advance(6000); x.tick();
  const before = x.events[x.events.length - 1].eta;
  x.advance(3000); x.beat();
  const after = x.events[x.events.length - 1].eta;
  assert.equal(after, before - 3, 'three seconds off the estimate');
  assert.equal(x.events[x.events.length - 1].progress.pct, 44, 'the percentage did not move on its own');
});
