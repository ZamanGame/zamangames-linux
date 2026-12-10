// F2 unit tests: pure helpers from src/ui/detail.js (plain node, no Electron).
const test = require('node:test');
const assert = require('node:assert');
const f2 = require('../src/ui/detail.js');

test('parseTags splits, trims, dedupes, supports Arabic comma', () => {
  assert.deepStrictEqual(f2.parseTags('سباق, action ، Action،  ,rpg; racing'), ['سباق', 'action', 'rpg', 'racing']);
  assert.deepStrictEqual(f2.parseTags(''), []);
});

test('normalizeSessions handles array, {sessions}, keyed map and filters by game', () => {
  const a = { gameId: 'g1', start: 1000, end: 61000, exitCode: 0 };
  const b = { id: 'g2', start: 5000, end: 65000 };
  assert.deepStrictEqual(f2.normalizeSessions([a, b], 'g1').length, 1);
  assert.deepStrictEqual(f2.normalizeSessions({ sessions: [a, b] }, 'g2').length, 1);
  assert.deepStrictEqual(f2.normalizeSessions({ byGame: { g1: [a], g2: [b] } }, 'g2').length, 1);
  assert.strictEqual(f2.normalizeSessions(undefined, 'g1').length, 0);
  // B4 shape: {id: gameId, start, end, exitCode} -> id treated as game id
  assert.deepStrictEqual(f2.normalizeSessions([a, b], 'g2')[0].secs, 60);
});

test('bucketSessions buckets last 14 days with totals', () => {
  const now = new Date('2026-11-26T15:00:00').getTime();
  const s = [{ start: now - 3600e3, end: now - 1800e3 }, { start: now - 86400e3 * 3, end: now - 86400e3 * 3 + 600e3 }];
  const bk = f2.bucketSessions(s, 14, now);
  assert.strictEqual(bk.length, 14);
  assert.strictEqual(bk[13].secs, 1800);
  assert.strictEqual(bk[10].secs, 600);
  const chart = f2.chartSvg(bk, {});
  assert.ok(chart.svg.includes('<svg'));
  assert.ok(chart.total === 2400);
});

test('reduceProgress tracks a download run and results', () => {
  let st = f2.reduceProgress(null, { type: 'start', total: 3 });
  assert.strictEqual(st.active, true);
  st = f2.reduceProgress(st, { status: 'found', gameId: 'a', title: 'A', done: 1, total: 3 });
  st = f2.reduceProgress(st, { status: 'missing', gameId: 'b', title: 'B' });
  st = f2.reduceProgress(st, { status: 'error', gameId: 'c', title: 'C', error: 'network offline' });
  assert.strictEqual(st.done, 3);
  assert.strictEqual(st.active, false);
  assert.strictEqual(st.results.length, 3);
  assert.strictEqual(st.results[2].status, 'error');
  assert.strictEqual(st.results[1].status, 'missing');
});

test('reduceProgress understands the real backend event shape (nested result)', () => {
  // Regression: covers:progress sends { done, total, running, result: { id, title, status, reason } };
  // the reducer used to look only at top-level evt.status, so the counter and result rows never updated.
  let st = f2.reduceProgress(null, { type: 'start', total: 2 });
  st = f2.reduceProgress(st, { done: 1, total: 2, running: true, result: { id: 'a', title: 'Game A', status: 'found', file: '/x/a.png' } });
  assert.strictEqual(st.done, 1);
  assert.strictEqual(st.total, 2);
  assert.strictEqual(st.results.length, 1);
  assert.strictEqual(st.results[0].status, 'found');
  assert.strictEqual(st.results[0].title, 'Game A');
  st = f2.reduceProgress(st, { done: 2, total: 2, running: false, result: { id: 'b', title: 'Game B', status: 'error', reason: 'HTTP 429' } });
  assert.strictEqual(st.results.length, 2);
  assert.strictEqual(st.results[1].status, 'error');
  assert.strictEqual(st.results[1].error, 'HTTP 429');
  assert.strictEqual(st.active, false);
  st = f2.reduceProgress(st, { done: 2, total: 2, running: false, finished: true, summary: { found: 1, error: 1 } });
  assert.strictEqual(st.active, false);
});

test('failureInfo maps payloads', () => {
  assert.deepStrictEqual(f2.failureInfo({ id: 'g1', error: 'spawn_failed' }).code, 'spawn_failed');
  assert.strictEqual(f2.failureInfo({ gameId: 'g1', exitCode: 1 }).code, 'exit_code');
  assert.strictEqual(f2.failureInfo({}).code, 'unknown');
});

test('failureInfo: the launcher crash payload (numeric code + reason text) is exit_code, never unknown', () => {
  const f = f2.failureInfo({ id: 'g1', code: 1, reason: 'Exited with code 1 after 3s: EBOOT failed', tail: ['x'], lastLine: 'EBOOT failed' });
  assert.strictEqual(f.code, 'exit_code');
  assert.strictEqual(f.exitCode, 1);
  assert.strictEqual(f.lastLine, 'EBOOT failed');
  // a spawn failure (code null, "Could not start" reason) is spawn_failed
  assert.strictEqual(f2.failureInfo({ id: 'g1', code: null, reason: 'Could not start: spawn ENOENT' }).code, 'spawn_failed');
  // the emulator's last line falls back to the reason tail when lastLine is absent
  assert.strictEqual(f2.failureInfo({ id: 'g1', code: 1, reason: 'Exited with code 1 after 3s: EBOOT failed' }).lastLine, 'EBOOT failed');
});

test('discWarn flags a disc whose evidence disagrees with its folder system', () => {
  assert.deepStrictEqual(f2.discWarn({ system: 'ps1', discEvidence: 'ps2' }), { system: 'ps2' });
});

test('discWarn returns null when there is no mismatch or input is unusable', () => {
  assert.strictEqual(f2.discWarn({ system: 'ps1', discEvidence: null }), null);
  assert.strictEqual(f2.discWarn({ system: 'ps1', discEvidence: 'ps1' }), null);
  assert.strictEqual(f2.discWarn(null), null);
});
