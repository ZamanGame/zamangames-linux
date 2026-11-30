// F3: every theme in src/css/onboarding.css must keep text contrast >= 4.5:1. Plain node, no Electron.
const test = require('node:test'), assert = require('node:assert');
const fs = require('fs'), path = require('path');
const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'css', 'onboarding.css'), 'utf8');
function themes() {
  const out = {};
  for (const m of css.matchAll(/html\[data-theme="([\w-]+)"\]\s*\{([^}]*--bg:[^}]*)\}/g)) {
    out[m[1]] = Object.fromEntries([...m[2].matchAll(/--([\w-]+):\s*([^;]+)/g)].map(x => [x[1], x[2].trim()]));
  }
  return out;
}
function rgba(c) {
  c = c.trim();
  let m = c.match(/^#([0-9a-f]{6})$/i); if (m) return [0, 2, 4].map(i => parseInt(m[1].substr(i, 2), 16)).concat(1);
  m = c.match(/^#([0-9a-f]{3})$/i); if (m) return [...m[1]].map(x => parseInt(x + x, 16)).concat(1);
  m = c.match(/^rgba?\(([^)]+)\)/); if (m) { const p = m[1].split(',').map(Number); return [p[0], p[1], p[2], p[3] ?? 1]; }
  throw new Error('bad color ' + c);
}
const over = (fg, bg) => { const a = fg[3]; return [0, 1, 2].map(i => fg[i] * a + bg[i] * (1 - a)).concat(1); };
const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

test('three themes exist', () => { assert.deepStrictEqual(Object.keys(themes()).sort(), ['contrast', 'dark', 'light']); });
for (const [name, v] of Object.entries(themes())) {
  test(`theme ${name}: text contrast >= 4.5`, () => {
    const bg = rgba(v.bg), panel = rgba(v.panel), panel2 = rgba(v.panel2);
    const pairs = [['text/bg', v.text, bg], ['text/panel', v.text, panel], ['text/panel2', v.text, panel2],
      ['mute/bg', v.mute, bg], ['mute/panel', v.mute, panel], ['mute/panel2', v.mute, panel2],
      ['btn-text/accent', v['btn-text'], rgba(v.accent)], ['accent2/bg', v.accent2, bg], ['accent2/panel', v.accent2, panel],
      ['ok/okbg', v.ok, over(rgba(v.okbg), panel)], ['bad/badbg', v.bad, over(rgba(v.badbg), panel)],
      ['ok/panel2', v.ok, panel2], ['bad/panel2', v.bad, panel2]];
    for (const [label, fg, back] of pairs) {
      const r = ratio(rgba(fg), back);
      assert.ok(r >= 4.5, `${name} ${label} = ${r.toFixed(2)}`);
    }
  });
}
