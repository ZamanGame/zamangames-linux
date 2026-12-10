// IPC for the update notifier: update:check (cached 12h, silent on failure) and
// update:open (opens the releases page in the browser; the URL is a constant, the
// renderer cannot pick it). Nothing is ever downloaded by the notifier itself.
const uc = require('../update-check');

exports.register = (ipcMain) => {
  const { shell, app } = require('electron');
  ipcMain.handle('update:check', async (_e, force) => {
    // Linux builds are published as their own prereleases (v1.0.26-linux.N) in the same repo, so the
    // check works there too; each platform gets the picker for its own tag shape.
    const product = process.platform === 'linux' ? 'linux' : process.platform === 'win32' ? 'windows' : null;
    if (!product) return { ok: false, error: 'unsupported' };
    try { return await uc.check(app.getVersion(), { product, edition: require('../edition').current(), force: force === true }); } catch { return { ok: false, error: 'failed' }; }
  });
  // Post-update verification (main/update-verify.js): reported once, then cleared by the main process.
  ipcMain.handle('update:verify', async () => {
    try { return require('../update-verify').state(app.getPath('userData')); } catch { return { state: 'none', rolledBack: null }; }
  });
  ipcMain.handle('app:open-data', async () => { try { const d = app.getPath('userData'); await shell.openPath(d); return { ok: true }; } catch { return { ok: false }; } });
  ipcMain.handle('update:open', () => { shell.openExternal(uc.PAGE); return true; });
};
