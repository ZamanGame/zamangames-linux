// Guided BIOS import: the user picks files or a folder they dumped from their own console. Matching is by name, size and
// officially published hashes only (main/lib/biosImport). Files are copied into the system's BIOS folder. Nothing is downloaded.
// Channels: zg:bios-check (system, paths?) -> report (opens a picker when paths are omitted), zg:bios-import (system, paths).
const fs = require('fs'); const path = require('path');
const bi = require('../lib/biosImport');
const SYS = { ps1: 'ps1', ps2: 'ps2', ps3: 'ps3', psp: 'psp', genesis: 'sega-genesis', atari: 'atari2600', atari2600: 'atari2600' };
const okPaths = (a) => Array.isArray(a) && a.length > 0 && a.length < 500 && a.every((p) => typeof p === 'string' && p.length < 1000 && !p.includes('\0'));
function check(sysId, paths) {
  const id = SYS[sysId]; if (!id) return { ok: false, error: 'unsupported' };
  if (!okPaths(paths)) return { ok: false, error: 'no_paths' };
  try { return { ok: true, report: bi.check(id, paths) }; } catch (e) { return { ok: false, error: 'check_failed' }; }
}
function doImport(sysId, paths, { biosDir, patchSettings }) {
  const id = SYS[sysId]; if (!id) return { ok: false, error: 'unsupported' };
  if (!okPaths(paths)) return { ok: false, error: 'no_paths' };
  if (!biosDir) return { ok: false, error: 'no_dir' };
  try {
    fs.mkdirSync(biosDir, { recursive: true });
    const report = bi.import(id, paths, biosDir, { flat: true });
    if (report.summary && report.summary.ok > 0 && patchSettings) patchSettings({ systems: { [sysId]: { biosDir } } });
    return { ok: true, report, biosDir };
  } catch (e) { return { ok: false, error: 'import_failed' }; }
}
exports.check = check; exports.doImport = doImport; exports.SYS = SYS;
exports.register = (ipcMain, api) => {
  const { app, dialog } = require('electron');
  const dirFor = (sysId) => { const cur = (((api.ctx.store.settings || {}).systems || {})[sysId] || {}).biosDir; return cur || path.join(app.getPath('userData'), 'BIOS', sysId); };
  ipcMain.handle('zg:bios-check', async (_e, sysId, paths) => {
    let p = paths;
    if (!okPaths(p)) { const r = await dialog.showOpenDialog(api.ctx.win, { properties: ['openFile', 'openDirectory', 'multiSelections'] }); if (r.canceled) return { ok: false, error: 'canceled' }; p = r.filePaths; }
    return { ...check(sysId, p), paths: p };
  });
  ipcMain.handle('zg:bios-import', (_e, sysId, paths) => doImport(sysId, paths, { biosDir: dirFor(sysId), patchSettings: (x) => api.storage.patchSettings(x) }));
};
