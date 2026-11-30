const test = require('node:test'); const assert = require('node:assert'); const g = require('../main/handlers/guides');
test('guides: known system returns steps and official sources; switch is hidden', () => {
  const p = g.guide('ps2'); assert.ok(p && p.stepsAr.length > 0 && p.sources.every((s) => /^https:\/\//.test(s.url)));
  assert.equal(g.guide('switch'), null); assert.equal(g.guide('nope'), null);
});
test('guides: only urls from the data can be opened', () => {
  assert.equal(g.allowedUrl(g.guide('ps2').sources[0].url), true); assert.equal(g.allowedUrl('https://evil.example/x'), false); assert.equal(g.allowedUrl('http://pcsx2.net/docs/setup/bios/'), false);
});
