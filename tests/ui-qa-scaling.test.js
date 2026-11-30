// UI QA regression tests (pkg/qa-scaling): no hardcoded px, font sizes on the rem
// scale, and the global bidi pass keeps Latin runs out of Arabic text nodes.
// Run with the rest of the suite: npm test.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { scanSources } = require('../qa/check.js');

const ROOT = path.join(__dirname, '..');
const SCALE = [0.75, 0.8125, 0.875, 0.9375, 1, 1.25, 1.5, 2];

test('source scan: no hardcoded px outside hairlines/media/root-base/max() floors', () => {
  const findings = scanSources(ROOT).filter((f) => f.check.startsWith('c-'));
  assert.deepStrictEqual(findings, []);
});

test('every literal font-size in CSS sits on the rem type scale', () => {
  const cssFiles = [];
  const walk = (dir) => {
    for (const name of fs.readdirSync(dir)) {
      const p = path.join(dir, name);
      const st = fs.statSync(p);
      if (st.isDirectory()) { if (!['assets', 'lib', 'data'].includes(name)) walk(p); continue; }
      if (name.endsWith('.css') && name !== 'tv.css' && !name.includes('.bundle.')) cssFiles.push(p); // tv.css has its own 10-foot scale
    }
  };
  walk(path.join(ROOT, 'src'));
  const bad = [];
  const re = /font-size:\s*(0?\.?\d+(?:\.\d+)?)rem/g;
  for (const f of cssFiles) {
    const src = fs.readFileSync(f, 'utf8');
    let m;
    while ((m = re.exec(src))) {
      const v = parseFloat(m[1]);
      if (!SCALE.some((s) => Math.abs(s - v) < 1e-4)) bad.push(`${path.relative(ROOT, f)}: ${m[0]}`);
    }
  }
  assert.deepStrictEqual(bad, []);
});

test('type-scale tokens are on scale and floored at 12px where they can dip below', () => {
  const theme = fs.readFileSync(path.join(ROOT, 'src/css/theme.css'), 'utf8');
  for (const [name, val] of [['--zg-fs-xs', 'max(0.75rem, 12px)'], ['--zg-fs-sm', 'max(0.8125rem, 12px)'], ['--zg-fs-md', '1rem'], ['--zg-fs-lg', '1.25rem'], ['--zg-fs-xl', '1.5rem'], ['--zg-fs-xxl', '2rem']]) {
    assert.ok(theme.includes(`${name}: ${val};`), `${name} should be ${val}`);
  }
});

test('bidi pass: Latin runs inside Arabic text get isolated, Arabic untouched', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/ui/display-size.js'), 'utf8');
  const m = src.match(/const LATRUN = \/(.*?)\/g;/s);
  assert.ok(m, 'display-size.js should define LATRUN');
  const LATRUN = new RegExp(m[1], 'g');
  const runs = (t) => { LATRUN.lastIndex = 0; const out = []; let x; while ((x = LATRUN.exec(t))) out.push(x[0]); return out; };
  assert.deepStrictEqual(runs('وضع التليفزيون (F11)'), ['(F11)']);
  assert.deepStrictEqual(runs('مفيش جوايا أي لعبة ولا BIOS ولا مشغّل'), ['BIOS']);
  assert.deepStrictEqual(runs('الـ core هو إضافة صغيرة جوه RetroArch بتشغّل جهاز معين'), ['core', 'RetroArch']);
  assert.deepStrictEqual(runs('مساء الخير. يلا نلعب'), []);
});

test('voice: no exclamation marks or emoji in Arabic strings of owned UI files', () => {
  const owned = ['home', 'ps-home', 'library', 'detail', 'onboarding', 'graphics', 'help', 'preflight', 'display-size', 'covers'];
  const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{25A0}-\u{25FF}\u{FE0F}]/u;
  const AR = /[\u0600-\u06FF]/;
  const bad = [];
  for (const name of owned) {
    const src = fs.readFileSync(path.join(ROOT, 'src/ui', name + '.js'), 'utf8');
    for (const sm of src.matchAll(/'((?:[^'\\]|\\.)*)'/g)) {
      const str = sm[1];
      if (AR.test(str) && str.includes('!')) bad.push(`${name}.js: exclamation in "${str.slice(0, 40)}"`);
      if (AR.test(str) && EMOJI.test(str)) bad.push(`${name}.js: emoji in "${str.slice(0, 40)}"`);
    }
  }
  assert.deepStrictEqual(bad, []);
});

test('no emoji or symbol glyphs in UI source at all (shared chrome uses the SVG icon pack)', () => {
  // icons.js is exempt: its auto-upgrade map keys on the legacy glyphs it replaces.
  const GLYPH = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{25A0}-\u{25FF}\u{2190}-\u{21FF}\u{2300}-\u{23FF}\u{2715}\u{2B50}\u{3030}\u{303D}\u{3297}\u{3299}\u{FE0F}]/u;
  const files = ['src/app.js', 'main/preflight.js'];
  for (const f of fs.readdirSync(path.join(ROOT, 'src/ui'))) {
    if (f.endsWith('.js') && f !== 'icons.js') files.push('src/ui/' + f);
  }
  const bad = [];
  for (const rel of files) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    for (const sm of src.matchAll(/'((?:[^'\\]|\\.)*)'/g)) {
      if (GLYPH.test(sm[1])) bad.push(`${rel}: glyph in '${sm[1].slice(0, 40)}'`);
    }
    for (const sm of src.matchAll(/`((?:[^`\\]|\\.)*)`/gs)) {
      const s = sm[1].replace(/\$\{[^}]*\}/gs, '');
      if (GLYPH.test(s)) bad.push(`${rel}: glyph in template "${s.trim().slice(0, 40)}"`);
    }
  }
  assert.deepStrictEqual(bad, []);
});
