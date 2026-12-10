// OWNER: backend package B2 (covers service).
// Optional, OFF by default, user-triggered only. Fetches box art from the public libretro thumbnails server
// (documented at https://docs.libretro.com/guides/roms-playlists-thumbnails/ ). Never called at startup.
const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');

const DEFAULT_BASE = 'https://thumbnails.libretro.com';
// Folder = libretro playlist/thumbnail repo name (verified to exist as github.com/libretro-thumbnails/<name with _>).
// null = no known libretro set, shown to the user as "unsupported".
const LIBRETRO_FOLDERS = {
  atari: 'Atari - 2600',
  genesis: 'Sega - Mega Drive - Genesis',
  ps1: 'Sony - PlayStation',
  ps2: 'Sony - PlayStation 2',
  ps3: 'Sony - PlayStation 3',
  psp: 'Sony - PlayStation Portable',
  switch: null,
  // systems that backend package B3 may add
  nes: 'Nintendo - Nintendo Entertainment System',
  snes: 'Nintendo - Super Nintendo Entertainment System',
  gba: 'Nintendo - Game Boy Advance',
  gb: 'Nintendo - Game Boy',
  gbc: 'Nintendo - Game Boy Color',
  mastersystem: 'Sega - Master System - Mark III',
  ds: 'Nintendo - Nintendo DS',
  '3ds': 'Nintendo - Nintendo 3DS',
  dc: 'Sega - Dreamcast',
};
const folderFor = (systemId) => (Object.prototype.hasOwnProperty.call(LIBRETRO_FOLDERS, systemId) ? LIBRETRO_FOLDERS[systemId] : null);

// libretro rule: the characters & * / : ` < > ? \ | (and ") in a title become _ in the file name.
// No-Intro names never carry trademark marks either, so they are dropped (SFO titles have them).
function libretroName(name) { return String(name).replace(/[™®©]/g, '').replace(/[&*\/:`<>?\\|"]/g, '_').replace(/\s+/g, ' ').trim(); }

function buildUrl(baseUrl, folder, name, type = 'Named_Boxarts') {
  const base = String(baseUrl || DEFAULT_BASE).replace(/\/+$/, '');
  return `${base}/${encodeURIComponent(folder)}/${type}/${encodeURIComponent(libretroName(name))}.png`;
}

// Fallback host (verified: serves the same files from the libretro-thumbnails GitHub org; repo name = folder with spaces as _).
const GITHUB_RAW = 'https://raw.githubusercontent.com/libretro-thumbnails';
function buildGithubUrl(folder, name, type = 'Named_Boxarts') {
  return `${GITHUB_RAW}/${encodeURIComponent(folder.replace(/ /g, '_'))}/master/${type}/${encodeURIComponent(libretroName(name))}.png`;
}
const ARTICLE_RE = /^(The|A|An) (.+?)(\s[-:].*)?$/;
const REGION_TAGS = ['(USA)', '(USA, Europe)', '(Europe)', '(World)', '(Japan)', '(Japan, USA)', '(USA, Australia)'];
// Dump names often carry a subtitle the No-Intro set never has ("Winning Eleven 3 - Final Version").
// The part before the first " - " / " : " is the real title candidate.
const stripSubtitle = (t) => {
  const v = String(t || '').replace(/\s*[\[(][^\])]*[\])]/g, '').split(/\s[-–—:]\s/)[0].trim();
  return v && v !== String(t).trim() ? v : null;
};
// Ordered file-name guesses for one game. The libretro names are No-Intro style: "Title (Region)".
// extraTitles: higher-confidence display names the caller already knows (PS3: PARAM.SFO TITLE)
// - they are tried first, before any file-name guess.
function candidateNames(romPath, cleanedTitle, extraTitles) {
  const base = path.basename(romPath, path.extname(romPath)).replace(/_/g, ' ');
  const out = [];
  const add = (n) => { const v = libretroName(n); if (v && !out.includes(v)) out.push(v); };
  const withArticleLast = (t) => { const m = t.match(ARTICLE_RE); return m ? `${m[2]}, ${m[1]}${m[3] || ''}` : t; };
  for (const x of Array.isArray(extraTitles) ? extraTitles : []) {
    const clean = String(x || '').replace(/[™®©]/g, '').replace(/\s+/g, ' ').trim();
    if (clean) { add(clean); add(withArticleLast(clean)); }
  }
  add(base);                                                           // exact file name (often already No-Intro)
  add(base.replace(/\s*\[[^\]]*\]/g, ''));                              // without [!] [b1] tags
  // Subtitle-stripped variants come before the region guesses: they are what the
  // No-Intro set actually carries ("Winning Eleven 3", not "Winning Eleven 3 - Final Version").
  const stripped = [stripSubtitle(base), stripSubtitle(cleanedTitle)].filter(Boolean);
  for (const s of stripped) { add(s); add(withArticleLast(s)); }
  for (const s of stripped) { if (/^winning eleven\b/i.test(s)) add(s.replace(/^winning eleven\b/i, 'World Soccer Winning Eleven')); }
  const hasRegion = /\([^)]*\)/.test(base);
  if (!hasRegion) {
    for (const r of REGION_TAGS) { add(`${cleanedTitle} ${r}`); add(`${withArticleLast(cleanedTitle)} ${r}`); }
  } else {
    const noTags = base.replace(/\s*[\[(][^\])]*[\])]/g, '').trim();
    add(withArticleLast(base.replace(/\s*\[[^\]]*\]/g, '')));
    add(`${withArticleLast(noTags)} ${(base.match(/\([^)]*\)/) || [''])[0]}`);
  }
  add(cleanedTitle); add(withArticleLast(cleanedTitle));
  // Common short names players rename their own dumps to (the index resolves the full title).
  // PS1 Winning Eleven is filed under "World Soccer Winning Eleven" on the libretro set.
  const ALIASES = [[/^pes\b/i, 'Pro Evolution Soccer'], [/^gta\b/i, 'Grand Theft Auto'], [/^winning eleven\b/i, 'World Soccer Winning Eleven']];
  for (const [re, full] of ALIASES) {
    for (const src of [cleanedTitle, ...stripped]) {
      if (!re.test(src)) continue;
      const exp = src.replace(re, full);
      add(exp); add(withArticleLast(exp));
      for (const r of REGION_TAGS) { add(`${exp} ${r}`); add(`${withArticleLast(exp)} ${r}`); }
    }
  }
  return out.slice(0, 12);
}

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
const JPEG_MAGIC = Buffer.from([0xff, 0xd8, 0xff]);
const MAX_BYTES = 12 * 1024 * 1024; // archive.org cover scans run several MB
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
// Extension from the real file header (never the URL): .png or .jpg, else null.
function sniffExt(buf) {
  if (!buf || buf.length < 8) return null;
  if (buf.subarray(0, 4).equals(PNG_MAGIC)) return '.png';
  if (buf.subarray(0, 3).equals(JPEG_MAGIC)) return '.jpg';
  return null;
}

// ---- PS2 serial -> real title via the official PCSX2 GameIndex.yaml ----
// (github.com/PCSX2/pcsx2 bin/resources/GameIndex.yaml). Fetched once, cached on disk
// like the libretro indexes; serial-named dumps ("SLUS_209.46.iso") then match by name.
const GAMEINDEX_URL = 'https://raw.githubusercontent.com/PCSX2/pcsx2/master/bin/resources/GameIndex.yaml';
const GI_REGION_TAG = { 'NTSC-U': '(USA)', 'NTSC-J': '(Japan)', 'PAL': '(Europe)' };
function parseGameIndex(text) {
  const map = new Map();
  let cur = null;
  for (const line of String(text || '').split('\n')) {
    const h = line.match(/^([A-Z]{4}-\d{5}):\s*$/);
    if (h) { cur = h[1]; continue; }
    if (!cur) continue;
    const n = line.match(/^  name: "(.*)"\s*$/) || line.match(/^  name: (\S.*)\s*$/);
    if (n) { const e = map.get(cur) || {}; e.name = n[1].replace(/"$/, ''); map.set(cur, e); continue; }
    const r = line.match(/^  region: "?([^"\n]+?)"?\s*$/);
    if (r) { const e = map.get(cur) || {}; e.region = r[1]; map.set(cur, e); }
  }
  return map;
}
async function fetchGameIndex(o, fetchOpts) {
  try {
    const r = await fetchRetry(GAMEINDEX_URL, fetchOpts);
    if (r.status !== 200 || !r.body) return null;
    const map = parseGameIndex(r.body.toString('utf8'));
    return map.size ? map : null;
  } catch { return null; }
}
const GI_TTL = 30 * 24 * 3600 * 1000;
function readGameIndexCache(dir) {
  try {
    const d = JSON.parse(fs.readFileSync(path.join(dir, 'pcsx2-gameindex.json'), 'utf8'));
    if (!d || Date.now() - d.at > GI_TTL || !d.names) return null;
    return new Map(Object.entries(d.names));
  } catch { return null; }
}
function writeGameIndexCache(dir, map) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'pcsx2-gameindex.json'), JSON.stringify({ at: Date.now(), names: Object.fromEntries(map) }));
  } catch { /* best-effort */ }
}

// ---- per-system name index ----
// Some sets name files with a prefix the ROM does not carry (Redump PS1: "CTR - Crash Team Racing (USA).png"),
// so blind name guesses 404 even though the cover exists. The libretro-thumbnails GitHub org exposes the full
// file list through its git API; we fetch it once per system (cached on disk for 30 days) and match with
// normalized containment. If the index cannot be fetched the blind guesses below still run.
const INDEX_TTL = 30 * 24 * 3600 * 1000;
const normKey = (n) => String(n).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\.png$/i, '').replace(/[^a-z0-9]+/g, '');
// Tokens for the subset match: lowercased alnum words, accents folded, region/edition
// tags in (..) and [..] ignored so they never count for or against a match.
const tokensOf = (n) => String(n).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/\s*[\[(][^\])]*[\])]/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
const repoFor = (folder) => String(folder).replace(/ /g, '_');
function indexUrl(folder) {
  return 'https://api.github.com/repos/libretro-thumbnails/' + encodeURIComponent(repoFor(folder)) + '/git/trees/master?recursive=1';
}
// Fetch the system's file list. Resolves a Map(normKey -> exact name without .png) or null on any failure.
async function fetchIndex(folder, { timeoutMs = 20000 } = {}) {
  return new Promise((resolve) => {
    let u;
    try { u = new URL(indexUrl(folder)); } catch { return resolve(null); }
    const req = https.get(u, { headers: { 'User-Agent': 'ZamanGames-covers/1.2', Accept: 'application/vnd.github+json' }, timeout: timeoutMs }, (res) => {
      if (res.statusCode !== 200) { res.resume(); return resolve(null); }
      const chunks = []; let n = 0;
      res.on('data', (c) => { n += c.length; if (n > 40 * 1024 * 1024) req.destroy(new Error('index too large')); else chunks.push(c); });
      res.on('end', () => {
        try {
          const tree = JSON.parse(Buffer.concat(chunks).toString('utf8')).tree || [];
          const map = new Map();
          for (const t of tree) {
            const p = t && t.path;
            if (typeof p !== 'string' || !p.startsWith('Named_Boxarts/') || !p.endsWith('.png')) continue;
            const name = p.slice('Named_Boxarts/'.length, -4);
            const k = normKey(name);
            if (k && !map.has(k)) map.set(k, name);
          }
          resolve(map.size ? map : null);
        } catch { resolve(null); }
      });
      res.on('error', () => resolve(null));
    });
    req.on('timeout', () => { req.destroy(); resolve(null); });
    req.on('error', () => resolve(null));
  });
}
// Bundled fallback index (scripts/build-cover-index.js): the live GitHub trees API is rate-limited
// per IP and unreliable behind shared/CGNAT connections; these ship inside the installer.
const SYS_BY_FOLDER = Object.fromEntries(Object.entries(LIBRETRO_FOLDERS).filter(([, f]) => f).map(([s, f]) => [f, s]));
const bundledByFolder = new Map();
function bundledIndex(folder) {
  if (bundledByFolder.has(folder)) return bundledByFolder.get(folder);
  let map = null;
  const sys = SYS_BY_FOLDER[folder];
  if (sys) {
    try {
      const d = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'src', 'data', 'cover-index', sys + '.json'), 'utf8'));
      if (d && d.names) map = new Map(Object.entries(d.names));
    } catch { /* shipped index missing: blind guesses still run */ }
  }
  bundledByFolder.set(folder, map);
  return map;
}
function readIndexCache(dir, folder) {
  try {
    const f = path.join(dir, 'index-' + normKey(folder) + '.json');
    const d = JSON.parse(fs.readFileSync(f, 'utf8'));
    if (!d || Date.now() - d.at > INDEX_TTL || !d.names) return null;
    return new Map(Object.entries(d.names));
  } catch { return null; }
}
function writeIndexCache(dir, folder, map) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index-' + normKey(folder) + '.json'), JSON.stringify({ at: Date.now(), names: Object.fromEntries(map) }));
  } catch { /* cache is best-effort */ }
}
// Find the exact server name for one candidate using normalized containment (handles prefixes like
// "CTR - " and tag differences). Short candidates are skipped so a vague title cannot hijack another game.
function matchInIndex(index, candidate) {
  const c = normKey(candidate);
  if (!c || c.length < 6) return null;
  let best = null, multi = false;
  if (index.has(c)) return index.get(c);
  const baseOf = (n) => String(n).replace(/\s*\(.*$/, '').trim().toLowerCase();
  for (const [k, name] of index) {
    if (k === c || (k.length >= c.length ? k.includes(c) : c.includes(k))) {
      if (best && baseOf(best[1]) !== baseOf(name)) multi = true;
      if (!best || k.length < best[0].length) best = [k, name];
    }
  }
  if (best) return multi ? null : best[1];
  // Token-subset fallback: every candidate token must appear in the index name's tokens
  // (region/edition tags ignored) and the index name may add at most 3 extra tokens,
  // which covers prefixes like "World Soccer" or "CTR -". The fewest-extra win stands;
  // a tie is ambiguous and matches nothing - a wrong cover is worse than none.
  const ct = tokensOf(candidate);
  if (ct.length < 2) return null;
  let pick = null, ambiguous = false;
  for (const [, name] of index) {
    const it = tokensOf(name);
    if (it.length > ct.length + 3) continue;
    const set = new Set(it);
    if (!ct.every((t) => set.has(t))) continue;
    const extra = it.filter((t) => !ct.includes(t)).length;
    if (!pick || extra < pick.extra) { pick = { name, extra }; ambiguous = false; }
    else if (extra === pick.extra && name !== pick.name) ambiguous = true;
  }
  return pick && !ambiguous ? pick.name : null;
}

// ---- extra art sources (run only after every libretro name guess misses) ----
// GameTDB: DS/3DS cover art indexed by the ROM's 4-character game code.
const GAMETDB_BASE = 'https://art.gametdb.com';
function gametdbUrls(system, code, tdbRegions) {
  const folder = system === '3ds' ? '3ds' : system === 'ds' ? 'ds' : null;
  if (!folder || !code) return [];
  const kinds = ['coverfullHQ', 'coverHQ', 'cover'];
  const out = [];
  for (const region of tdbRegions(code)) for (const kind of kinds) out.push(`${GAMETDB_BASE}/${folder}/${kind}/${region}/${encodeURIComponent(code)}.png`);
  return out;
}

// archive.org cover scans: open API, no key. Community scans are titled like
// "Batman - Arkham Asylum [BLUS-30279-F] (Canada) (Sony Playstation 3) - Cover, Media
// Scans", so a serial or an exact title + system word finds them. High resolution
// (these are 600-1200 DPI scans), much bigger than the libretro thumbs.
const AO_API = 'https://archive.org';
const AO_SYS_HINT = {
  atari: 'atari', genesis: 'genesis', ps1: 'playstation', ps2: 'playstation 2', ps3: 'playstation 3',
  psp: 'psp', nes: 'nintendo', snes: 'nintendo', gba: 'game boy', gb: 'game boy', gbc: 'game boy color', mastersystem: 'master system', ds: 'nintendo ds', '3ds': 'nintendo 3ds', dc: 'dreamcast',
};
function aoQueries(g) {
  const qs = [];
  if (g.serial) qs.push('title:(' + g.serial + ')');
  const best = String((g.extraTitles && g.extraTitles[0]) || g.title || '').replace(/[™®©:]/g, ' ').replace(/\s+/g, ' ').trim();
  const hint = AO_SYS_HINT[g.system] || '';
  if (best.length >= 4 && hint) qs.push('title:(' + best + ' ' + hint + ')');
  return qs;
}
async function aoSearch(q, o, fetchOpts) {
  const url = AO_API + '/advancedsearch.php?q=' + encodeURIComponent(q) + '&fl%5B%5D=identifier&fl%5B%5D=title&rows=8&output=json';
  const r = await fetchRetry(url, { ...fetchOpts, timeoutMs: 15000 });
  if (r.status !== 200 || !r.body) return [];
  try { return (JSON.parse(r.body.toString('utf8')).response || {}).docs || []; } catch { return []; }
}
// Conservative acceptance: a serial hit needs [SERIAL] in the scan title; a name hit needs
// the full game title AND the system word AND a cover/box word - a vague match is worse
// than no cover (it would glue the wrong art to the game).
// A scan title must be about THIS game, not merely mention its name: whole words only, and
// at most two extra words beyond the game, the system and cover words ("Spyro ... Crash demo"
// must not match a game called "Crash").
const AO_FILLER = new Set(['cover', 'covers', 'scan', 'scans', 'box', 'front', 'back', 'art', 'artwork', 'sony', 'usa', 'ntsc', 'pal', 'europe', 'japan', 'the', 'of', 'a', 'and', 'for', 'game', 'games', 'video', 'ps', 'ps1', 'psx', 'ps2', 'ps3', 'psp']);
function aoTitleIsAbout(docTitle, g) {
  const want = tokensOf((g.extraTitles && g.extraTitles[0]) || g.title || '');
  if (!want.length) return false;
  const have = tokensOf(docTitle);
  const hay = ' ' + have.join(' ') + ' ';
  if (!hay.includes(' ' + want.join(' ') + ' ')) return false; // whole words, in order
  const skip = new Set([...want, ...tokensOf(AO_SYS_HINT[g.system] || ''), ...AO_FILLER]);
  return have.filter((x) => !skip.has(x)).length <= 2;
}
function aoPickItem(docs, g) {
  const serialN = g.serial ? normKey(g.serial) : null;
  const titleN = normKey((g.extraTitles && g.extraTitles[0]) || g.title || '');
  const hintN = normKey(AO_SYS_HINT[g.system] || '');
  let best = null;
  for (const d of docs) {
    const t = normKey(d && d.title);
    if (!t || !d.identifier) continue;
    let score = 0;
    if (serialN && t.includes(serialN)) score += 3;
    if (titleN && titleN.length >= 4 && t.includes(titleN) && aoTitleIsAbout(d.title, g)) score += 2;
    if (hintN && t.includes(hintN)) score += 1;
    if (/cover|box|scan/i.test(String(d.title))) score += 1;
    const need = serialN && t.includes(serialN) ? 3 : 4; // name-only: title+system+cover word
    if (score >= need && (!best || score > best.score)) best = { id: d.identifier, title: d.title, score };
  }
  return best;
}
function aoPickFile(files) {
  const imgs = (files || []).filter((f) => {
    const n = String(f && f.name || '').toLowerCase();
    if (!/\.(png|jpg|jpeg)$/.test(n)) return false;
    if (n.startsWith('__ia_') || n.endsWith('_thumb.jpg')) return false; // item-level thumbnails
    const size = Number(f.size) || 0;
    return size > 20000 && size <= MAX_BYTES;
  });
  if (!imgs.length) return null;
  const named = imgs.find((f) => /front|cover|box|0000|_01\./i.test(f.name));
  const pick = named || imgs.slice().sort((a, b) => (Number(b.size) || 0) - (Number(a.size) || 0))[0];
  return pick.name;
}
async function aoFetch(itemId, fileName, o, fetchOpts) {
  const r = await fetchRetry(AO_API + '/download/' + encodeURIComponent(itemId) + '/' + fileName.split('/').map(encodeURIComponent).join('/'), { ...fetchOpts, timeoutMs: 25000 });
  return r.status === 200 && r.body ? r.body : null;
}

// Default extra sources, in order. Each resolves { body, name } or null.
// Wikipedia box art: the last source in the chain, for systems whose own set is thin (Xbox 360
// ships 12 box arts in the libretro set). English Wikipedia keeps the official cover on the game's
// article as a fair-use file, and the API needs no key. Resolution is small (roughly 250-400 px on
// the long side), which is what a card actually shows, so this never replaces a real set cover; it
// only fills a tile that would otherwise show bare letters. The API answers 429 to rapid calls, so
// requests are spaced out and a title that misses is remembered for the session.
const WIKI_API = 'https://en.wikipedia.org/w/api.php';
const WIKI_GAP_MS = 1100;
let wikiLastCall = 0;
const wikiMisses = new Set();
async function wikiSpacing() {
  const wait = WIKI_GAP_MS - (Date.now() - wikiLastCall);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  wikiLastCall = Date.now();
}
// Wikipedia answers 429 when a whole library is scanned, and a throttled answer says nothing about
// whether the article has a cover. Two live measurements of the same 10 Xbox 360 titles gave 8/12
// and then 2/10 purely from throttling, so a throttled title must not be remembered as "no cover"
// for the rest of the session (that is what made a scanned library look permanently coverless).
const WIKI_BACKOFF_MS = [3000, 8000];
function wikiBackoffMs(attempt) {
  const i = Math.max(0, Math.min(attempt | 0, WIKI_BACKOFF_MS.length - 1));
  return WIKI_BACKOFF_MS[i];
}
// Only a real answer - a page that exists and has no usable cover, or no article at all - is worth
// remembering. Throttled or failed attempts stay retryable.
function wikiRememberMiss(throttled) { return !throttled; }
// One title must not hold a whole cover job hostage: a live run of "Halo - Reach" walked every
// candidate form and took 18 s, then 38 s on the next pass. A single title gets this long, then the
// pass gives up on it without remembering it as coverless, so a later job can try again.
const WIKI_TITLE_BUDGET_MS = 20000;
function wikiOutOfTime(started, now) { return (now - started) >= WIKI_TITLE_BUDGET_MS; }
// Article titles to try, most specific first. A dump name is not an article name: region and
// revision tags are dropped, and " (video game)" disambiguates titles that share a name.
function wikiArticleTitles(title) {
  const t = String(title || '').replace(/\s*[\[(][^\])]*[\])]/g, ' ').replace(/[™®©]/g, '').replace(/\s+/g, ' ').trim();
  if (t.length < 2 || !/[a-z]/i.test(t)) return [];
  const out = [];
  const add = (v) => { const s = String(v || '').trim(); if (s && !out.includes(s)) out.push(s); };
  add(t); add(t + ' (video game)');
  // A dump name often carries a subtitle the article does not ("Winning Eleven 3 - Final Version").
  const head = t.replace(/\s+-\s+.*$/, '').trim();
  if (head && head !== t) { add(head); add(head + ' (video game)'); }
  // No-Intro dump names use " - " where Wikipedia uses ": " (Call of Duty 4 - Modern Warfare).
  const colon = t.replace(/\s+-\s+/g, ': ');
  if (colon !== t) { add(colon); add(colon + ' (video game)'); }
  return out.slice(0, 5);
}
// Pick the cover file out of an article's image list. Anything that is clearly a logo, an icon or
// a gameplay shot is refused: a wrong picture is worse than the letters it would replace.
const WIKI_COVER_RE = /(cover|box\s*art|boxart|boxshot|box_art)/i;
const WIKI_NOT_RE = /(logo|icon|symbol|screenshot|map|chart|font)/i;
function wikiPickFile(files) {
  const imgs = (Array.isArray(files) ? files : []).filter((f) => typeof f === 'string' && /\.(png|jpe?g)$/i.test(f));
  return imgs.find((f) => WIKI_COVER_RE.test(f) && !WIKI_NOT_RE.test(f)) || null;
}
// The article we landed on has to BE this game, not just mention it. "Halo - Reach" once resolved
// through the bare title "Halo" to the Combat Evolved box art; a cover of the wrong game is worse
// than the letters it would replace, so a title that only matches loosely is refused.
function wikiTitleMatches(pageTitle, candidate) {
  const norm = (v) => String(v || '').toLowerCase().replace(/\s*\(video game\)\s*$/i, '').replace(/[^a-z0-9]+/g, '');
  const a = norm(pageTitle), b = norm(candidate);
  return !!a && a === b;
}

function wikiJson(body) { try { return JSON.parse(body.toString('utf8')); } catch { return null; } }
async function wikipediaSource(g, o, fetchOpts) {
  const titles = wikiArticleTitles(g && g.title);
  if (!titles.length) return null;
  const key = titles[0].toLowerCase();
  if (wikiMisses.has(key)) return null;
  let throttled = false;
  const started = Date.now();
  for (const t of titles) {
    if (wikiOutOfTime(started, Date.now())) { throttled = true; break; }
    await wikiSpacing();
    let d = null;
    try {
      let r = await fetchOnce(WIKI_API + '?action=query&format=json&redirects=1&prop=images&imlimit=40&titles=' + encodeURIComponent(t),
        { timeoutMs: 8000, track: fetchOpts && fetchOpts.track });
      for (let a = 0; r.status === 429 && a < WIKI_BACKOFF_MS.length; a++) {
        throttled = true;
        await new Promise((x) => setTimeout(x, wikiBackoffMs(a)));
        r = await fetchOnce(WIKI_API + '?action=query&format=json&redirects=1&prop=images&imlimit=40&titles=' + encodeURIComponent(t), { timeoutMs: 8000 });
      }
      if (r.status === 429) continue;
      if (r.status === 200 && r.body) d = wikiJson(r.body);
    } catch { throttled = true; continue; }
    const page = d && d.query && d.query.pages && Object.values(d.query.pages)[0];
    if (!page || page.missing !== undefined) continue;
    if (!wikiTitleMatches(page.title, t)) continue;
    const file = wikiPickFile((page.images || []).map((i) => i && i.title));
    if (!file) continue;
    await wikiSpacing();
    let info = null;
    try {
      const r = await fetchOnce(WIKI_API + '?action=query&format=json&prop=imageinfo&iiprop=url%7Csize&titles=' + encodeURIComponent(file),
        { timeoutMs: 8000, track: fetchOpts && fetchOpts.track });
      if (r.status === 200 && r.body) info = wikiJson(r.body);
    } catch { continue; }
    const ip = info && info.query && info.query.pages && Object.values(info.query.pages)[0];
    const meta = ip && ip.imageinfo && ip.imageinfo[0];
    if (!meta || !meta.url || (meta.width && meta.width < 200)) continue;
    await wikiSpacing();
    // fetchRetry needs retries/backoffMs/isCancelled present: with retries undefined its loop never
    // runs and it throws undefined, which is what made the first live run miss every title.
    const imgOpts = { retries: 2, backoffMs: 400, ...fetchOpts, timeoutMs: 12000, isCancelled: (fetchOpts && fetchOpts.isCancelled) || (() => false) };
    const img = await fetchRetry(meta.url, imgOpts).catch(() => null);
    if (!img || img.status !== 200 || !img.body || !sniffExt(img.body)) continue;
    return { body: img.body, name: 'Wikipedia ' + String(file).replace(/^File:/, ''), source: 'wikipedia' };
  }
  if (wikiRememberMiss(throttled)) wikiMisses.add(key);
  return null;
}

function defaultExtraSources() {
  return [
    async (g, o, fetchOpts) => {
      const romId = require('./rom-id');
      for (const u of gametdbUrls(g.system, g.code, romId.tdbRegions)) {
        try {
          const r = await fetchRetry(u, { ...fetchOpts, timeoutMs: 6000 });
          if (r.status === 200 && r.body && sniffExt(r.body)) return { body: r.body, name: 'GameTDB ' + g.code, source: 'gametdb' };
        } catch { /* try next */ }
      }
      return null;
    },
    async (g, o, fetchOpts) => {
      for (const q of aoQueries(g)) {
        let docs = [];
        try { docs = await aoSearch(q, o, fetchOpts); } catch { continue; }
        const item = aoPickItem(docs, g);
        if (!item) continue;
        let meta = null;
        try {
          const r = await fetchRetry(AO_API + '/metadata/' + encodeURIComponent(item.id), { ...fetchOpts, timeoutMs: 15000 });
          if (r.status === 200 && r.body) meta = JSON.parse(r.body.toString('utf8'));
        } catch { continue; }
        const file = meta && aoPickFile(meta.files);
        if (!file) continue;
        const body = await aoFetch(item.id, file, o, fetchOpts).catch(() => null);
        if (body && sniffExt(body)) return { body, name: 'archive.org: ' + item.title, source: 'archive.org' };
      }
      return null;
    },
    // Last: a fair-use cover from the game's own Wikipedia article. Small, but real box art beats
    // a card that shows nothing but letters.
    wikipediaSource,
  ];
}

// GET one url. Resolves { status, body? } ; rejects on network error/timeout. `track` registers the request for cancel.
function fetchOnce(url, { timeoutMs, track, redirects = 3 }) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return reject(new Error('bad protocol'));
    const lib = u.protocol === 'https:' ? https : http;
    const req = lib.get(u, { headers: { 'User-Agent': 'ZamanGames-covers/1.2' }, timeout: timeoutMs }, (res) => {
      // Follow redirects (archive.org downloads 302 to a storage node).
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && redirects > 0) {
        res.resume();
        let next;
        try { next = new URL(res.headers.location, u).toString(); } catch { return resolve({ status: res.statusCode }); }
        return resolve(fetchOnce(next, { timeoutMs, track, redirects: redirects - 1 }));
      }
      if (res.statusCode !== 200) { res.resume(); return resolve({ status: res.statusCode }); }
      const chunks = []; let n = 0;
      res.on('data', (c) => { n += c.length; if (n > MAX_BYTES) { req.destroy(new Error('too large')); } else chunks.push(c); });
      res.on('end', () => resolve({ status: 200, body: Buffer.concat(chunks) }));
      res.on('error', reject);
    });
    if (track) track(req);
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  });
}
// Retry on network errors, 429 and 5xx with exponential backoff. 404 is final.
async function fetchRetry(url, o) {
  let lastErr;
  for (let a = 0; a <= o.retries; a++) {
    if (o.isCancelled()) throw new Error('cancelled');
    try {
      const r = await fetchOnce(url, o);
      if (r.status === 429 || r.status >= 500) { lastErr = new Error('HTTP ' + r.status); }
      else return r;
    } catch (e) { if (o.isCancelled()) throw new Error('cancelled'); lastErr = e; }
    if (a < o.retries) await sleep(o.backoffMs * 2 ** a);
  }
  throw lastErr;
}

// Pixel size from the file header (PNG IHDR / JPEG SOF). null when unknown.
function imgSize(buf) {
  try {
    if (!buf || buf.length < 24) return null;
    if (buf.subarray(0, 4).equals(PNG_MAGIC)) return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
    if (buf[0] === 0xff && buf[1] === 0xd8) {
      let i = 2;
      while (i + 9 < buf.length) {
        if (buf[i] !== 0xff) { i++; continue; }
        const m = buf[i + 1];
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
        i += 2 + buf.readUInt16BE(i + 2);
      }
    }
  } catch { /* unknown */ }
  return null;
}
const HD_MIN_LONG = 600; // below this long side a libretro thumbnail looks soft on a 4K / big card

// games: [{id, system, path, title}]. Returns array of results. Pure of Electron; used by the handler and the tests.
// opts: { baseUrl, destDir, concurrency (<=4), retries, backoffMs, timeoutMs, onProgress, shouldCancel }
function createJob(games, opts = {}) {
  const o = {
    baseUrl: opts.baseUrl || DEFAULT_BASE, destDir: opts.destDir, retries: opts.retries ?? 2, backoffMs: opts.backoffMs ?? 400,
    timeoutMs: opts.timeoutMs ?? 12000, concurrency: Math.min(4, Math.max(1, opts.concurrency || 4)),
  };
  let cancelled = false; const live = new Set();
  const isCancelled = () => cancelled;
  const results = [];
  let done = 0, next = 0;
  const fetchOpts = { ...o, isCancelled, track: (req) => { live.add(req); req.on('close', () => live.delete(req)); } };
  const report = (r) => { results.push(r); done++; if (opts.onProgress) opts.onProgress({ done, total: games.length, running: !cancelled && done < games.length, result: r }); };

  // Hosts in order. Tests pass opts.baseUrl (one host). Normal use: libretro server first, GitHub raw as automatic fallback
  // for any host that has never served a file (e.g. the primary answers 404 for everything).
  const hosts = opts.baseUrl ? [(f, n, t) => buildUrl(o.baseUrl, f, n, t)] : [(f, n, t) => buildUrl(DEFAULT_BASE, f, n, t), buildGithubUrl];
  const hit = hosts.map(() => 0);
  async function fetchCandidate(folder, name, type) {
    let last = null;
    for (let i = 0; i < hosts.length; i++) {
      const r = await fetchRetry(hosts[i](folder, name, type), fetchOpts);
      if (r.status === 200) { hit[i]++; return r; }
      last = r;
      if (r.status === 404 && hit[i] > 0) return r; // host works, this title just is not there
    }
    return last;
  }
  const indexByFolder = new Map();
  async function indexFor(folder) {
    if (indexByFolder.has(folder)) return indexByFolder.get(folder);
    let idx = o.destDir ? readIndexCache(o.destDir, folder) : null;
    if (!idx) { idx = await fetchIndex(folder, o); if (idx && o.destDir) writeIndexCache(o.destDir, folder, idx); }
    if (!idx) idx = bundledIndex(folder); // shipped per-system index: no rate limits, works behind CGNAT/shared IPs
    indexByFolder.set(folder, idx || null);
    return idx || null;
  }
  // PS2 GameIndex (serial -> real title), cached beside the covers.
  let giState;
  async function gameIndex() {
    if (giState !== undefined) return giState;
    giState = (o.destDir && readGameIndexCache(o.destDir)) || null;
    if (!giState && !opts.baseUrl) { giState = await fetchGameIndex(o, fetchOpts); if (giState && o.destDir) writeGameIndexCache(o.destDir, giState); }
    giState = giState || null;
    return giState;
  }
  // Quality ladder: a small libretro thumbnail is swapped for a bigger scan ONLY when the game has
  // an exact identity (code or serial) - never by title guess, a wrong cover is worse than a soft one.
  async function upgradeBody(g, body) {
    try {
      if (opts.upgrade === false || !(g.code || g.serial)) return null;
      const cur = imgSize(body);
      if (!cur || Math.max(cur.w, cur.h) >= HD_MIN_LONG) return null;
      const extras = opts.extraSources !== undefined ? opts.extraSources : (opts.baseUrl ? [] : defaultExtraSources());
      const gId = { ...g, title: '', extraTitles: [] }; // identity-only lookup
      for (const src of extras) {
        if (cancelled) return null;
        let hit = null;
        try { hit = await src(gId, o, fetchOpts); } catch { continue; }
        if (!hit || !hit.body || !sniffExt(hit.body)) continue;
        const sz = imgSize(hit.body);
        if (sz && Math.max(sz.w, sz.h) >= Math.max(cur.w, cur.h) * 1.3) return hit;
      }
    } catch { /* keep the original */ }
    return null;
  }
  async function saveFound(g, body, name, source) {
    const ext = sniffExt(body);
    if (!ext) return false;
    try {
      fs.mkdirSync(o.destDir, { recursive: true });
      const file = path.join(o.destDir, g.id + ext);
      fs.writeFileSync(file + '.tmp', body); fs.renameSync(file + '.tmp', file);
      try { const cc = require('./cover-crop'); const c = cc.cropToFront(file); cc.capSize(c && c.ok ? c.file : file); } catch { /* crop and cap are best effort */ }
      report({ id: g.id, title: g.title, status: 'found', file, name, source });
      return true;
    } catch (e) { report({ id: g.id, title: g.title, status: 'error', reason: 'Could not save: ' + e.message }); return true; }
  }
  // In-game screenshot (libretro Named_Snaps) for the hero backdrop. Best effort and only when big enough:
  // a small snap would look pixelated enlarged, so the UI falls back to the cover instead.
  const SNAP_MIN_W = 480;
  async function saveSnap(g, folder, name) {
    try {
      if (opts.snaps === false || !o.destDir || cancelled) return;
      const r = await fetchCandidate(folder, name, 'Named_Snaps');
      if (!r || r.status !== 200 || !r.body || sniffExt(r.body) !== '.png') return;
      const sz = imgSize(r.body);
      if (!sz || sz.w < SNAP_MIN_W) return;
      const dir = path.join(o.destDir, 'snaps'); fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, g.id + '.png');
      fs.writeFileSync(file + '.tmp', r.body); fs.renameSync(file + '.tmp', file);
    } catch { /* the snap is optional */ }
  }
  async function one(g) {
    const folder = folderFor(g.system);
    if (!folder) return report({ id: g.id, title: g.title, status: 'unsupported', reason: 'unsupported-system' });
    let netErr = null;
    const candidates = g.forceName ? [String(g.forceName)] : candidateNames(g.path, g.title, g.extraTitles);
    // PS2: a serial-named dump gets its real title (+region) from the PCSX2 GameIndex first.
    if (!g.forceName && g.system === 'ps2' && g.serial) {
      try {
        const gi = await gameIndex();
        const e = gi && gi.get(g.serial);
        if (e && e.name) {
          const tag = GI_REGION_TAG[e.region] || GI_REGION_TAG[String(e.region || '').replace(/-.*/, '')] || '';
          for (const n of [e.name + (tag ? ' ' + tag : ''), e.name]) if (!candidates.includes(n)) candidates.unshift(n);
        }
      } catch { /* index is a hint only */ }
    }
    // Exact-name pass first via the system's file index (fixes names the guesses can never produce).
    try {
      const idx = g.forceName ? null : await indexFor(folder);
      if (idx) for (const cand of candidates) {
        const exact = matchInIndex(idx, cand);
        if (exact && !candidates.includes(exact)) { candidates.splice(0, 0, exact); break; }
      }
    } catch { /* index is a hint only */ }
    for (const name of candidates) {
      if (cancelled) return report({ id: g.id, title: g.title, status: 'cancelled' });
      let r;
      try { r = await fetchCandidate(folder, name); }
      catch (e) { if (cancelled) return report({ id: g.id, title: g.title, status: 'cancelled' }); netErr = e; break; }
      if (r.status === 200 && r.body && sniffExt(r.body)) {
        const up = await upgradeBody(g, r.body);
        if (up && (await saveFound(g, up.body, up.name, up.source || 'extra'))) return;
        if (await saveFound(g, r.body, name, 'libretro')) { await saveSnap(g, folder, name); return; }
      }
    }
    if (netErr) return report({ id: g.id, title: g.title, status: 'error', reason: String(netErr.message || netErr).slice(0, 120) });
    if (g.forceName) return report({ id: g.id, title: g.title, status: 'notfound', reason: 'no-match' });
    // Every libretro guess missed: try the code-based / scan sources before giving up.
    const extras = opts.extraSources !== undefined ? opts.extraSources : (opts.baseUrl ? [] : defaultExtraSources());
    for (const src of extras) {
      if (cancelled) return report({ id: g.id, title: g.title, status: 'cancelled' });
      let hit = null;
      try { hit = await src(g, o, fetchOpts); } catch { /* source down: try the next */ }
      if (hit && hit.body && (await saveFound(g, hit.body, hit.name, hit.source || 'extra'))) return;
    }
    return report({ id: g.id, title: g.title, status: 'notfound', reason: 'no-match' });
  }
  async function worker() {
    while (!cancelled && next < games.length) {
      const g = games[next++];
      try { await one(g); } catch (e) { report({ id: g.id, title: g.title, status: 'error', reason: String(e.message || e).slice(0, 120) }); }
    }
  }
  const promise = (async () => {
    await Promise.all(Array.from({ length: Math.min(o.concurrency, games.length) }, worker));
    for (; next < games.length; next++) { const g = games[next]; results.push({ id: g.id, title: g.title, status: 'cancelled' }); }
    return results;
  })();
  return { promise, cancel() { cancelled = true; for (const r of live) { try { r.destroy(new Error('cancelled')); } catch { /* ignore */ } } } };
}

// Rank index names against a free-text query for the manual picker. Token overlap decides;
// exact-substring matches and shorter names win ties. Returns up to `limit` original names.
function suggestFromIndex(index, query, limit = 12) {
  const qt = tokensOf(query);
  if (!index || !qt.length) return [];
  const out = [];
  const seen = new Set();
  for (const [, name] of index) {
    const it = tokensOf(name);
    if (!it.length) continue;
    const set = new Set(it);
    const hit = qt.filter((t) => set.has(t) || it.some((x) => x.length > 3 && (x.startsWith(t) || t.startsWith(x)))).length;
    if (!hit) continue;
    const score = hit / qt.length - (it.length - hit) * 0.02 + (normKey(name).includes(normKey(query)) ? 0.5 : 0);
    if (score < 0.34) continue;
    const base = String(name);
    if (seen.has(base)) continue;
    seen.add(base);
    out.push({ name: base, score });
  }
  out.sort((a, b) => b.score - a.score || a.name.length - b.name.length);
  return out.slice(0, limit).map((x) => x.name);
}

// ---- Own-image covers: the user picks an image file on their own disk. Nothing is downloaded. ----
const OWN_MAX_BYTES = 12 * 1024 * 1024;
const OWN_EXTS = ['.png', '.jpg', '.webp'];
// Detect the real image type from the file header (never trust the extension).
function sniffImage(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf.subarray(0, 4).equals(PNG_MAGIC)) return '.png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return '.jpg';
  if (buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return '.webp';
  return null;
}
const SAFE_ID = /^[A-Za-z0-9._-]{1,120}$/;
function removeOwnCovers(destDir, id, keep) {
  for (const e of OWN_EXTS) { if (e === keep) continue; try { fs.unlinkSync(path.join(destDir, id + e)); } catch { /* none */ } }
}
// Copy a user-chosen local image into destDir as <id>.<png|jpg|webp>. Returns { ok, file } or { ok:false, reason }.
function importOwnCover(srcPath, destDir, id) {
  try {
    if (!SAFE_ID.test(String(id)) || String(id).includes('..')) return { ok: false, reason: 'bad id' };
    if (!srcPath || typeof srcPath !== 'string') return { ok: false, reason: 'no file' };
    const st = fs.statSync(srcPath);
    if (!st.isFile()) return { ok: false, reason: 'not a file' };
    if (st.size > OWN_MAX_BYTES) return { ok: false, reason: 'too large (max 12 MB)' };
    const fd = fs.openSync(srcPath, 'r'); const head = Buffer.alloc(12);
    try { fs.readSync(fd, head, 0, 12, 0); } finally { fs.closeSync(fd); }
    const ext = sniffImage(head);
    if (!ext) return { ok: false, reason: 'not a PNG, JPG or WEBP image' };
    fs.mkdirSync(destDir, { recursive: true });
    const file = path.join(destDir, id + ext);
    fs.copyFileSync(srcPath, file + '.tmp'); fs.renameSync(file + '.tmp', file);
    removeOwnCovers(destDir, id, ext);
    try { require('./cover-crop').cropToFront(file); } catch { /* crop is best effort */ }
    return { ok: true, file };
  } catch (e) { return { ok: false, reason: String(e.message || e).slice(0, 120) }; }
}
// Delete the user's picked cover for a game (only our copy in destDir, never the original file).
function clearOwnCover(destDir, id) {
  if (!SAFE_ID.test(String(id))) return false;
  removeOwnCovers(destDir, id, null);
  // the cached front crop goes with it
  for (const e of OWN_EXTS) {
    try { fs.unlinkSync(require('./cover-crop').frontVariant(path.join(destDir, id + e))); } catch { /* none */ }
    try { fs.unlinkSync(require('./cover-crop').frontVariant(path.join(destDir, id + e)) + '.skip'); } catch { /* none */ }
  }
  return true;
}

module.exports = { wikipediaSource, wikiArticleTitles, wikiBackoffMs, wikiRememberMiss, wikiOutOfTime, WIKI_TITLE_BUDGET_MS, wikiPickFile, wikiTitleMatches, imgSize, suggestFromIndex, bundledIndex, importOwnCover, clearOwnCover, sniffImage, sniffExt, OWN_MAX_BYTES, GITHUB_RAW, buildGithubUrl, DEFAULT_BASE, LIBRETRO_FOLDERS, folderFor, libretroName, buildUrl, candidateNames, createJob, fetchIndex, matchInIndex, normKey, readIndexCache, writeIndexCache, parseGameIndex, gametdbUrls, aoQueries, aoPickItem, aoTitleIsAbout, aoPickFile, defaultExtraSources, GAMEINDEX_URL, GAMETDB_BASE };
