// OWNER: backend package B2 (library scanner, title cleaning, covers lookup).
// scan() stays synchronous (used by existing IPC). scanAsync() is non-blocking, reports progress and can be incremental.
const fs = require('fs');
const path = require('path');
const ctx = require('./ctx');
const { SYSTEMS } = require('../src/systems');
const { enabledSystems, isEnabled } = require('./emulators');
const { idOf, exists, walk } = require('./util');
const { COVERS, COVERS_AUTO, PLAYLISTS } = require('./storage');
const ps3sfo = require('./ps3-sfo');

const MAX_DEPTH = 6;
const IMG_EXTS = ['jpg', 'jpeg', 'png', 'webp'];
const ARTICLES = 'The|A|An|Der|Die|Das|Le|La|Les|El|Il|Los|Las';
const DISC_EVIDENCE_SYSTEMS = new Set(['ps1', 'ps2', 'psp', 'ps3', 'saturn', 'dc', 'gamecube', 'wii']);

// ---------- title cleaning ----------
const REGION_RE = /\b(USA|Europe|Japan|World|Asia|Korea|Brazil|Australia|Germany|France|Spain|Italy|UK|En|Fr|De|Es|It|Ja|Pt)\b/i;
// "Name, The" -> "The Name", also "Name, The - Subtitle" -> "The Name - Subtitle"
function moveArticle(t) {
  const m = t.match(new RegExp('^(.+?), (' + ARTICLES + ')(\\s*[-:].*)?$', 'i'));
  return m ? `${m[2]} ${m[1]}${m[3] || ''}`.trim() : t;
}
function cleanTitle(file) {
  const base = path.basename(file, path.extname(file));
  let t = base.replace(/[\[(][^\])]*[\])]/g, ' ');            // (USA) [!] (Rev 1) (Disc 1)
  t = t.replace(/[_.]+/g, ' ');
  t = t.replace(/\s+(?:v\d+(?:\s?\d+)*|rev\.?\s?[0-9A-Z]+|disc\s?\d+|cd\s?\d+)\s*$/i, ' ');   // loose trailing "v1.1", "Rev A", "Disc 2"
  t = t.replace(/\s+/g, ' ').trim().replace(/\s+-$/, '');
  // Slug-style names: "battle-4tris" -> "Battle 4tris" (only a name with no spaces at all and a dash or underscore).
  if (!/\s/.test(t) && /[-_]/.test(t) && (/^[a-z0-9_-]+$/.test(base) || (base.match(/[-_]/g) || []).length >= 2 || !/[A-Za-z]/.test(base))) {
    t = t.replace(/[-_]+/g, ' ').trim();
    if (/^[a-z0-9 ']+$/.test(t)) t = t.replace(/(^|\s)([a-z])/g, (m, sp, c) => sp + c.toUpperCase());
  }
  t = moveArticle(t);
  return t || base;
}
// Region tags found in a file name, e.g. ['USA','Europe']
function regionsOf(file) {
  const out = [];
  for (const g of path.basename(file).match(/\([^)]*\)/g) || []) {
    for (const part of g.slice(1, -1).split(/[,;]/)) { const p = part.trim(); if (REGION_RE.test(p) && p.length < 14) out.push(p); }
  }
  return out;
}
const normName = (s) => String(s).toLowerCase().replace(/[\[(].*?[\])]/g, ' ').replace(/[^\p{L}\p{N}]+/gu, '');

// ---------- covers lookup (local files only) ----------
const coverCrop = require('./cover-crop');
// A wraparound scan (back+spine+front) shows squashed on a card; when a cropped front
// panel was cached next to the original, show that instead. Original stays on disk.
function frontOr(file) {
  if (!file) return file;
  try {
    const f = coverCrop.frontVariant(file);
    if (fs.existsSync(f)) return f;
    // No cached verdict yet (cover predates the cropper, or was copied in by hand):
    // try the crop now, once; the result (front.png or .skip) is cached for next time.
    if (!fs.existsSync(f + '.skip')) {
      const r = coverCrop.cropToFront(file, { markSkip: true });
      if (r && r.ok && r.file && fs.existsSync(r.file)) return r.file;
    }
  } catch { /* none */ }
  return file;
}
let coverIndex = new Map();
function buildCoverIndex() {
  coverIndex = new Map();
  const d = ctx.store.settings.coversDir;
  if (!d || !exists(d)) return;
  const files = [];
  walk(d, IMG_EXTS, files, 4);
  for (const f of files) { const k = normName(path.basename(f, path.extname(f))); if (k && !coverIndex.has(k)) coverIndex.set(k, f); }
}
function coverDirNames() {
  try { return new Set(fs.readdirSync(COVERS())); } catch { return new Set(); }
}
function findCover(id, romPath, title, own, sib) {
  const byName = coverIndex.get(normName(path.basename(romPath, path.extname(romPath)))) || coverIndex.get(normName(title));
  if (byName) return frontOr(byName);
  const dir = COVERS();
  const base = path.basename(romPath, path.extname(romPath));
  for (const ext of IMG_EXTS) {
    if (own ? own.has(`${id}.${ext}`) : exists(path.join(dir, `${id}.${ext}`))) return frontOr(path.join(dir, `${id}.${ext}`));
    const sibName = `${base}.${ext}`;
    if (sib ? sib.has(sibName) : exists(path.join(path.dirname(romPath), sibName))) return frontOr(path.join(path.dirname(romPath), sibName));
  }
  // last resort: an automatic cover the user opted into (scope H). Local cache read only, no network.
  const adir = COVERS_AUTO();
  // Auto-downloaded covers get the same front-crop preference as every other source;
  // returning the raw file here showed wraparound scans (back+spine+front) on cards.
  for (const ext of IMG_EXTS) { const f = path.join(adir, `${id}.${ext}`); if (exists(f)) return frontOr(f); }
  return null;
}

const snapOf = (id) => { try { const f = path.join(COVERS_AUTO(), 'snaps', id + '.png'); return exists(f) ? f : null; } catch { return null; } };

// ---------- directory reading (sync + async) with per-folder cache for incremental scans ----------
const dirCache = new Map();   // dir -> { mtimeMs, files:[{path,size}], subdirs:[], names:Set }
function entryFromDirents(dir, ents, wantExts) {
  const files = [], subdirs = [], names = new Set();
  for (const e of ents) {
    names.add(e.name);
    const full = path.join(dir, e.name);
    if (e.isDirectory()) subdirs.push(full);
    else if (wantExts.has(path.extname(e.name).slice(1).toLowerCase())) files.push({ path: full, size: -1 });
  }
  if (wantExts.has('sfb')) ps3Folders(dir, ents, files, subdirs);
  return { files, subdirs, names };
}
// PS3 games in folder form (the rpcs3 core loads them through PS3_DISC.SFB, or PS3_GAME/PARAM.SFO for an
// installed game; source: docs.libretro.com/library/rpcs3 "Extensions"). One entry per game folder, and
// never walk inside it (USRDIR holds thousands of files).
const up = (n) => String(n).toUpperCase();
function ps3Folders(dir, ents, files, subdirs) {
  for (let i = files.length - 1; i >= 0; i--) {
    if (path.extname(files[i].path).toLowerCase() === '.sfb' && up(path.basename(files[i].path)) !== 'PS3_DISC.SFB') files.splice(i, 1);
  }
  if (ents.some((e) => !e.isDirectory() && up(e.name) === 'PS3_DISC.SFB')) { subdirs.length = 0; return; }
  if (up(path.basename(dir)) === 'PS3_GAME') {
    const sfo = ents.find((e) => !e.isDirectory() && up(e.name) === 'PARAM.SFO');
    let parentHasSfb = false;
    try { parentHasSfb = fs.readdirSync(path.dirname(dir)).some((n) => up(n) === 'PS3_DISC.SFB'); } catch { /* unreadable parent */ }
    if (sfo && !parentHasSfb) files.push({ path: path.join(dir, sfo.name), size: -1 });
    subdirs.length = 0;
  }
}
// The game folder a PS3 folder entry stands for, or null for a normal file.
function ps3GameDir(p) {
  const base = up(path.basename(p));
  if (base === 'PS3_DISC.SFB') return path.dirname(p);
  if (base === 'PARAM.SFO' && up(path.basename(path.dirname(p))) === 'PS3_GAME') return path.dirname(path.dirname(p));
  return null;
}
const extSet = (sys) => new Set([...sys.exts, 'm3u']);
function cacheKey(dir, sys) { return sys.id + '\0' + dir; }

async function collectAsync(sys, root, opts, stats, tick) {
  const wanted = extSet(sys), out = [], sibByDir = new Map();
  const stack = [[root, 0]];
  while (stack.length) {
    if (opts.cancelled && opts.cancelled()) break;
    const [dir, depth] = stack.pop();
    if (depth > MAX_DEPTH) continue;
    let mt = -1;
    try { mt = (await fs.promises.stat(dir)).mtimeMs; } catch { continue; }
    const key = cacheKey(dir, sys);
    let ent = opts.incremental ? dirCache.get(key) : null;
    if (ent && ent.mtimeMs === mt) stats.dirsReused++;
    else {
      let ents;
      try { ents = await fs.promises.readdir(dir, { withFileTypes: true }); } catch { continue; }
      stats.dirsRead++;
      ent = { mtimeMs: mt, ...entryFromDirents(dir, ents, wanted) };
      for (let i = 0; i < ent.files.length; i += 128) {
        await Promise.all(ent.files.slice(i, i + 128).map(async f => { try { f.size = (await fs.promises.stat(f.path)).size; } catch { f.size = 0; } }));
      }
      dirCache.set(key, ent);
    }
    for (const f of ent.files) out.push(f);
    sibByDir.set(dir, ent.names);
    for (const s of ent.subdirs) stack.push([s, depth + 1]);
    stats.files += ent.files.length;
    tick(stats);
  }
  return { files: out, sibByDir };
}
function collectSync(sys, root) {
  if (sys.id === 'ps3') { // folder games need the dirent-based walk (shared with the async scan)
    const wanted = extSet(sys), out = [], stack = [[root, 0]];
    while (stack.length) {
      const [dir, depth] = stack.pop(); if (depth > MAX_DEPTH) continue;
      let ents; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
      const ent = entryFromDirents(dir, ents, wanted);
      for (const f of ent.files) out.push(f);
      for (const sd of ent.subdirs) stack.push([sd, depth + 1]);
    }
    return { files: out, sibByDir: null };
  }
  const files = [];
  walk(root, [...sys.exts, 'm3u'], files);
  return { files: files.map(p => ({ path: p, size: -1 })), sibByDir: null };
}

// ---------- shared game building ----------
function parseM3u(file) {
  try {
    const dir = path.dirname(file);
    return fs.readFileSync(file, 'utf8').split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#')).map(l => path.resolve(dir, l));
  } catch { return []; }
}
// Multi-disc tag, e.g. "(Disc 2)" or a trailing "Disc 2", in a game file name.
const DISC_RE = /\(?\bdisc\s*(\d+)\b\)?/i;
const discKeyOf = (p) => normName(path.basename(p, path.extname(p)).replace(DISC_RE, ' '));
// Write the generated playlist only when it changed, so scans stay read-only in the steady state.
function writePlaylist(file, discs) {
  const text = discs.join('\n') + '\n';
  try { if (fs.readFileSync(file, 'utf8') === text) return file; } catch { /* first write */ }
  try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); return file; } catch { return null; }
}
// Content beats folder: a PS3 dump (an .iso with /PS3_GAME/PARAM.SFO inside) sitting in
// another system's folder is still a PS3 game - users drop files anywhere, and a PS3 ISO
// launched by the PS1 core just exits with code 1. Reassign it to ps3 so it launches with
// the PS3 core, and take the console's own title from the SFO. Only positive PS3 evidence
// moves a file (no other disc system has PS3_GAME), and only when ps3 is enabled.
function reassignPs3(perSystem) {
  const ps3Sys = SYSTEMS.find((x) => x.id === 'ps3');
  if (!ps3Sys || !isEnabled(ps3Sys, ctx.store.settings)) return perSystem;
  let ps3Entry = perSystem.find((x) => x.sys.id === 'ps3');
  let added = null;
  for (const x of perSystem) {
    if (x.sys.id === 'ps3' || !x.sys.exts.includes('iso')) continue;
    const keep = [];
    for (const f of x.files) {
      if (/\.iso$/i.test(f.path)) {
        const sfo = ps3sfo.sfoFromIso(f.path);
        if (sfo && sfo.titleId) {
          if (!ps3Entry) { ps3Entry = { sys: ps3Sys, files: [], sibByDir: null }; added = ps3Entry; }
          ps3Entry.files.push({ ...f, sfoTitle: sfo.title || null });
          continue;
        }
      }
      keep.push(f);
    }
    x.files = keep;
  }
  if (added) perSystem.push(added);
  return perSystem;
}

// Generator core so the same logic runs sync (legacy callers) or async (scanAsync):
// the async driver pauses on every `yield`, keeping the window responsive while a big
// library is rebuilt (the v1.0.2 freeze report: view switch / game dialog froze during scans).
function* buildGamesGen(perSystem) {
  const { store } = ctx;
  const out = [], groups = [];
  const own = coverDirNames();
  perSystem = reassignPs3(perSystem);
  let worked = 0;
  for (const { sys, files, sibByDir } of perSystem) {
    if (++worked % 64 === 0) yield;
    const paths = files.map(f => f.path);
    const sizeOf = new Map(files.map(f => [f.path, f.size]));
    const cues = new Set(paths.filter(f => f.toLowerCase().endsWith('.cue')).map(f => path.dirname(f)));
    const canM3u = sys.exts.includes('m3u');
    const hiddenDisc = new Set();
    const discsOf = new Map();
    if (canM3u) {
      for (const m of paths.filter(f => /\.m3u$/i.test(f))) {
        const discs = parseM3u(m);
        if (!discs.length) continue;
        discsOf.set(m, discs);
        for (const d of discs) { hiddenDisc.add(path.resolve(d).toLowerCase()); }
        // a .bin that belongs to a listed .cue is hidden too
        for (const d of discs) if (/\.cue$/i.test(d)) hiddenDisc.add(path.resolve(d.replace(/\.cue$/i, '.bin')).toLowerCase());
      }
    }
    // Auto multi-disc: "Name (Disc 1)", "Name (Disc 2)" ... with no user .m3u become one entry
    // backed by a generated playlist under userData (never written into the user's ROM folder),
    // so the emulator's own disc-swap menu sees every disc. Meta stays on the disc-1 id.
    const autoGroup = new Map(); // disc file (lower, resolved) -> { first, discs }
    if (canM3u) {
      const byKey = new Map();
      for (const f of files) {
        const p = f.path, ext = path.extname(p).slice(1).toLowerCase();
        if (!sys.exts.includes(ext) || ext === 'm3u') continue;
        if (hiddenDisc.has(path.resolve(p).toLowerCase())) continue;
        const dm = path.basename(p, path.extname(p)).match(DISC_RE);
        if (!dm) continue;
        const key = discKeyOf(p);
        if (!key) continue;
        (byKey.get(key) || byKey.set(key, []).get(key)).push({ path: p, num: parseInt(dm[1], 10) });
      }
      for (const list of byKey.values()) {
        const nums = new Set(list.map(d => d.num));
        if (list.length < 2 || nums.size < 2) continue;
        list.sort((a, b) => a.num - b.num || a.path.localeCompare(b.path));
        const discs = list.map(d => d.path);
        const id = idOf(discs[0]);
        const m3u = writePlaylist(path.join(PLAYLISTS(), id + '.m3u'), discs);
        if (!m3u) continue; // playlist dir unwritable: leave the discs as separate entries
        const grp = { id, m3u, discs, first: path.resolve(discs[0]).toLowerCase() };
        for (const d of discs) autoGroup.set(path.resolve(d).toLowerCase(), grp);
      }
    }
    const emittedGroups = new Set();
    for (const f of files) {
      if (++worked % 64 === 0) yield;
      const p = f.path;
      if (!sys.exts.includes(path.extname(p).slice(1).toLowerCase()) && !(sys.id === 'ps3' && ps3GameDir(p))) continue;   // .m3u only when the system accepts it
      const id = idOf(p);
      const m = store.meta[id] || {};
      if (m.hidden) continue;
      if (hiddenDisc.has(path.resolve(p).toLowerCase())) continue;
      if (sys.id === 'ps1' && /\.bin$/i.test(p) && cues.has(path.dirname(p))) continue;
      const grp = autoGroup.get(path.resolve(p).toLowerCase());
      if (grp) {
        if (grp.first !== path.resolve(p).toLowerCase()) continue; // later discs fold into the disc-1 entry
        if (emittedGroups.has(grp.id)) continue;
        emittedGroups.add(grp.id);
        const gm = store.meta[grp.id] || {};
        if (gm.hidden) continue;
        const title = gm.title || cleanTitle(p);
        const size = grp.discs.reduce((s, d) => s + (sizeOf.get(d) >= 0 ? sizeOf.get(d) : (() => { try { return fs.statSync(d).size; } catch { return 0; } })()), 0);
        groups.push({ id: grp.id, system: sys.id, m3u: grp.m3u, discs: grp.discs });
        const hasOwn = gm.cover && exists(gm.cover);
        out.push({
          id: grp.id, system: sys.id, path: grp.m3u, title,
          fav: !!gm.fav, plays: gm.plays || 0, seconds: gm.seconds || 0, last: gm.last || 0,
          cover: hasOwn ? frontOr(gm.cover) : findCover(grp.id, p, title, own, sibByDir && sibByDir.get(path.dirname(p))),
          snap: snapOf(grp.id),
          exe: gm.exe || '', args: gm.args || null, customCover: !!hasOwn, size,
          discs: grp.discs, hleMode: typeof gm.hleMode === 'boolean' ? gm.hleMode : null,
        });
        continue;
      }
      let sfoTitle = f.sfoTitle, folderName = '';
      if (sys.id === 'ps3') {
        const gdir = ps3GameDir(p);
        if (gdir) { folderName = path.basename(gdir); if (!sfoTitle) { const sfo = ps3sfo.sfoFromDir(gdir); sfoTitle = sfo && sfo.title; } }
      }
      const title = m.title || cleanPs3Title(sfoTitle) || (folderName ? cleanTitle(folderName + '.x') : cleanTitle(p));
      const size = f.size >= 0 ? f.size : (() => { try { return fs.statSync(p).size; } catch { return 0; } })();
      if (discsOf.has(p)) groups.push({ id, system: sys.id, m3u: p, discs: discsOf.get(p) });
      const hasOwn = m.cover && exists(m.cover);
      out.push({
        id, system: sys.id, path: p, title,
        fav: !!m.fav, plays: m.plays || 0, seconds: m.seconds || 0, last: m.last || 0,
        cover: hasOwn ? frontOr(m.cover) : findCover(id, p, title, own, sibByDir && sibByDir.get(path.dirname(p))),
        snap: snapOf(id),
        exe: m.exe || '', args: m.args || null, customCover: !!hasOwn, size,
        hleMode: typeof m.hleMode === 'boolean' ? m.hleMode : null,
        discEvidence: DISC_EVIDENCE_SYSTEMS.has(sys.id) ? contentConsole(p) : null,
      });
    }
  }
  lastInfo = { groups, duplicates: findDuplicates(out) };
  return out;
}
function buildGames(perSystem) {
  const it = buildGamesGen(perSystem);
  let r;
  while (!(r = it.next()).done) { /* sync driver: drain without pausing */ }
  return r.value;
}
async function buildGamesAsync(perSystem) {
  const it = buildGamesGen(perSystem);
  let r;
  while (!(r = it.next()).done) { await new Promise((r2) => setImmediate(r2)); }
  return r.value;
}
// The folder decides the system; this only records what the disc's own content says.
function contentConsole(p) {
  try {
    if (/\.chd$/i.test(p)) return require('./disc-class').chdEvidence(p).console || null;
    if (/\.iso$/i.test(p)) return require('./disc-class').isoEvidence(p) || null;
    if (/\.cue$/i.test(p)) return require('./disc-class').cueEvidence(p) || null;
    if (/\.bin$/i.test(p)) return require('./disc-class').binEvidence(p) || null;
  } catch { /* no evidence */ }
  return null;
}
// Duplicates: same system and same cleaned title, or same system, same size and same base name ignoring tags.
function findDuplicates(games) {
  const map = new Map();
  for (const g of games) {
    const k = g.system + '|' + normName(cleanTitle(g.path));
    if (!normName(cleanTitle(g.path))) continue;
    (map.get(k) || map.set(k, []).get(k)).push(g);
  }
  const out = [];
  for (const [k, list] of map) {
    if (list.length < 2) continue;
    const sameSize = new Set(list.map(g => g.size)).size === 1;
    out.push({ key: k, system: list[0].system, title: cleanTitle(list[0].path), ids: list.map(g => g.id), paths: list.map(g => g.path), identicalSize: sameSize });
  }
  return out;
}
let lastInfo = { groups: [], duplicates: [] };
const getInfo = () => lastInfo;

function activeSystems() {
  const { store } = ctx;
  return enabledSystems(SYSTEMS, store.settings).map(sys => ({ sys, cfg: store.settings.systems[sys.id] || {} })).filter(x => x.cfg.romsDir && exists(x.cfg.romsDir));
}
// Locked-system finds: games sitting in a configured folder of a system the user has
  // switched off (or never enabled). Counted so the UI can warn and offer a one-tap enable.
  function lockedScan() {
    const { store } = ctx;
    return SYSTEMS.filter(s => !isEnabled(s, store.settings))
      .map(sys => ({ sys, cfg: store.settings.systems[sys.id] || {} }))
      .filter(x => x.cfg.romsDir && exists(x.cfg.romsDir))
      .map(({ sys, cfg }) => ({ id: sys.id, count: buildGames([{ sys, ...collectSync(sys, cfg.romsDir) }]).length }))
      .filter(x => x.count > 0);
  }
function scan() {
  buildCoverIndex();
  const per = activeSystems().map(({ sys, cfg }) => ({ sys, ...collectSync(sys, cfg.romsDir) }));
  ctx.games = buildGames(per);
  ctx.lockedFinds = lockedScan();
  return ctx.games;
}

let running = null, rescanQueued = false, cancelFlag = false;
function send(ch, data) { try { if (ctx.win && !ctx.win.isDestroyed()) ctx.win.webContents.send(ch, data); } catch { /* window gone */ } }
// opts: { incremental, onProgress, cancelled }
async function scanAsync(opts = {}) {
  if (running) { rescanQueued = true; return running; }
  const started = Date.now();
  cancelFlag = false;
  const stats = { dirsRead: 0, dirsReused: 0, files: 0, ms: 0 };
  const emit = opts.onProgress || ((d) => send('library:progress', d));
  let lastTick = 0;
  const tick = (s) => { const n = Date.now(); if (n - lastTick > 100) { lastTick = n; emit({ phase: 'scan', done: false, files: s.files, dirs: s.dirsRead + s.dirsReused }); } };
  running = (async () => {
    buildCoverIndex();
    const per = [];
    for (const { sys, cfg } of activeSystems()) {
      const r = await collectAsync(sys, cfg.romsDir, { incremental: !!opts.incremental, cancelled: () => cancelFlag || (opts.cancelled && opts.cancelled()) }, stats, tick);
      per.push({ sys, ...r });
      await new Promise(r2 => setImmediate(r2));
    }
    ctx.games = await buildGamesAsync(per);
    stats.ms = Date.now() - started;
    emit({ phase: 'scan', done: true, count: ctx.games.length, files: stats.files, stats: { ...stats } });
    return { count: ctx.games.length, stats: { ...stats }, incremental: !!opts.incremental };
  })();
  try { return await running; }
  finally { running = null; if (rescanQueued) { rescanQueued = false; scanAsync({ ...opts, incremental: true }).catch(() => {}); } }
}
function cancelScan() { cancelFlag = true; }
function resetCache() { dirCache.clear(); }

// ---------- folder watching (debounced, incremental) ----------
const watchers = [];
let debounce = null;
function stopWatching() { while (watchers.length) { try { watchers.pop().close(); } catch { /* ignore */ } } if (debounce) { clearTimeout(debounce); debounce = null; } }
function startWatching({ debounceMs = 800, onChange } = {}) {
  stopWatching();
  const trigger = () => {
    if (debounce) clearTimeout(debounce);
    debounce = setTimeout(async () => {
      debounce = null;
      try { const r = await scanAsync({ incremental: true }); send('library:changed', r); if (onChange) onChange(r); } catch { /* ignore */ }
    }, debounceMs);
  };
  let n = 0;
  for (const { cfg } of activeSystems()) {
    try { watchers.push(fs.watch(cfg.romsDir, { recursive: true }, trigger)); n++; }
    catch { try { watchers.push(fs.watch(cfg.romsDir, trigger)); n++; } catch { /* unwatchable folder */ } }
  }
  return n;
}
const isWatching = () => watchers.length > 0;

// Console-edition suffixes are the console talking, not the game's name: the card,
// the detail page and search all read better without them ("Minecraft", not
// "Minecraft: PlayStation 3 Edition"). Real subtitles with other words never match.
// Display-only: cover matching re-reads the raw SFO title via romId.identify.
function cleanPs3Title(t) {
  if (!t) return t;
  return String(t).replace(/[:\-\u2013]\s*PlayStation\s*3\s+Edition\s*$/i, '').trim();
}

module.exports = { reassignPs3, scan, scanAsync, buildGames, buildGamesAsync, cancelScan, resetCache, cleanTitle, cleanPs3Title, ps3GameDir, normName, regionsOf, getInfo, findDuplicates, startWatching, stopWatching, isWatching };
