// IPC: catalog:* (library catalog) and dl:* (user-supplied URL downloads into the console folder).
// Also watches the Downloads folder and files finished game files into the right console folder.
const fs = require('fs');
const path = require('path');
const catalog = require('../catalog');
const dl = require('../downloader');
const crypto = require('crypto');
const art = require('../catalog-art');
const placer = require('../dl-place');

const PARTIAL = /\.(crdownload|part|tmp|download|opdownload)$/i;

exports.register = (ipcMain, { scan, ctx, storage }) => {
  const send = (ch, d) => { try { if (ctx.win && !ctx.win.isDestroyed()) ctx.win.webContents.send(ch, d); } catch { /* window gone */ } };
  const kv = require('../kv');
  const staging = () => path.join(kv.userData(), 'downloads');
  const jobs = new Map();
  let seq = 0;
  const view = (j) => ({ id: j.id, name: j.name, title: j.title, system: j.system, state: j.state, received: j.received, total: j.total, error: j.error, ask: j.ask });
  const push = (j) => send('dl:update', view(j));
  const settings = () => ctx.store.settings;

  async function finish(j, file, name, forced) {
    const pick = placer.pickSystem(name, forced || j.system);
    if (pick.system) {
      j.system = pick.system;
      const r = placer.place(file, name, pick.system, settings());
      if (r.created) storage.patchSettings({ systems: { [pick.system]: { romsDir: r.dir } } });
      const dc = settings().doctor || {};
      if (dc.enabled && dc.enabled[pick.system] === false || (dc.enabled || {})[pick.system] === undefined) storage.patchSettings({ doctor: { ...dc, enabled: { ...(dc.enabled || {}), [pick.system]: true } } });
      j.state = 'done'; j.name = r.name; j.file = null; push(j);
      try { await scan({ incremental: true, onProgress: () => {} }); } catch { /* the next scan finds it */ }
      send('dl:added', { id: j.id, name: r.name, system: pick.system, title: j.title || r.name });
      return;
    }
    j.file = file; j.pendingName = name;
    j.state = 'ask'; j.ask = pick.ask || null; push(j);
  }

  async function run(j) {
    j.state = 'running'; push(j);
    try {
      const r = await dl.download(j.url, {
        stagingDir: staging(), cancel: j.cancel,
        onName: (n) => { j.name = j.name || n; },
        onProgress: (p) => { j.received = p.received; j.total = p.total; const t = Date.now(); if (t - (j.tick || 0) > 250) { j.tick = t; push(j); } },
      });
      if (j.sha256) {
        const h = crypto.createHash('sha256').update(fs.readFileSync(r.file)).digest('hex');
        if (h !== j.sha256) { try { fs.unlinkSync(r.file); } catch { /* already gone */ } const er = new Error('sha'); er.code = 'sha'; throw er; }
      }
      j.name = r.name;
      await finish(j, r.file, r.name);
    } catch (e) {
      if (j.cancel.cancelled) { j.state = 'cancelled'; } else { j.state = 'error'; j.error = e && e.code ? String(e.code) : 'network'; }
      push(j);
    }
  }

  ipcMain.handle('catalog:get', async () => ({ consoles: catalog.load(), userFile: catalog.userFilePath() }));
  ipcMain.handle('catalog:art', async (_e, cid, gid) => {
    let on = true; try { on = require('../covers-auto-svc').svc().getState().enabled; } catch { /* default on */ }
    return art.get(cid, gid, on);
  });
  ipcMain.handle('catalog:refresh', async () => { const ok = await catalog.refresh(); return { ok, consoles: catalog.load() }; });
  ipcMain.handle('catalog:openFile', async () => {
    const { shell } = require('electron');
    const p = catalog.ensureUserFile();
    shell.showItemInFolder(p);
    return { ok: true, path: p };
  });

  // opts: { url, system?, title? }
  ipcMain.handle('dl:start', async (_e, opts) => {
    let o = opts && typeof opts === 'object' ? opts : {};
    let sha256 = '';
    if (o.catalog && typeof o.catalog === 'object') {
      const g = catalog.find(String(o.catalog.console || ''), String(o.catalog.id || ''));
      if (!g || !g.url) return { ok: false, code: 'bad-url' };
      o = { url: g.url, system: String(o.catalog.console), title: g.title }; sha256 = g.sha256 || '';
    }
    if (!dl.parseUrl(o.url)) return { ok: false, code: 'bad-url' };
    for (const j of jobs.values()) if (j.url === o.url && (j.state === 'running')) return { ok: true, id: j.id, dup: true };
    const j = { id: 'dl' + (++seq), url: String(o.url).trim(), system: typeof o.system === 'string' ? o.system : '', title: String(o.title || '').slice(0, 120), name: '', sha256, state: 'queued', received: 0, total: 0, cancel: { cancelled: false } };
    jobs.set(j.id, j);
    run(j);
    return { ok: true, id: j.id };
  });
  ipcMain.handle('dl:cancel', async (_e, id) => { const j = jobs.get(id); if (j) { j.cancel.cancelled = true; if (j.state === 'ask') { j.state = 'cancelled'; push(j); } } return true; });
  ipcMain.handle('dl:retry', async (_e, id) => { const j = jobs.get(id); if (!j || (j.state !== 'error' && j.state !== 'cancelled')) return false; j.cancel = { cancelled: false }; j.error = ''; run(j); return true; });
  ipcMain.handle('dl:place', async (_e, id, system) => {
    const j = jobs.get(id);
    if (!j || j.state !== 'ask' || !j.file) return { ok: false };
    await finish(j, j.file, j.pendingName, String(system || ''));
    return { ok: j.state === 'done' };
  });
  ipcMain.handle('dl:list', async () => [...jobs.values()].map(view));

  // ----- Downloads folder watcher -----
  const downloadsDir = () => { try { return require('electron').app.getPath('downloads'); } catch { return path.join(require('os').homedir(), 'Downloads'); } };
  const seen = new Map();
  let watcher = null, timer = null;
  const known = (n) => !PARTIAL.test(n) && !/^\./.test(n) && placer.candidates(n).length > 0 && !placer.ARCHIVE_ONLY.has(placer.extOf(n));
  function check(dir, n) {
    const f = path.join(dir, n);
    let st; try { st = fs.statSync(f); } catch { seen.delete(f); return; }
    if (!st.isFile() || st.size === 0) return;
    const prev = seen.get(f);
    if (prev && prev.size === st.size && Date.now() - prev.t > 4000) {
      seen.delete(f);
      const j = { id: 'dl' + (++seq), url: '', system: '', title: '', name: n, state: 'running', received: st.size, total: st.size, cancel: { cancelled: false } };
      jobs.set(j.id, j);
      finish(j, f, n).catch(() => { j.state = 'error'; j.error = 'disk'; push(j); });
    } else if (!prev || prev.size !== st.size) { seen.set(f, { size: st.size, t: Date.now() }); setTimeout(() => check(dir, n), 5000); }
  }
  function startWatch() {
    if (watcher) return true;
    const dir = downloadsDir();
    try {
      watcher = fs.watch(dir, (_ev, n) => { if (n && known(String(n))) check(dir, String(n)); });
      watcher.on('error', () => { stopWatch(); });
      return true;
    } catch { watcher = null; return false; }
  }
  function stopWatch() { try { watcher && watcher.close(); } catch { /* closed */ } watcher = null; clearTimeout(timer); }
  const cfg = () => (ctx.store.settings.dl || {});
  ipcMain.handle('dl:watch', async (_e, on) => { storage.patchSettings({ dl: { ...cfg(), watch: on === true } }); if (on === true) return { watching: startWatch() }; stopWatch(); return { watching: false }; });
  ipcMain.handle('dl:watchState', async () => ({ watching: !!watcher, dir: downloadsDir() }));
  if (cfg().watch === true) startWatch();
};
