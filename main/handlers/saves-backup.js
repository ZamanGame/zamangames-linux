// OWNER: helper G. IPC: savesBackup:status, :run, :restore, :remove, :config, :pickDir, :open.
// Config lives in its own file (saves-backup.json in userData) so it never collides with settings.
// Auto backup: once ~30 s after start, and whenever another module calls onSessionEnd() (a game closed).
const sb = require('../saves-backup');
const kv = require('../kv');
const emu = require('../emulators');
const sessions = (() => { try { return require('../sessions'); } catch { return null; } })();

const CFG = 'saves-backup.json';
const cfg = () => sb.normalizeConfig(kv.readJson(CFG, {}));
const epath = (id) => emu.emulatorPath(id);
const gamesList = () => { try { return require("../ctx").games || []; } catch { return []; } };
const runningIds = () => { try { return sessions && sessions.running ? [...sessions.running.keys()] : []; } catch { return []; } };

function onSessionEnd() {
  try {
    const r = sb.autoRun(cfg(), epath, { minGapMs: 2 * 60 * 1000, games: gamesList() });
    try { if (r && !r.skipped) require('../applog').log('backup.auto', { ok: r.ok !== false, files: r.files, error: r.error }); } catch { /* logging never breaks */ }
    return r;
  } catch { return { ok: false, error: 'failed' }; }
}

exports.onSessionEnd = onSessionEnd;
exports.register = (ipcMain) => {
  const h = (ch, fn) => ipcMain.handle('savesBackup:' + ch, async (_e, a) => { try { return await fn(a && typeof a === 'object' ? a : {}); } catch { return { ok: false, error: 'failed' }; } });
  h('status', () => sb.status(cfg(), epath));
  h('run', () => {
    const c = cfg();
    const r = sb.backup({ root: c.dir || undefined, keep: c.keep, kind: 'manual', emulatorPath: epath, force: true, games: gamesList() });
    try { require('../applog').log('backup.manual', { ok: r.ok !== false, files: r.files, skipped: r.skipped, error: r.error }); } catch { /* logging never breaks */ }
    return { ...r, status: sb.status(c, epath) };
  });
  h('restore', (a) => {
    const c = cfg();
    const r = sb.restore({ root: c.dir || undefined, keep: c.keep, id: a.id, emulatorPath: epath, running: runningIds() });
    return { ...r, status: sb.status(c, epath) };
  });
  h('remove', (a) => {
    const c = cfg();
    const r = sb.removeSnapshots({ root: c.dir || sb.defaultRoot(), id: typeof a.id === 'string' ? a.id : undefined, olderThanDays: a.olderThanDays, all: a.all === true });
    return { ...r, status: sb.status(c, epath) };
  });
  h('config', (a) => {
    const c = sb.normalizeConfig({ ...cfg(), ...(typeof a.enabled === 'boolean' ? { enabled: a.enabled } : {}), ...(typeof a.weekly === 'boolean' ? { weekly: a.weekly } : {}), ...(a.keep != null ? { keep: a.keep } : {}), ...(typeof a.dir === 'string' ? { dir: a.dir } : {}) });
    kv.writeJson(CFG, c);
    return { ok: true, status: sb.status(c, epath) };
  });
  h('pickDir', async () => {
    const { dialog } = require('electron');
    const r = await dialog.showOpenDialog(require('../ctx').win, { properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return { ok: false, canceled: true };
    const c = sb.normalizeConfig({ ...cfg(), dir: r.filePaths[0] });
    kv.writeJson(CFG, c);
    return { ok: true, status: sb.status(c, epath) };
  });
  h('open', async () => {
    const { shell } = require('electron');
    const root = cfg().dir || sb.defaultRoot();
    require('fs').mkdirSync(root, { recursive: true });
    const err = await shell.openPath(root);
    return err ? { ok: false, error: 'open_failed' } : { ok: true };
  });
  const weeklyTick = () => { try { return sb.weeklyRun(cfg(), epath, { games: gamesList() }); } catch { return { ok: false, error: 'failed' }; } };
  const t = setTimeout(() => { onSessionEnd(); weeklyTick(); }, 30000); if (t.unref) t.unref();
  const iv = setInterval(weeklyTick, 6 * 60 * 60 * 1000); if (iv.unref) iv.unref();
};
