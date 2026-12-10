// A require() of a module that does not exist throws inside a try/catch and silently skips everything
// after it. That is exactly what happened to main/launcher.js: it asked for ./fps-overlay, the file was
// missing, and the screen filter behind it never ran on any launch. This test keeps that class of gap
// visible: every relative require in the launch path must resolve to a real file.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const FILES = ['main.js', 'main/launcher.js', 'main/ipc.js'];

for (const file of FILES) {
  test('every relative require in ' + file + ' resolves', () => {
    const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
    const rel = [...src.matchAll(/require\((['"])(\.[^'"]+)\1\)/g)].map((m) => m[2]);
    assert.ok(rel.length > 0, 'no relative requires found in ' + file);
    const missing = rel.filter((r) => {
      try { require.resolve(path.resolve(ROOT, path.dirname(file), r)); return false; } catch { return true; }
    });
    assert.deepStrictEqual(missing, [], 'missing modules in ' + file);
  });
}
