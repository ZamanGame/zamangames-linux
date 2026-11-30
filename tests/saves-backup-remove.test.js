const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const sb = require('../main/saves-backup');
function mk(root, name, at) {
  fs.mkdirSync(path.join(root, name), { recursive: true });
  fs.writeFileSync(path.join(root, name, 'manifest.json'), JSON.stringify({ at, emus: { retroarch: {} }, files: 1, bytes: 10 }));
}
function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sbrm-'));
  mk(root, '20261128-101500-auto', '2026-11-28T08:15:00Z');
  mk(root, '20261110-101500-manual', '2026-11-10T08:15:00Z');
  mk(root, '20261001-101500-weekly', '2026-10-01T08:15:00Z');
  fs.mkdirSync(path.join(root, 'my-own-folder')); fs.writeFileSync(path.join(root, 'my-own-folder', 'keep.txt'), 'x');
  return root;
}
const now = Date.parse('2026-11-28T12:00:00Z');
test('removes one snapshot by id', () => {
  const root = fixture();
  const r = sb.removeSnapshots({ root, id: '20261110-101500-manual' });
  assert.equal(r.removed, 1);
  assert.deepEqual(sb.listSnapshots(root).map((x) => x.id), ['20261128-101500-auto', '20261001-101500-weekly']);
});
test('removes only snapshots older than N days', () => {
  const root = fixture();
  const r = sb.removeSnapshots({ root, olderThanDays: 30, now });
  assert.equal(r.removed, 1);
  assert.equal(sb.listSnapshots(root).length, 2);
});
test('removes all snapshots but never a folder that is not one of ours', () => {
  const root = fixture();
  const r = sb.removeSnapshots({ root, all: true });
  assert.equal(r.removed, 3);
  assert.ok(fs.existsSync(path.join(root, 'my-own-folder', 'keep.txt')));
});
test('refuses bad arguments and path tricks', () => {
  const root = fixture();
  assert.equal(sb.removeSnapshots({ root }).error, 'bad_args');
  assert.equal(sb.removeSnapshots({ root, id: '../my-own-folder' }).removed, 0);
  assert.ok(fs.existsSync(path.join(root, 'my-own-folder', 'keep.txt')));
});
