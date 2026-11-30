// IPC for the update notifier: update:check (cached 12h, silent on failure) and
// update:open (opens the releases page in the browser; the URL is a constant, the
// renderer cannot pick it). Nothing is ever downloaded by the notifier itself.
const uc = require('../update-check');

exports.register = (ipcMain) => {
  const { shell, app } = require('electron');
  ipcMain.handle('update:check', async (_e, force) => {
    // Nothing is published for Linux: the releases page only carries Windows builds.
    if (process.platform !== 'win32') return { ok: false, error: 'unsupported' };
    try { return await uc.check(app.getVersion(), { edition: require('../edition').current(), force: force === true }); } catch { return { ok: false, error: 'failed' }; }
  });
  ipcMain.handle('app:open-data', async () => { try { const d = app.getPath('userData'); await shell.openPath(d); return { ok: true }; } catch { return { ok: false }; } });
  ipcMain.handle('update:open', () => { shell.openExternal(uc.PAGE); return true; });
};
