const test = require('node:test'); const assert = require('node:assert'); const fs = require('fs'); const path = require('path');
test('electron-builder files cover every top-level runtime folder main.js needs', () => {
  const root = path.join(__dirname, '..'); const pkg = require('../package.json'); const files = pkg.build.files;
  const need = new Set(); const src = fs.readFileSync(path.join(root, 'main.js'), 'utf8') + fs.readFileSync(path.join(root, 'preload.js'), 'utf8');
  for (const m of src.matchAll(/require\('\.\/([^'/]+)(?:\/[^']*)?'\)/g)) need.add(m[1]);
  for (const n of need) {
    const isDir = fs.existsSync(path.join(root, n)) && fs.statSync(path.join(root, n)).isDirectory();
    const ok = isDir ? files.some((f) => f.startsWith(n + '/')) : files.some((f) => f === n || f === n + '.js');
    assert.ok(ok, 'package.json build.files is missing ' + n);
  }
});
