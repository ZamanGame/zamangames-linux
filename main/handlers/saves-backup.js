// OWNER: helper G. IPC: savesBackup:status, :run, :restore, :remove, :config, :pickDir, :open.
// Config lives in its own file (saves-backup.json in userData) so it never collides with settings.
// Auto backup: once ~30 s after start, and whenever another module calls onSessionEnd() (a game closed).
const sb = require('../saves-backup');
const sbAsync = require('../lib/saves-backup-async');
const kv = require('../kv');
const emu = require('../emulators');
const sessions = (() => { try { return require('../sessions'); } catch { return null; } })();

const CFG = 'saves-backup.json';
const cfg = () => sb.normalizeConfig(kv.readJson(CFG, {}));
const epath = (id) => emu.emulatorPath(id);
const gamesList = () => { try { return require("../ctx").games || []; } catch { return []; } };
const runningIds = () => { try { return sessions && sessions.running ? [...sessions.running.keys()] : []; } catch { return []; } };

// The copy runs on a worker thread (main/lib/saves-backup-async.js). It used to run right here, on
// the UI process, inside the game-exit handler and before the window was told the game had ended:
// with a real RetroArch states folder that froze the whole app ("not responding") until it finished.
function runBackup({ kind, root, keep, tag, force }) {
  const t0 = Date.now();
  return sbAsync.backupAsync({ root, keep, kind, force: !!force, emulatorPath: epath, games: gamesList() })
    .then((r) => {
      try { require('../applog').log(tag, { ok: r.ok !== false, files: r.files, bytes: r.bytes, ms: Date.now() - t0, skipped: r.skipped, error: r.error }); } catch { /* logging never breaks */ }
      return r;
    })
    .catch((e) => { try { require('../applog').log(tag, { ok: false, error: String((e && e.message) || e) }); } catch { /* logging never breaks */ } return { ok: false, error: 'failed' }; });
}

// A game closed. Returns at once; the backup finishes in the background.
function onSessionEnd() {
  try {
    const d = sb.autoDue(cfg(), { minGapMs: 2 * 60 * 1000 });
    if (!d.due) return { ok: true, skipped: d.skipped };
    runBackup({ kind: 'auto', root: d.root, keep: d.keep, tag: 'backup.auto' });
    return { ok: true, started: true };
  } catch { return { ok: false, error: 'failed' }; }
}

exports.onSessionEnd = onSessionEnd;
exports.runBackup = runBackup;
exports.register = (ipcMain) => {
  const h = (ch, fn) => ipcMain.handle('savesBackup:' + ch, async (_e, a) => { try { return await fn(a && typeof a === 'object' ? a : {}); } catch { return { ok: false, error: 'failed' }; } });
  h('status', () => sb.status(cfg(), epath));
  h('run', async () => {
    const c = cfg();
    const r = await runBackup({ kind: 'manual', root: c.dir || undefined, keep: c.keep, tag: 'backup.manual', force: true });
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
  const weeklyTick = () => {
    try {
      const c = cfg();
      if (!sb.weeklyDue(c)) return { ok: true, skipped: 'not_due' };
      runBackup({ kind: 'weekly', root: c.dir || undefined, keep: c.keep, tag: 'backup.weekly' });
      return { ok: true, started: true };
    } catch { return { ok: false, error: 'failed' }; }
  };
  const t = setTimeout(() => { onSessionEnd(); weeklyTick(); }, 30000); if (t.unref) t.unref();
  const iv = setInterval(weeklyTick, 6 * 60 * 60 * 1000); if (iv.unref) iv.unref();
};
