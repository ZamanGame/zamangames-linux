'use strict';
// Box art for catalog cards. Names come from the bundled catalog ("art" = exact libretro-thumbnails name).
// Fetched on demand, one image per card, cached on this PC. Nothing is bundled.
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const covers = require('./covers');
const kv = require('./kv');
const catalog = require('./catalog');

const EXTRA_FOLDERS = { n64: 'Nintendo - Nintendo 64' };
const MAX_BYTES = 3 * 1024 * 1024;
const SAFE = /^[a-z0-9-]{1,80}$/;
const dir = () => path.join(kv.userData(), 'catalog-art');
let busy = 0; const waiting = [];
const slot = () => new Promise((res) => { const go = () => { busy++; res(); }; if (busy < 4) go(); else waiting.push(go); });
const free = () => { busy--; const n = waiting.shift(); if (n) n(); };

function cached(cid, gid) {
  for (const ext of ['.png', '.jpg', '.webp']) { const f = path.join(dir(), cid + '_' + gid + ext); if (fs.existsSync(f)) return f; }
  return null;
}

// -> { url } (file URL) or { none: true }
async function get(cid, gid, enabled) {
  cid = String(cid || ''); gid = String(gid || '');
  if (!SAFE.test(cid) || !SAFE.test(gid)) return { none: true };
  const hit = cached(cid, gid);
  if (hit) return { url: pathToFileURL(hit).href };
  if (!enabled) return { none: true };
  const g = catalog.find(cid, gid);
  const folder = covers.folderFor(cid) || EXTRA_FOLDERS[cid];
  if (!g || !g.art || !folder) return { none: true };
  await slot();
  try {
    const urls = [covers.buildGithubUrl(folder, g.art), covers.buildUrl(covers.DEFAULT_BASE, folder, g.art)];
    let buf = null;
    for (const url of urls) {
      try {
        const res = await fetch(url, { headers: { 'User-Agent': 'ZamanGames' }, signal: AbortSignal.timeout(15000) });
        if (res.ok) { buf = Buffer.from(await res.arrayBuffer()); break; }
      } catch { /* try the next host */ }
    }
    if (!buf) return { none: true };
    const ext = buf.length <= MAX_BYTES ? covers.sniffImage(buf) : null;
    if (!ext) return { none: true };
    fs.mkdirSync(dir(), { recursive: true });
    const f = path.join(dir(), cid + '_' + gid + ext);
    fs.writeFileSync(f, buf);
    return { url: pathToFileURL(f).href };
  } catch { return { none: true }; } finally { free(); }
}

module.exports = { get, cached };
