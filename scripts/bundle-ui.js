// Joins the renderer scripts listed in src/index.html into one file (fewer file reads at startup, which is slow on Windows with antivirus scanning).
// Output: src/app.bundle.js + src/index.bundled.html. main.js uses the bundled page when it exists. Dev runs without it keep working.
const fs = require('fs'), path = require('path');
const src = path.join(__dirname, '..', 'src');
// --check: write nothing, exit 1 when a bundle on disk differs from what a fresh build would give.
const CHECK = process.argv.includes('--check');
const realWrite = fs.writeFileSync, realRead = fs.readFileSync;
const pending = new Map(); // check mode: what a fresh build would write, so later steps read it back
if (CHECK) {
  fs.readFileSync = (f, o) => (pending.has(String(f)) ? pending.get(String(f)) : realRead(f, o));
  fs.writeFileSync = (f, c) => {
    pending.set(String(f), String(c));
  };
}
const html = fs.readFileSync(path.join(src, 'index.html'), 'utf8');
const noComments = html.replace(/<!--[\s\S]*?-->/g, '');
const re = /<script src="([^"]+)"><\/script>/g;
const files = []; let m;
while ((m = re.exec(noComments))) files.push(m[1]);
if (!files.length) throw new Error('no scripts found');
const js = files.map(f => '/* ' + f + ' */\n' + fs.readFileSync(path.join(src, f), 'utf8') + '\n;performance.mark("s:' + f + '");').join('\n;\n');
fs.writeFileSync(path.join(src, 'app.bundle.js'), js);
let out = html.replace(/<!--[\s\S]*?-->/g, '');
let first = true;
out = out.replace(re, () => { if (!first) return ''; first = false; return '<script src="app.bundle.js"></script>'; });
fs.writeFileSync(path.join(src, 'index.bundled.html'), out);
console.log('bundled', files.length, 'scripts,', Math.round(js.length / 1024), 'KB');

// Same for the stylesheets: 16 render-blocking file reads become one (order kept, so the cascade is unchanged).
{
  const h = fs.readFileSync(path.join(src, 'index.bundled.html'), 'utf8');
  const lre = /<link rel="stylesheet" href="([^"]+)">/g;
  const sheets = []; let mm;
  while ((mm = lre.exec(h))) sheets.push(mm[1]);
  const css = sheets.map(f => '/* ' + f + ' */\n' + fs.readFileSync(path.join(src, f), 'utf8').split('../assets/').join('assets/')).join('\n');
  fs.writeFileSync(path.join(src, 'app.bundle.css'), css);
  let first2 = true;
  fs.writeFileSync(path.join(src, 'index.bundled.html'), h.replace(lre, () => { if (!first2) return ''; first2 = false; return '<script src="m0.js"></script><link rel="stylesheet" href="app.bundle.css"><script src="m1.js"></script>'; }));
  console.log('bundled', sheets.length, 'stylesheets,', Math.round(css.length / 1024), 'KB');
}
if (CHECK) {
  const bad = [];
  for (const [f, c] of pending) { let cur = null; try { cur = realRead(f, 'utf8'); } catch { /* missing */ } if (cur !== c) bad.push(path.basename(f)); }
  if (bad.length) { console.error('stale bundle: ' + bad.join(', ') + ' (run node scripts/bundle-ui.js)'); process.exit(1); }
  console.log('bundles fresh');
}
