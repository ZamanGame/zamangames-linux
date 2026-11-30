// 1.3.3 suggestion 4: search on the rail home and rail library (not only the all-games grid).
// Source-level guards, same style as f3-wizard-polish / ux-walkthrough.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const src = (f) => fs.readFileSync(path.join(__dirname, '..', 'src', 'ui', f), 'utf8');

for (const f of ['ps-home.js', 'ps-library.js']) {
  test(`${f}: has a search box bound to normSearch-filtered rows`, () => {
    const js = src(f);
    assert.match(js, /type="search"/, 'search input rendered');
    assert.ok(js.includes('normSearch'), 'filtering goes through the shared Arabic-aware normSearch');
    assert.match(js, /query = ''/, 'query state kept across re-renders');
    assert.match(js, /if \([^\n]*INPUT\|TEXTAREA[^\n]*\) return;/, 'typing in the box is not tile navigation');
  });
}

test('ps-home: no-result state renders a message instead of a broken hero', () => {
  const js = src('ps-home.js');
  assert.ok(js.includes('psNoResults'), 'no-results key used');
  assert.ok(js.includes('zps-noresults'), 'no-results element rendered');
});

test('ps-library: query narrows the rows of the current filter', () => {
  const js = src('ps-library.js');
  assert.ok(js.includes('buildRowsRaw()'), 'raw rows built first');
  assert.match(js, /row\.games\.filter\(g => norm\(g\.title\)\.includes\(q\)\)/, 'games filtered by the query');
});
