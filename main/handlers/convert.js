// IPC for the CHD converter screen: pick an image, convert it with the pinned chdman,
// rescan so the new CHD shows up in the library. BIOS files are out of scope here.
const fs = require('fs');
const cp = require('child_process');
const path = require('path');
const conv = require('../convert');

// Standalone Zaman Games Converter app: installed through the same pinned sha256 route as
// every other tool (pin id zamanconverter in data/emulator-pins.json), launched from here.
const CVT_ID = 'zamanconverter';

function cvtPath(api) {
  const st = (api.ctx.store.settings || {}).emulators || {};
  return (st[CVT_ID] && st[CVT_ID].path) || null;
}

function chdmanPath(api) {
  const st = (api.ctx.store.settings || {}).emulators || {};
  const p = st.chdman && st.chdman.path;
  return p || null;
}

exports.register = (ipcMain, api) => {
  const { dialog } = require('electron');
  let current = null; // one conversion at a time: AbortController of the running one

  ipcMain.handle('zg:convert-pick', async (e) => {
    const win = api.ctx.win;
    const r = await dialog.showOpenDialog(win, {
      title: 'ISO / CUE / GDI',
      properties: ['openFile'],
      filters: [{ name: 'Disc images', extensions: ['iso', 'cue', 'gdi', 'toc', 'bin'] }],
    });
    if (r.canceled || !r.filePaths.length) return { ok: false, cancelled: true };
    const input = r.filePaths[0];
    let size = 0; try { size = require('fs').statSync(input).size; } catch { /* unreadable */ }
    return { ok: true, input, size, mode: conv.detectMode(input), out: conv.outPathFor(input) };
  });

  ipcMain.handle('zg:convert-status', () => ({ chdman: chdmanPath(api), busy: !!current }));

  ipcMain.handle('zg:cvtapp-status', () => {
    let pin = {};
    try { pin = require('../../data/emulator-pins.json')[CVT_ID] || {}; } catch { /* optional */ }
    return { pending: !!pin._pending_release, installed: !!cvtPath(api), version: pin.version || null };
  });

  ipcMain.handle('zg:cvtapp-launch', () => {
    const exe = cvtPath(api);
    if (!exe || !fs.existsSync(exe)) return { ok: false, error: 'not_installed' };
    try {
      const child = cp.spawn(exe, [], { detached: true, stdio: 'ignore' });
      child.unref();
      return { ok: true };
    } catch { return { ok: false, error: 'spawn' }; }
  });

  ipcMain.handle('zg:convert-cancel', () => { if (current) { current.abort(); return true; } return false; });

  ipcMain.handle('zg:convert-start', async (e, args) => {
    if (current) return { ok: false, error: 'busy' };
    const input = args && typeof args.input === 'string' ? args.input : '';
    if (!input || input.length > 1000 || input.includes('\0')) return { ok: false, error: 'no_input' };
    const mode = args && (args.mode === 'createcd' || args.mode === 'createdvd') ? args.mode : null;
    const chdman = chdmanPath(api);
    if (!chdman) return { ok: false, error: 'no_chdman' };
    current = new AbortController();
    const send = (ch, data) => { try { if (api.ctx.win && !api.ctx.win.isDestroyed()) api.ctx.win.webContents.send(ch, data); } catch { /* window gone */ } };
    const r = await conv.convert({
      chdman, input, mode,
      signal: current.signal,
      onProgress: (pct) => send('zg:convert-progress', { pct }),
    });
    current = null;
    if (r.ok) {
      // If the CHD landed inside a configured games folder, rescan so it appears in the library.
      const systems = (api.ctx.store.settings || {}).systems || {};
      const dir = path.dirname(r.out).toLowerCase();
      const inLib = Object.values(systems).some((c) => c && c.romsDir && dir.startsWith(String(c.romsDir).toLowerCase()));
      if (inLib) { try { require('../scanner').scan(); } catch { /* rescan is best effort */ } }
      return { ok: true, out: r.out, rescanned: !!inLib };
    }
    return r;
  });
};
