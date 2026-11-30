'use strict';
// One-off maintainer script: matches each catalog title to an exact libretro-thumbnails box-art name
// (offline, from the shipped file lists) and writes it as "art" in src/data/library-catalog.json.
// Usage: node scripts/build-catalog-art.js   (n64 needs network: its file list is not shipped)
const fs = require('fs');
const path = require('path');
const covers = require('../main/covers');
const FILE = path.join(__dirname, '..', 'src', 'data', 'library-catalog.json');
const EXTRA = { n64: 'Nintendo - Nintendo 64' };
(async () => {
  const cat = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  let hit = 0, total = 0;
  for (const c of cat.consoles) {
    const folder = covers.folderFor(c.id) || EXTRA[c.id];
    if (!folder) continue;
    let index = covers.bundledIndex(folder);
    if (!index) index = await covers.fetchIndex(folder);
    if (!index) { console.log('no index for', c.id); continue; }
    for (const g of c.games) {
      total++;
      const tries = [' (USA)', ' (World)', ' (USA, Europe)', ' (Europe)', ' (USA, Australia)', ' (Japan, USA)', ' (Japan)'];
      const titles = [g.title.replace(/:/g, ' -')];
      const m = g.title.match(/^The (.+)$/); if (m) titles.push(m[1] + ', The');
      titles.push(g.title);
      let name = null;
      for (const t of titles) { for (const r of tries) { const k = covers.normKey(t + r); if (index.has(k)) { name = index.get(k); break; } } if (name) break; }
      if (!name) { const f = covers.matchInIndex(index, g.title); if (f && !/\[|\(\d{3,4}\)|\((Beta|Proto|Demo|Unl|Hack|Pirate)/i.test(f)) name = f; }
      if (name) { g.art = name; hit++; } else delete g.art;
    }
    console.log(c.id, c.games.filter((g) => g.art).length + '/' + c.games.length);
  }
  fs.writeFileSync(FILE, JSON.stringify(cat, null, 0).replace(/\{"id":"/g, '\n{"id":"'));
  console.log('matched', hit, 'of', total);
})();
