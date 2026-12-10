// Screenshot helper (not a test): the PS3 preparing screen in both languages, at the three payload
// shapes the watcher really sends - a real module count, a blind wait, and a game-data install.
// Usage: npm i --no-save puppeteer-core && node tests/ps3-prep-shot.js [outDir]
// (puppeteer-core is deliberately NOT a dependency: with it installed the TV browser tests start running,
// and four of them fail on this build. That gap is reported separately; the shot helper is opt-in.)
const path = require('path');
const H = require('./tv-harness');

const outDir = process.argv[2] || '/downloads';

const PAYLOADS = [
  { name: 'compile', o: { compiling: true, secs: 42, system: 'ps3', progress: { pct: 38, done: 104, total: 274 }, eta: 95, moduleDone: 104, moduleTotal: 274, est: { total: 120, left: 78, runs: 3, basis: 'picture' } } },
  { name: 'blind', o: { waiting: true, blind: true, secs: 61, system: 'ps3', est: { total: 120, left: 59, runs: 3, basis: 'any' } } },
  { name: 'install', o: { installing: true, secs: 12, system: 'ps3', est: null } },
];

(async () => {
  const out = [];
  for (const lang of ['ar', 'en']) {
    const x = await H.launch({ lang, w: 1280, h: 800 });
    try {
      for (const p of PAYLOADS) {
        await x.emit('ps3:prepare', p.o);
        await x.sleep(400);
        const file = path.join(outDir, `ps3-prep-${p.name}-${lang}.png`);
        await x.page.screenshot({ path: file });
        const read = await x.ev(() => {
          const el = document.querySelector('#busy');
          if (!el) return null;
          const nums = [...el.querySelectorAll('.busy-nums .pn')].map((d) => ({ v: d.querySelector('b').textContent, k: d.querySelector('span').textContent }));
          return { hidden: el.classList.contains('hidden'), full: el.classList.contains('busy-full'), text: el.querySelector('.busy-txt').textContent, sub: el.querySelector('.busy-sub').textContent, nums };
        });
        out.push({ lang, phase: p.name, file, read, errors: x.errors.slice() });
      }
    } finally { await x.close(); }
  }
  for (const r of out) console.log(JSON.stringify(r));
})().catch((e) => { console.error('FAILED', e && e.message); process.exit(1); });
