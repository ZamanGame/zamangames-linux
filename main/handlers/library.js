// OWNER: backend package B2. IPC: library:* and covers:* . Settings live under settings.library = { watch, coversEnabled }.
const scanner = require('./../scanner');
const covers = require('./../covers');
const autoSvc = require('../covers-auto-svc');
const kv = require('./../kv');
const { COVERS } = require('./../storage');

const CACHE_FILE = 'covers-cache.json';

exports.register = (ipcMain, { scan, ctx, storage }) => {
  const settings = () => ({ watch: false, coversEnabled: true, ...(ctx.store.settings.library || {}) });
  const setSettings = (patch) => { storage.patchSettings({ library: { ...settings(), ...patch } }); };
  const send = (ch, d) => { try { if (ctx.win && !ctx.win.isDestroyed()) ctx.win.webContents.send(ch, d); } catch { /* window gone */ } };
  let job = null;
  const h = (ch, fn) => ipcMain.handle(ch, (_e, ...a) => fn(...a));

  // ----- scanning -----
  h('library:scanAsync', async (opts) => {
    const o = opts && typeof opts === 'object' ? opts : {};
    return scanner.scanAsync({ incremental: o.incremental === true });
  });
  h('library:cancelScan', () => { scanner.cancelScan(); return true; });
  h('library:info', () => scanner.getInfo());
  h('library:watch', (on) => {
    const enable = on === true;
    setSettings({ watch: enable });
    if (enable) return { watching: true, folders: scanner.startWatching({ onChange: () => {} }) };
    scanner.stopWatching(); return { watching: false, folders: 0 };
  });
  if (settings().watch) scanner.startWatching();

  // ----- covers -----
  h('covers:status', () => {
    const cache = kv.readJson(CACHE_FILE, {});
    return {
      enabled: settings().coversEnabled === true, running: !!job, source: covers.DEFAULT_BASE,
      supported: Object.fromEntries(Object.keys(covers.LIBRETRO_FOLDERS).map(s => [s, !!covers.folderFor(s)])),
      cached: Object.values(cache).filter(c => c.status === 'found').length,
    };
  });
  // The bulk libretro path needs BOTH the UI toggle and the scope-H notice opt-in; OFF must mean no network.
  h('covers:setEnabled', (on) => {
    if (on === true && !autoSvc.svc().getState().enabled) return { enabled: false, reason: 'notice-required' };
    setSettings({ coversEnabled: on === true }); return { enabled: on === true };
  });
  h('covers:download', async (arg) => {
    if (settings().coversEnabled !== true || !autoSvc.svc().getState().enabled) return { ok: false, reason: 'disabled' };
    if (job) return { ok: false, reason: 'busy' };
    const cache = kv.readJson(CACHE_FILE, {});
    const explicit = Array.isArray(arg) ? arg.filter(x => typeof x === 'string') : null;
    let list;
    if (explicit) { const set = new Set(explicit); list = ctx.games.filter(g => set.has(g.id)); }
    else if (arg === 'missing' || arg === 'all' || (arg && arg.all === true)) {
      // A tap on "download missing" is an explicit retry: do not skip games whose last
      // attempt cached a recent notfound, or the button looks dead right after a failed run.
      list = ctx.games.filter(g => !g.cover);
    } else return { ok: false, reason: 'bad-arguments' };
    if (!list.length) return { ok: true, results: [], summary: { found: 0, notfound: 0, error: 0, unsupported: 0, cancelled: 0 } };
    const games = list.map(g => ({ id: g.id, system: g.system, path: g.path, title: scanner.cleanTitle(g.path) }));
    job = covers.createJob(games, {
      destDir: COVERS(),
      onProgress: (p) => send('covers:progress', { done: p.done, total: p.total, running: p.running, result: p.result }),
      ...(covers.testJobOpts || {}), // unit tests point the job at a local fixture server
    });
    try {
      const results = await job.promise;
      for (const r of results) if (r.status !== 'cancelled' && r.status !== 'error') cache[r.id] = { status: r.status, file: r.file, name: r.name, at: Date.now() };
      kv.writeJson(CACHE_FILE, cache);
      scan();
      const summary = { found: 0, notfound: 0, error: 0, unsupported: 0, cancelled: 0 };
      for (const r of results) summary[r.status] = (summary[r.status] || 0) + 1;
      send('covers:progress', { done: results.length, total: games.length, running: false, finished: true, summary });
      return { ok: true, results, summary };
    } finally { job = null; }
  });
  // Manual fallback: candidate names from the system's cover index for a free-text query,
  // then fetch exactly the name the user picked. Never a dead end for a name mismatch.
  h('covers:suggest', async (id, query) => {
    const g = ctx.games.find(x => x.id === id);
    if (!g) return { ok: false, error: 'no-game' };
    const folder = covers.folderFor(g.system);
    if (!folder) return { ok: false, error: 'unsupported-system' };
    const q = String(query || '').trim() || scanner.cleanTitle(g.path);
    let idx = covers.readIndexCache(COVERS(), folder);
    if (!idx) { try { idx = await covers.fetchIndex(folder, { destDir: COVERS(), timeoutMs: 12000 }); if (idx) covers.writeIndexCache(COVERS(), folder, idx); } catch { idx = null; } }
    if (!idx) idx = covers.bundledIndex(folder);
    if (!idx) return { ok: false, error: 'no-index' };
    const aliasQ = /^winning eleven\b/i.test(q) ? q.replace(/^winning eleven\b/i, 'World Soccer Winning Eleven') : null;
    const names = covers.suggestFromIndex(idx, q, 12);
    for (const n of aliasQ ? covers.suggestFromIndex(idx, aliasQ, 6) : []) if (!names.includes(n)) names.push(n);
    return { ok: true, query: q, names: names.slice(0, 14) };
  });
  h('covers:pick', async (id, name) => {
    if (settings().coversEnabled !== true || !autoSvc.svc().getState().enabled) return { ok: false, reason: 'disabled' };
    if (job) return { ok: false, reason: 'busy' };
    const g = ctx.games.find(x => x.id === id);
    if (!g || typeof name !== 'string' || !name || name.length > 200) return { ok: false, reason: 'bad-arguments' };
    job = covers.createJob([{ id: g.id, system: g.system, path: g.path, title: scanner.cleanTitle(g.path), forceName: name }], { destDir: COVERS(), ...(covers.testJobOpts || {}) });
    try {
      const [r] = await job.promise;
      if (r && r.status === 'found') {
        const cache = kv.readJson(CACHE_FILE, {});
        cache[r.id] = { status: 'found', file: r.file, name: r.name, at: Date.now() };
        kv.writeJson(CACHE_FILE, cache);
        scan();
      }
      return { ok: !!(r && r.status === 'found'), status: r && r.status, error: r && r.reason };
    } finally { job = null; }
  });
  h('covers:cancel', () => { if (job) job.cancel(); return { cancelled: !!job }; });
};
