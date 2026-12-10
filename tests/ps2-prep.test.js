// PS2 preparation: the same pipeline as PS3 (our window on top until the game starts, a reveal, a
// timer) with a different signal. PS2 has no PPU compile to watch, so the watcher keys off the core's
// log activity with short caps instead of the ten-minute PS3 blind cap.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const prep = require('../main/ps3-prep');

function fakeClock(t0 = 1000000) {
  const c = { t: t0, now: () => c.t, advance: (ms) => { c.t += ms; } };
  return c;
}

test('PS2: the core writing anything counts as work, and a log that stops growing means the game is up', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ps2prep-'));
  const log = path.join(dir, 'retroarch.log');
  fs.writeFileSync(log, '');
  const clock = fakeClock();
  const events = [];
  const w = prep.start({
    profile: 'ps2', logFiles: [log], now: clock.now, pollMs: 1e9,
    notify: (o) => events.push(['notify', o]), log: () => {}, onReveal: (o) => events.push(['reveal', o]),
  });
  // the core starts writing: activity, no reveal yet
  fs.appendFileSync(log, '[INFO] [Core] Content loaded\n');
  clock.advance(500); w._tick();
  assert.equal(events.filter((e) => e[0] === 'reveal').length, 0, 'must not reveal while the log grows');
  // the log stops growing: the game itself has started
  clock.advance(prep.PS2_QUIET_MS + 100); w._tick();
  const reveals = events.filter((e) => e[0] === 'reveal');
  assert.equal(reveals.length, 1, 'one reveal');
  assert.equal(reveals[0][1].reason, 'activity-quiet');
  w.stop();
});

test('PS2: no readable log at all still hands the screen back inside the PS2 cap, never the PS3 one', () => {
  const clock = fakeClock();
  const events = [];
  const w = prep.start({
    profile: 'ps2', logFiles: [path.join(os.tmpdir(), 'definitely-not-there.log')], now: clock.now, pollMs: 1e9,
    notify: () => {}, log: () => {}, onReveal: (o) => events.push(o),
  });
  clock.advance(prep.PS2_CAP_MS + 200); w._tick();
  assert.equal(events.length, 1, 'revealed once');
  assert.equal(events[0].reason, 'no-signal');
  assert.ok(prep.PS2_CAP_MS < prep.REVEAL_CAP_MS, 'PS2 cap is shorter than the PS3 one');
  assert.ok(prep.PS2_BLIND_CAP_MS < prep.LONG_CAP_MS, 'PS2 blind cap is shorter than the PS3 one');
  w.stop();
});

test('PS3 behaviour is unchanged: a log that never says "compiling" reveals at the PS3 cap', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ps3prep-'));
  const log = path.join(dir, 'RPCS3.log');
  fs.writeFileSync(log, 'boot\n');
  const clock = fakeClock();
  const events = [];
  const w = prep.start({
    profile: 'ps3', logFiles: [log], now: clock.now, pollMs: 1e9,
    notify: () => {}, log: () => {}, onReveal: (o) => events.push(o),
  });
  // The log grows but never says "compiling": that is the PS3 "no signal" case, not the blind one.
  fs.appendFileSync(log, '[INFO] [Core] booting\n');
  clock.advance(1000); w._tick();
  clock.advance(prep.REVEAL_CAP_MS + 200); w._tick();
  assert.equal(events.length, 1);
  assert.equal(events[0].reason, 'no-signal');
  w.stop();
});
