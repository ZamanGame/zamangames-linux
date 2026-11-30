'use strict';
// Library catalog: games per console. Sources, merged in this order:
// bundled file (consoles only), cached copy of the site file, then the user's own file.
// The bundled file lists only free, legally redistributable games (open-source homebrew) with licence, source and SHA-256.
// Other names carry no link: the user adds the link in his own file.
const fs = require('fs');
const path = require('path');
const https = require('https');
const kv = require('./kv');
const { SYSTEMS } = require('../src/systems');
const { parseUrl } = require('./downloader');

const REMOTE = 'https://zamangame.github.io/library-catalog.json';
const CACHE = 'library-catalog-cache.json';
const USER_FILE = 'library-catalog.json';
const MAX_BYTES = 2 * 1024 * 1024;

const str = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');

function normalize(raw) {
  const out = new Map();
  const list = raw && Array.isArray(raw.consoles) ? raw.consoles : [];
  for (const c of list) {
    const id = str(c && c.id, 20);
    if (!SYSTEMS.some((s) => s.id === id)) continue;
    const games = out.get(id) || new Map();
    for (const g of Array.isArray(c.games) ? c.games : []) {
      const title = str(g && g.title, 120);
      if (!title) continue;
      const gid = str(g.id, 80) || title.toLowerCase();
      const url = parseUrl(g.url) ? str(g.url, 2000) : '';
      const cover = parseUrl(g.cover) ? str(g.cover, 2000) : '';
      const sha256 = /^[0-9a-f]{64}$/i.test(str(g.sha256, 64)) ? str(g.sha256, 64).toLowerCase() : '';
      games.set(gid, { id: gid, title, info: str(g.info, 240), cover, url, genre: str(g.genre, 12), art: str(g.art, 160), license: str(g.license, 40), source: str(g.source, 200), sha256: url ? sha256 : '' });
    }
    out.set(id, games);
  }
  return out;
}

function merge(...sources) {
  const all = new Map();
  for (const m of sources) {
    for (const [cid, games] of m) {
      const cur = all.get(cid) || new Map();
      for (const [gid, g] of games) {
        const old = cur.get(gid) || {};
        const next = { ...old, ...g };
        // A hash only vouches for the link it was published with.
        if (old.url && g.url && old.url !== g.url && !g.sha256) next.sha256 = '';
        cur.set(gid, next);
      }
      all.set(cid, cur);
    }
  }
  return [...all].map(([id, games]) => ({ id, games: [...games.values()] }));
}

function readFile(p) { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } }
const userFilePath = () => path.join(kv.userData(), USER_FILE);

function load() {
  const bundled = readFile(path.join(__dirname, '..', 'src', 'data', 'library-catalog.json'));
  const cached = kv.readJson(CACHE, null);
  const mine = readFile(userFilePath());
  return merge(normalize(bundled), normalize(cached), normalize(mine));
}

function ensureUserFile() {
  const p = userFilePath();
  if (!fs.existsSync(p)) {
    const sample = { version: 1, consoles: [{ id: 'ps1', games: [{ title: 'Game name', info: 'optional text', url: '' }] }] };
    fs.writeFileSync(p, JSON.stringify(sample, null, 2));
  }
  return p;
}

// Best effort refresh of the cached site file. Never throws; offline keeps the old cache.
function refresh(url = REMOTE) {
  return new Promise((resolve) => {
    let done = false;
    const fin = (r) => { if (!done) { done = true; resolve(r); } };
    try {
      const req = https.get(url, { headers: { 'User-Agent': 'ZamanGames' } }, (res) => {
        if (res.statusCode !== 200) { res.resume(); return fin(false); }
        const parts = []; let n = 0;
        res.on('data', (c) => { n += c.length; if (n > MAX_BYTES) { req.destroy(); return fin(false); } parts.push(c); });
        res.on('end', () => {
          try { const j = JSON.parse(Buffer.concat(parts).toString('utf8')); if (Array.isArray(j.consoles)) { kv.writeJson(CACHE, j); return fin(true); } } catch { /* invalid */ }
          fin(false);
        });
        res.on('error', () => fin(false));
      });
      req.on('error', () => fin(false));
      req.setTimeout(8000, () => { req.destroy(); fin(false); });
    } catch { fin(false); }
  });
}

function find(cid, gid) {
  const c = load().find((x) => x.id === cid);
  return (c && c.games.find((g) => g.id === gid)) || null;
}

module.exports = { find, load, normalize, merge, refresh, ensureUserFile, userFilePath, REMOTE };
