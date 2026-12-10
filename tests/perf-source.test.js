// Frame-rate sources and the MangoHud log parser: honest detection, honest maths.
const test = require('node:test');
const assert = require('node:assert');
const S = require('../main/perf-source');
const L = require('../main/perf-log');

test('perf-source: only a source that reports frames counts as usable', () => {
  const only = (present) => (name) => ({ status: present.includes(name) ? 0 : 1, stdout: present.includes(name) ? '/usr/bin/' + name : '' });
  const without = S.detect({ env: {}, run: only([]) });
  assert.deepStrictEqual(without.usable, []);
  assert.match(without.note, /مفيش مصدر/);
  const withMango = S.detect({ env: {}, run: only(['mangohud', 'nvidia-smi']) });
  assert.deepStrictEqual(withMango.usable, ['mangohud']);
  // nvidia-smi is present but reports no frames: it must never be listed as a usable fps source.
  assert.ok(withMango.sources.some((s) => s.id === 'nvidia-smi' && s.available && s.fps === false));
});

test('perf-source: the session type is read from the environment, Wayland first', () => {
  assert.strictEqual(S.sessionKind({ WAYLAND_DISPLAY: 'wayland-0', DISPLAY: ':0' }), 'wayland');
  assert.strictEqual(S.sessionKind({ DISPLAY: ':0' }), 'x11');
  assert.strictEqual(S.sessionKind({}), 'unknown');
});

test('perf-log: reads the header, not fixed column positions', () => {
  const csv = 'os,cpu_load,fps,frametime\nA,10,60,16.6\nA,12,59,16.9\nA,11,58,17.2\n';
  const s = L.parseCsv(csv);
  assert.strictEqual(s.frames, 3);
  assert.strictEqual(s.avgFps, 59);
  assert.ok(s.p95FrameMs > 16 && s.p95FrameMs < 18);
});

test('perf-log: a log with no fps or frametime column is not a measurement', () => {
  assert.strictEqual(L.parseCsv('cpu_load,gpu_load\n10,20\n'), null);
  assert.strictEqual(L.parseCsv(''), null);
  assert.strictEqual(L.parseCsv('fps,frametime\n'), null);
});

test('perf-log: the 1% low shows the stutter an average hides', () => {
  // 99 good frames and 1 terrible one: the average stays high, the low does not.
  const rows = Array.from({ length: 99 }, (_, i) => 'A,' + (i + 1) + ',60,16.6').join('\n');
  const s = L.parseCsv('x,idx,fps,frametime\n' + rows + '\nA,100,8,125\n');
  assert.ok(s.avgFps > 55);
  assert.ok(s.lowFps < 30, 'the slow tail must pull the low down, got ' + s.lowFps);
});

test('perf-log: the verdict never calls an unmeasured game smooth', () => {
  assert.strictEqual(L.verdict(null), 'no_measurement');
  assert.strictEqual(L.verdict({ avgFps: 60, lowFps: 55 }), 'smooth');
  assert.strictEqual(L.verdict({ avgFps: 48 }), 'playable');
  assert.strictEqual(L.verdict({ avgFps: 31 }), 'slow');
});
