// Post-update start verification (main/update-verify.js): the running build against the version the
// last verified download was for.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const uv = require('../main/update-verify');

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'uv-'));
const app = (v) => ({ getVersion: () => v, getPath: () => '' });

test('the decision is a plain comparison of the recorded version with the running one', () => {
  assert.equal(uv.decide({ record: null, failed: false, current: '1.0.26-linux.6' }), 'none');
  assert.equal(uv.decide({ record: { version: '1.0.26-linux.6' }, failed: false, current: '1.0.26-linux.6' }), 'matched');
  assert.equal(uv.decide({ record: { version: '1.0.26-linux.6' }, failed: false, current: '1.0.26-linux.5' }), 'mismatch');
  assert.equal(uv.decide({ record: null, failed: true, current: '1.0.26-linux.5' }), 'report-rollback', 'a failure file outranks everything');
  assert.equal(uv.decide({ record: { version: '1.0.26-linux.6' }, failed: true, current: '1.0.26-linux.6' }), 'report-rollback');
});

test('a verified download records the version it was for', () => {
  const d = dir();
  assert.equal(uv.recordTarget(d, '1.0.26-linux.6'), true);
  assert.deepEqual(uv.readRecord(d).version, '1.0.26-linux.6');
  assert.equal(uv.recordTarget(d, ''), false, 'no version, no record');
});

test('the update landed: the record is cleared and the log says matched', () => {
  const d = dir();
  uv.recordTarget(d, '1.0.26-linux.6');
  const lines = [];
  const r = uv.onAppStart({ app: app('1.0.26-linux.6'), userData: d, log: (ev, o) => lines.push([ev, o]) });
  assert.equal(r.state, 'matched');
  assert.equal(r.rolledBack, null);
  assert.equal(fs.existsSync(path.join(d, uv.RECORD)), false, 'record cleared');
  assert.equal(lines[0][0], 'update.verify');
  assert.equal(lines[0][1].step, 'matched');
});

test('the update did not land: it is reported with the wanted and the running version', () => {
  const d = dir();
  uv.recordTarget(d, '1.0.26-linux.6');
  const lines = [];
  const r = uv.onAppStart({ app: app('1.0.26-linux.5'), userData: d, log: (ev, o) => lines.push([ev, o]) });
  assert.equal(r.state, 'mismatch');
  assert.equal(r.want, '1.0.26-linux.6');
  assert.equal(r.ran, '1.0.26-linux.5');
  assert.match(r.rolledBack, /version_mismatch_want_1\.0\.26-linux\.6_ran_1\.0\.26-linux\.5/);
  assert.equal(lines[0][0], 'update.rolledback');
  assert.equal(fs.existsSync(path.join(d, uv.FAILED)), true, 'kept on disk so a crash does not lose it');
  assert.equal(uv.state(d).rolledBack, r.rolledBack, 'the UI gets the reason');
  assert.equal(fs.existsSync(path.join(d, uv.FAILED)), false, 'and it is cleared after being shown once');
});

test('a failure left by an earlier run is reported once, then dropped', () => {
  const d = dir();
  fs.writeFileSync(path.join(d, uv.FAILED), 'version_mismatch_want_1.0.26-linux.6_ran_1.0.26-linux.4');
  const lines = [];
  const r = uv.onAppStart({ app: app('1.0.26-linux.4'), userData: d, log: (ev, o) => lines.push([ev, o]) });
  assert.equal(r.state, 'report-rollback');
  assert.match(r.rolledBack, /1\.0\.26-linux\.6/);
  assert.equal(fs.existsSync(path.join(d, uv.FAILED)), false);
  const again = uv.onAppStart({ app: app('1.0.26-linux.4'), userData: d, log: () => {} });
  assert.equal(again.state, 'none', 'said once, not on every start');
});

test('a normal start does nothing at all', () => {
  const d = dir();
  const lines = [];
  const r = uv.onAppStart({ app: app('1.0.26-linux.5'), userData: d, log: (ev, o) => lines.push([ev, o]) });
  assert.equal(r.state, 'none');
  assert.equal(lines.length, 0);
});
