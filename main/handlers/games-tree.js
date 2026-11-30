// "Make my Games folder": the user picks where, we create Games/<SYSTEM> for each default system (and Games/BIOS/<SYSTEM> for the ones that
// need BIOS files, empty folders only) and point the settings at them. Never overwrites or deletes anything; only sets a folder that is not set yet.
const fs = require('fs'); const path = require('path');
const { SYSTEMS } = require('../../src/systems');
const ctx = require('../ctx');
function makeTree(parent, systems, existing, ids) {
  const root = path.join(parent, 'Games'); const created = []; const settings = {};
  const mk = (p) => { if (!fs.existsSync(p)) { fs.mkdirSync(p, { recursive: true }); created.push(p); } };
  mk(root);
  const want = Array.isArray(ids) && ids.length ? new Set(ids) : null;
  // Exactly the chosen systems; with no choice, the default (non-optional) ones.
  for (const s of systems.filter((x) => (want ? want.has(x.id) : !x.optional))) {
    const dir = path.join(root, s.id.toUpperCase()); mk(dir);
    const cur = (existing && existing[s.id]) || {};
    const patch = {};
    if (!cur.romsDir) patch.romsDir = dir;
    if (s.bios || s.biosClass === 'firmware') { const b = path.join(root, 'BIOS', s.id.toUpperCase()); mk(b); if (!cur.biosDir) patch.biosDir = b; }
    if (Object.keys(patch).length) settings[s.id] = patch;
  }
  return { root, created, settings };
}
exports.makeTree = makeTree;
exports.register = (ipcMain) => {
  const { dialog } = require('electron'); const storage = require('../storage');
  ipcMain.handle('zg:makeGamesTree', async (_e, ids) => {
    try {
      const r = await dialog.showOpenDialog(ctx.win, { properties: ['openDirectory', 'createDirectory'] });
      if (r.canceled || !r.filePaths[0]) return { ok: false, canceled: true };
      const saved = ((ctx.store.settings || {}).f3 || {}).devices;
      const pick = Array.isArray(ids) ? ids : saved;
      const out = makeTree(r.filePaths[0], SYSTEMS, (ctx.store.settings || {}).systems, Array.isArray(pick) ? pick.filter((x) => typeof x === 'string') : null);
      if (Object.keys(out.settings).length) storage.patchSettings({ systems: out.settings });
      return { ok: true, root: out.root, created: out.created.length };
    } catch (e) { return { ok: false, error: 'cant_write', message: String(e && e.message || e) }; }
  });
};
