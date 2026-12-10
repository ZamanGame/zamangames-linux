// The preparing screen's "expected" time comes from finished runs on this machine and nothing else
// (owner 2026-12-08). No invented numbers: with no finished run there is no estimate at all.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gh-ps3-stats-'));
process.env.GH_USERDATA = dir;
const stats = require('../main/ps3-stats');

test('nothing is estimated before a run has finished', () => {
  assert.equal(stats.estimate(), null);
  assert.equal(stats.left(30), null);
});

test('runs that reached a picture give the expected total, and the left time counts down', () => {
  stats.record({ secs: 90, picture: true, compiled: true });
  stats.record({ secs: 120, picture: true, compiled: true });
  const e = stats.estimate();
  assert.equal(e.total, 105);
  assert.equal(e.runs, 2);
  assert.equal(e.basis, 'picture');
  assert.equal(stats.left(45).left, 60);
  assert.equal(stats.left(999).left, 0, 'never below zero');
});

test('a warm start is not averaged, and a run with no picture is only the fallback', () => {
  stats.record({ secs: 6, picture: true, compiled: true }); // warm start: ignored
  assert.equal(stats.estimate().total, 105);
  const before = stats.estimate();
  stats.record({ secs: 200, picture: false, compiled: false }); // ended with no picture
  assert.equal(stats.estimate().total, before.total, 'a run with a picture still outranks it');
});

test('with no picture run at all, every finished preparation is the basis and it says so', () => {
  const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'gh-ps3-stats2-'));
  process.env.GH_USERDATA = dir2;
  delete require.cache[require.resolve('../main/kv')];
  delete require.cache[require.resolve('../main/ps3-stats')];
  const s2 = require('../main/ps3-stats');
  s2.record({ secs: 40, picture: false });
  s2.record({ secs: 80, picture: false });
  const e = s2.estimate();
  assert.equal(e.total, 60);
  assert.equal(e.basis, 'any');
  assert.equal(s2.left(20).left, 40);
});
