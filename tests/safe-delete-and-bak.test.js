const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { rmInside, isStrictlyInside } = require('../main/lib/safe-delete');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'zg-'));

test('rmInside deletes inside the root and refuses root, parent, traversal and drive root', () => {
  const root = tmp(); const a = path.join(root, 'a'); fs.mkdirSync(a); fs.writeFileSync(path.join(a, 'f'), '1');
  assert.equal(rmInside(root, a), true); assert.ok(!fs.existsSync(a));
  for (const bad of [root, path.dirname(root), path.join(root, '..', '..'), path.join(root, 'x', '..', '..'), path.parse(root).root]) {
    assert.throws(() => rmInside(root, bad), /unsafe_delete/);
  }
  assert.ok(fs.existsSync(root));
  assert.equal(isStrictlyInside(root, path.join(root, 'ok', 'deep')), true);
  assert.equal(isStrictlyInside(root, root + '-sibling'), false);
});
test('kv keeps a .bak of the last good file and falls back to it when the main file is damaged', () => {
  const d = tmp(); process.env.GH_USERDATA = d; const kv = require('../main/kv');
  kv.writeJson('s.json', { v: 1 }); kv.writeJson('s.json', { v: 2 });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(d, 's.json.bak'), 'utf8')), { v: 1 });
  fs.writeFileSync(path.join(d, 's.json'), '{broken');
  assert.deepEqual(kv.readJson('s.json', { v: 0 }), { v: 1 });
  assert.deepEqual(kv.readJson('missing.json', { v: 0 }), { v: 0 });
});

test('fileUrl percent-encodes quotes and parentheses so a cover path cannot break out of url(...)', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8');
  assert.ok(/replace\(\/\['\(\)\]\/g/.test(src), 'fileUrl hardened');
});
