// One-click repair for "emulator missing" when the app ships a bundled copy (v1.0.4+).
// Re-seeds the bundled path (broken saved paths get replaced) and mirrors to userData
// when the install folder is read-only, so the pre-launch check passes with no download.
// Channel: zg:emu-restore (id). Offline, instant, and never touches a user's own install.
const fs = require('fs');

function restore(id, opts = {}) {
  const bundled = require('../bundled');
  const storage = require('../storage');
  const ctx = require('../ctx');
  const settings = (ctx.store && ctx.store.settings) || opts.settings;
  if (!settings) return { ok: false, error: 'no-settings' };
  const has = (bundled.manifest().emulators || []).some(e => e && e.id === id);
  if (!has) return { ok: false, error: 'not-bundled' };
  const cur = ((settings.emulators || {})[id] || {}).path;
  if (cur && !fs.existsSync(cur) && settings.emulators) delete settings.emulators[id].path; // dead path: let seed repoint
  bundled.seed(settings);
  const seeded = ((settings.emulators || {})[id] || {}).path;
  if (!seeded || !fs.existsSync(seeded)) return { ok: false, error: 'seed-failed' };
  storage.patchSettings({ emulators: { [id]: { path: seeded } } });
  return { ok: true, path: seeded };
}

exports.restore = restore;
exports.register = (ipcMain) => {
  ipcMain.handle('zg:emu-restore', (_e, id) => restore(id));
};
