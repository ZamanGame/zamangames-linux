// OWNER: backend package B1. IPC channels backup:export, backup:import, backup:list.
// Export/import carry settings, favorites, play time and custom covers as one zip-free folder:
//   zaman-backup-<stamp>/data.json   { schemaVersion, exportedAt, settings, meta } (cover paths rewritten relative)
//   zaman-backup-<stamp>/covers/...  copies of custom cover images referenced by meta
// Pure helpers are exported so tests/storage.test.js runs them without Electron.
const fs = require('fs');
const path = require('path');
const ctx = require('../ctx');
const storage = require('../storage');
const { exists } = require('../util');

function exportBackup(destDir) {
  if (!destDir || typeof destDir !== 'string') throw new Error('no destination folder');
  const dir = path.join(destDir, `zaman-backup-${storage.stamp()}`);
  const meta = JSON.parse(JSON.stringify(ctx.store.meta || {}));
  let covers = 0;
  for (const m of Object.values(meta)) {
    if (!m.cover || !exists(m.cover)) { if (m.cover) delete m.cover; continue; }
    const rel = path.join('covers', path.basename(m.cover));
    fs.mkdirSync(path.join(dir, 'covers'), { recursive: true });
    fs.copyFileSync(m.cover, path.join(dir, rel));
    m.cover = rel; covers++;
  }
  fs.mkdirSync(dir, { recursive: true });
  const payload = { app: 'Zaman Games', schemaVersion: storage.SCHEMA_VERSION, exportedAt: new Date().toISOString(), settings: ctx.store.settings, meta };
  fs.writeFileSync(path.join(dir, 'data.json.tmp'), JSON.stringify(payload, null, 2));
  fs.renameSync(path.join(dir, 'data.json.tmp'), path.join(dir, 'data.json'));
  return { dir, covers };
}
function importBackup(srcDir) {
  if (!srcDir || typeof srcDir !== 'string' || !exists(srcDir)) throw new Error('backup folder not found');
  let s;
  try { s = JSON.parse(fs.readFileSync(path.join(srcDir, 'data.json'), 'utf8')); }
  catch { throw new Error('not a Zaman Games backup (data.json missing or unreadable)'); }
  if (!s.settings || typeof s.settings !== 'object') throw new Error('not a Zaman Games backup (no settings)');
  storage.migrate(s);
  // safety snapshot of the current state before replacing it
  if (exists(storage.DATA())) {
    try { fs.mkdirSync(storage.BACKUPS(), { recursive: true }); fs.copyFileSync(storage.DATA(), path.join(storage.BACKUPS(), `pre-import-${storage.stamp()}.json`)); } catch {}
  }
  const meta = s.meta || {};
  for (const m of Object.values(meta)) {
    if (!m.cover || path.isAbsolute(m.cover)) continue;
    const src = path.join(srcDir, m.cover);
    if (!exists(src)) { delete m.cover; continue; }
    fs.mkdirSync(storage.COVERS(), { recursive: true });
    const dest = path.join(storage.COVERS(), path.basename(m.cover));
    fs.copyFileSync(src, dest);
    m.cover = dest;
  }
  ctx.store.settings = { ...storage.defaultSettings(), ...s.settings };
  ctx.store.meta = meta;
  storage.save();
  return { settings: ctx.store.settings, meta };
}
function listBackups() {
  let files;
  try { files = fs.readdirSync(storage.BACKUPS()).filter(f => f.endsWith('.json')); } catch { return []; }
  return files.map(f => {
    const p = path.join(storage.BACKUPS(), f);
    let st = null; try { st = fs.statSync(p); } catch {}
    return { name: f, path: p, size: st ? st.size : 0, mtime: st ? st.mtime.toISOString() : null };
  }).sort((a, b) => b.name.localeCompare(a.name));
}
exports.register = (ipcMain, { state, scan, ctx: c, storage: st }) => {
  ipcMain.handle('backup:export', async () => {
    const { dialog } = require('electron');
    const r = await dialog.showOpenDialog(c.win, { title: 'Choose a folder for the backup', properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled) return { ok: false, canceled: true };
    try { return { ok: true, ...exportBackup(r.filePaths[0]) }; } catch (e) { return { ok: false, error: String(e.message || e) }; }
  });
  ipcMain.handle('backup:import', async () => {
    const { dialog } = require('electron');
    const r = await dialog.showOpenDialog(c.win, { title: 'Choose a Zaman Games backup folder', properties: ['openDirectory'] });
    if (r.canceled) return { ok: false, canceled: true };
    try { importBackup(r.filePaths[0]); scan(); return { ok: true, state: state() }; } catch (e) { return { ok: false, error: String(e.message || e) }; }
  });
  ipcMain.handle('backup:list', async () => listBackups());
  try { require('electron').app.on('before-quit', () => { try { storage.autoBackup(); } catch {} }); } catch {}
};
exports.exportBackup = exportBackup;
exports.importBackup = importBackup;
exports.listBackups = listBackups;
