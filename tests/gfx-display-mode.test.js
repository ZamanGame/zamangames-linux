// Regression: settings -> graphics tab rendered "undefined" for widescreen / pixelPerfect
// because option label keys were built from the mode name (gfxMode + Capitalized(mode)),
// which only matches gfxModeDefault / gfxModeStretch. Run: node --test tests/gfx-display-mode.test.js
const test = require('node:test');
const assert = require('node:assert');

function loadSection(displayMode) {
  const I18N = { ar: {}, en: {} };
  let sectionFn = null;
  const GH = {
    state: { settings: { graphics: displayMode ? { display: { mode: displayMode } } : {} } },
    registerSettingsSection(group, fn) { sectionFn = fn; },
    t(key) { return I18N.ar[key]; },
    esc(s) { return String(s); },
  };
  global.window = { ZGGraphics: require('../src/graphics') };
  global.I18N = I18N;
  global.GH = GH;
  delete require.cache[require.resolve('../src/ui/graphics.js')];
  require('../src/ui/graphics.js');
  assert.ok(sectionFn, 'graphics settings section registered');
  return sectionFn().html;
}

test('every display mode renders a real Arabic label, never undefined', () => {
  for (const mode of ['default', 'widescreen', 'pixelPerfect', 'stretch', undefined]) {
    const html = loadSection(mode);
    assert.ok(!/undefined/.test(html), 'html contains "undefined" for mode ' + mode);
    for (const label of ['زي ما المشغّل بيختار', 'تليفزيون عريض / 4K (16:9)', 'بكسل كامل (أدق صورة)', 'مدّ الصورة لملء الشاشة']) {
      assert.ok(html.includes(label), 'missing label "' + label + '" for mode ' + mode);
    }
  }
});

test('saved widescreen mode is the selected option', () => {
  const html = loadSection('widescreen');
  assert.ok(html.includes('<option value="widescreen" selected>'), 'widescreen not selected');
});

test('unknown saved mode falls back to the default (widescreen)', () => {
  const html = loadSection('bogus');
  assert.ok(html.includes('<option value="widescreen" selected>'), 'widescreen (DISPLAY_MODE_DEFAULT) not selected');
});
