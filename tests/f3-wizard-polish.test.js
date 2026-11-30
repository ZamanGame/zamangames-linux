// Walkthrough fixes: play-time label wording (ar said "play hours" while the value is a
// duration in minutes too) and the emus-step clip (bounded scroll regions in the wizard CSS).
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path'); const vm = require('vm');
const src = (f) => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');

test('i18n: playTime is "play time", not "play hours", in both locales', () => {
  const ctx = { BRAND: { name: { ar: 'ألعاب زمان', en: 'Zaman Games' } } };
  vm.createContext(ctx);
  vm.runInContext(src('i18n.js') + '\n;I18N', ctx);
  const I18N = vm.runInContext('I18N', ctx);
  assert.equal(I18N.ar.playTime, 'وقت اللعب');
  assert.equal(I18N.en.playTime, 'Play time');
});

test('css: wizard emus list and doctor report are bounded so 768px screens show whole rows', () => {
  const css = src(path.join('css', 'onboarding.css'));
  assert.match(css, /\.f3-emus\{[^}]*max-height/, 'emu rows list has its own bounded scroll');
  assert.match(css, /\[data-f3doc\]\{[^}]*max-height/, 'doctor report has its own bounded scroll');
});

test('onboarding: emus step wraps rows in the bounded list element', () => {
  const js = src(path.join('ui', 'onboarding.js'));
  assert.ok(js.includes('<div class="f3-emus">${emus}</div>'), 'emu rows are wrapped');
});

test('i18n: TV-mode play label is also "play time" (was the same hours mismatch)', () => {
  const js = src(path.join('ui', 'input.js'));
  assert.match(js, /f4Played: 'وقت اللعب'/, 'ar TV label fixed');
  assert.doesNotMatch(js, /f4Played: 'ساعات اللعب'/, 'old hours wording gone');
});

test('onboarding: language switch re-renders the wizard dialog title', () => {
  const js = src(path.join('ui', 'onboarding.js'));
  assert.ok(js.includes("dlg.setTitle(t('f3wTitle'))"), 'title re-rendered on lang switch');
});

test('css: wizard devices groups are bounded like the emus list', () => {
  const js = src(path.join('ui', 'onboarding.js'));
  assert.ok(js.includes('<div class="f3-devs">'), 'devices groups wrapped');
  const css = src(path.join('css', 'onboarding.css'));
  assert.match(css, /\.f3-devs\{[^}]*max-height/, 'devices groups have their own bounded scroll');
});
