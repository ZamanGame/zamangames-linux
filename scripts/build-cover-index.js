// Build the bundled cover name indexes: one JSON per system (normKey -> exact libretro file name).
// Run manually with a GitHub token when refreshing: GITHUB_TOKEN=... node scripts/build-cover-index.js
// The app uses these as a fallback when the live GitHub trees API is unreachable or rate-limited.
const fs = require('fs'); const path = require('path'); const https = require('https');
const FOLDERS = {
  atari: 'Atari - 2600', genesis: 'Sega - Mega Drive - Genesis', ps1: 'Sony - PlayStation',
  ps2: 'Sony - PlayStation 2', ps3: 'Sony - PlayStation 3', psp: 'Sony - PlayStation Portable',
  nes: 'Nintendo - Nintendo Entertainment System', snes: 'Nintendo - Super Nintendo Entertainment System',
  gba: 'Nintendo - Game Boy Advance', gb: 'Nintendo - Game Boy', gbc: 'Nintendo - Game Boy Color', mastersystem: 'Sega - Master System - Mark III', ds: 'Nintendo - Nintendo DS', '3ds': 'Nintendo - Nintendo 3DS', dc: 'Sega - Dreamcast',
};
const normKey = (n) => String(n).toLowerCase().replace(/\.png$/i, '').replace(/[^a-z0-9]+/g, '');
const repoFor = (f) => f.replace(/ /g, '_');
function get(u) {
  return new Promise((resolve, reject) => {
    const headers = { 'User-Agent': 'ZamanGames-cover-index', Accept: 'application/vnd.github+json' };
    if (process.env.GITHUB_TOKEN) headers.Authorization = 'Bearer ' + process.env.GITHUB_TOKEN;
    https.get(u, { headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString('utf8') }));
    }).on('error', reject);
  });
}
(async () => {
  const outDir = path.join(__dirname, '..', 'src', 'data', 'cover-index');
  const manifest = {};
  for (const [sys, folder] of Object.entries(FOLDERS)) {
    const u = 'https://api.github.com/repos/libretro-thumbnails/' + encodeURIComponent(repoFor(folder)) + '/git/trees/master?recursive=1';
    const r = await get(u);
    if (r.status !== 200) { console.log(sys, 'SKIP http', r.status); continue; }
    const d = JSON.parse(r.body);
    if (d.truncated) { console.log(sys, 'SKIP truncated'); continue; }
    const names = {};
    for (const t of d.tree || []) {
      const p = t && t.path;
      if (typeof p !== 'string' || !p.startsWith('Named_Boxarts/') || !p.endsWith('.png')) continue;
      const name = p.slice('Named_Boxarts/'.length, -4);
      const k = normKey(name);
      if (k && !(k in names)) names[k] = name;
    }
    const file = path.join(outDir, sys + '.json');
    fs.writeFileSync(file, JSON.stringify({ folder, count: Object.keys(names).length, names }));
    manifest[sys] = { folder, count: Object.keys(names).length };
    console.log(sys, Object.keys(names).length, 'names');
    await new Promise((r2) => setTimeout(r2, 400));
  }
  fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify({ generated: new Date().toISOString().slice(0, 10), systems: manifest }, null, 1));
})().catch((e) => { console.error(e); process.exit(1); });
