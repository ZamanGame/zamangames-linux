// The UI bundles (src/app.bundle.js, app.bundle.css, index.bundled.html) are built from src/ by
// scripts/bundle-ui.js. A stale bundle ships old UI, so fail the suite when one is out of date.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { spawnSync } = require('child_process');

const fs = require('fs');
const built = fs.existsSync(path.join(__dirname, '..', 'src', 'app.bundle.css'));

test('UI bundles are up to date with their sources', { skip: !built && 'bundles are build output and not present' }, () => {
  const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'bundle-ui.js'), '--check'], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr || r.stdout);
});
