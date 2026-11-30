// Detects whether PS3 firmware is installed in RPCS3 (read-only). RPCS3 keeps it in a dev_flash folder next to rpcs3.exe
// (see RPCS3 issue "Firmware Not Recognized if dev_flash is not in executable folder"). Installing is done by RPCS3 itself
// (--installfw) with the user's OWN PS3UPDAT.PUP file; the app never downloads firmware.
// Mirror-aware: a Full edition installed under Program Files cannot write dev_flash there, so the
// import first mirrors RPCS3 to the writable userData copy (bundled.ensureRunnable) and installs
// into that, matching the exe the launcher actually boots. Status checks both locations.
// Channels: zg:ps3-fw -> { rpcs3: bool, installed: bool }, ps3fw:status, ps3fw:import.
const fs = require('fs'); const path = require('path');
const { dialog } = require('electron');
const emu = require('../emulators');
const fw = require('../ps3-firmware');
const nonEmptyDir = (d) => { try { return fs.statSync(d).isDirectory() && fs.readdirSync(d).length > 0; } catch { return false; } };
function detect(exePath, mirrorExe) {
  if (!exePath) return { rpcs3: false, installed: false };
  const base = path.dirname(exePath);
  let installed = nonEmptyDir(path.join(base, 'dev_flash', 'sys')) || nonEmptyDir(path.join(base, 'dev_flash', 'vsh'));
  if (!installed && mirrorExe) {
    const mb = path.dirname(mirrorExe);
    installed = nonEmptyDir(path.join(mb, 'dev_flash', 'sys')) || nonEmptyDir(path.join(mb, 'dev_flash', 'vsh'));
  }
  return { rpcs3: true, installed };
}
function rpcs3Exe(api) {
  const set = api.ctx.store.settings || {}; const p = ((set.emulators || {}).rpcs3 || {}).path;
  let exe = p && fs.existsSync(p) ? p : null; if (!exe) { try { exe = emu.detect('rpcs3'); } catch { exe = null; } }
  return exe;
}
// The exe RPCS3 actually boots: the writable mirror when the bundled copy is locked.
function effectiveExe(api) {
  const exe = rpcs3Exe(api);
  if (!exe) return null;
  try {
    const { app } = require('electron');
    const mirrored = require('../bundled').ensureRunnable('rpcs3', api.ctx.store.settings || {}, {
      userDataDir: app.getPath('userData'), patchSettings: (p) => require('../storage').patchSettings(p),
    });
    return mirrored || exe;
  } catch { return exe; }
}
function mirrorExe(api) {
  try {
    const { app } = require('electron');
    return require('../bundled').mirrorExeFor('rpcs3', { userDataDir: app.getPath('userData') });
  } catch { return null; }
}
// Route-aware install/stage of one PUP file: standalone RPCS3 installs via --installfw;
// the libretro core route stages at <RetroArch system>/rpcs3/PS3UPDAT.PUP, one of the
// three paths the core reads (docs.libretro.com/library/rpcs3), and first content load
// installs it. Shared by the picker import and the Downloads auto-detect.
// Step events for the in-app firmware dialog: wait -> check -> install -> done | error. Never carries file paths.
function emitStep(api, step, extra) {
  try { const w = api && api.ctx && api.ctx.win; if (w && !w.isDestroyed()) w.webContents.send('ps3fw:step', { step, ...(extra || {}) }); } catch { /* the dialog is optional */ }
}
async function importPup(api, pupFile) {
  emitStep(api, 'check');
  const chk = fw.checkPupFile(pupFile);
  if (!chk.ok) { emitStep(api, 'error', { code: chk.code }); return { ok: false, code: chk.code }; }
  emitStep(api, 'install');
  const r = await importPupInner(api, pupFile);
  if (r && r.ok) emitStep(api, 'done'); else emitStep(api, 'error', { code: (r && r.code) || 'failed' });
  return r;
}
async function importPupInner(api, pupFile) {
  const exe = effectiveExe(api);
  if (exe) return fw.importFirmware({ rpcs3Exe: exe, rpcs3Dir: path.dirname(exe), pupFile });
  const set = api.ctx.store.settings || {}; const raP = ((set.emulators || {}).retroarch || {}).path;
  let raExe = raP && fs.existsSync(raP) ? raP : null; if (!raExe) { try { raExe = emu.detect('retroarch'); } catch { raExe = null; } }
  if (!raExe) return { ok: false, code: 'no-rpcs3' };
  return fw.stageForCore(require('../lib/emu-bios-wire').raSystemDir(raExe), pupFile);
}

// Sony's official PS3 system software page - the ONLY place we ever send him for firmware.
const SONY_PS3_FW_PAGE = 'https://www.playstation.com/en-us/support/hardware/ps3/system-software/';
// Direct official Sony PS3UPDAT.PUP link (the owner sent it 2026-11-28: the support-page
// route did not work for him). The browser downloads the file himself; we never download
// firmware. The support page above stays as the fallback when this link dies.
const SONY_PS3_FW_DIRECT = 'http://dus01.ps3.update.playstation.net/update/ps3/image/us/2026_0318_a2b60b6ac1d2e49e230144345616927c/PS3UPDAT.PUP';

function downloadsDir() {
  try { const { app } = require('electron'); return app.getPath('downloads'); } catch { return path.join(require('os').homedir(), 'Downloads'); }
}
function findPup(dir) {
  try {
    const hit = fs.readdirSync(dir).find((n) => /^ps3updat\.pup$/i.test(n));
    if (!hit) return null;
    const f = path.join(dir, hit);
    return fs.statSync(f).size >= fw.MIN_PUP_BYTES ? f : null;
  } catch { return null; }
}

exports.detect = detect;
exports.SONY_PS3_FW_PAGE = SONY_PS3_FW_PAGE;
exports.SONY_PS3_FW_DIRECT = SONY_PS3_FW_DIRECT;
exports.register = (ipcMain, api) => {
  // One-button flow: open Sony's official page, then catch PS3UPDAT.PUP the moment it
  // lands in Downloads and install/stage it ourselves - no file picking, no manual step.
  // shell.openExternal is async: awaiting it is the only way to know whether a browser really opened.
  const openSony = async () => {
    const { shell } = require('electron');
    for (const u of [SONY_PS3_FW_DIRECT, SONY_PS3_FW_PAGE]) { try { await shell.openExternal(u); return true; } catch { /* try the next address */ } }
    return false;
  };
  // One click: Sony's official build is fetched in-app (progress events), size + SHA-256 verified, then installed.
  let fwAbort = null;
  ipcMain.handle('ps3fw:download', async () => {
    if (fwAbort) return { ok: false, code: 'busy' };
    const dl = require('../ps3-fw-download');
    fwAbort = new AbortController(); emitStep(api, 'download', { pct: 0 });
    const r = await dl.downloadFirmware({ signal: fwAbort.signal, onProgress: (pct) => emitStep(api, 'download', { pct }) });
    fwAbort = null;
    if (!r.ok) { emitStep(api, 'error', { code: r.code }); return r; }
    try { return await importPup(api, r.file); }
    finally { try { fs.rmSync(r.dir, { recursive: true, force: true }); } catch { /* temp copy */ } }
  });
  ipcMain.handle('ps3fw:cancel-download', () => { try { fwAbort && fwAbort.abort(); } catch { /* done */ } return { ok: true }; });
  ipcMain.handle('ps3fw:open', async () => ({ ok: await openSony(), url: SONY_PS3_FW_PAGE }));
  ipcMain.handle('ps3fw:auto', async (_e, opts) => {
    if (!(opts && opts.noOpen)) await openSony();
    emitStep(api, 'wait');
    const dir = downloadsDir();
    const already = findPup(dir);
    if (already) return importPup(api, already);
    return new Promise((resolve) => {
      let done = false, watcher = null;
      const finish = (r) => { if (done) return; done = true; clearTimeout(timer); try { watcher && watcher.close(); } catch { /* closed */ } resolve(r); };
      const timer = setTimeout(() => finish({ ok: false, code: 'timeout' }), 5 * 60 * 1000);
      const tryFile = (name) => {
        if (!name || !/^ps3updat\.pup$/i.test(String(name))) return;
        // Browsers write progressively: wait for two stable size reads before staging.
        const f = path.join(dir, String(name));
        let last = -1;
        const iv = setInterval(() => {
          let sz = -1; try { sz = fs.statSync(f).size; } catch { return; }
          if (sz >= fw.MIN_PUP_BYTES && sz === last) { clearInterval(iv); importPup(api, f).then(finish, () => finish({ ok: false, code: 'copy-failed' })); }
          last = sz;
        }, 1200);
        setTimeout(() => clearInterval(iv), 4 * 60 * 1000);
      };
      try { watcher = fs.watch(dir, (_e, name) => tryFile(name)); } catch { finish({ ok: false, code: 'watch-failed' }); }
    });
  });
  ipcMain.handle('zg:ps3-fw', () => detect(rpcs3Exe(api), mirrorExe(api)));
  // Import the user's OWN firmware file. No links, no downloads: a file dialog only.
  ipcMain.handle('ps3fw:status', () => {
    const exe = rpcs3Exe(api);
    if (!exe) return { state: 'no-rpcs3' };
    const mirror = mirrorExe(api);
    if (mirror) {
      const m = fw.getStatus(path.dirname(mirror));
      if (m.state === 'ok') return m;
    }
    return fw.getStatus(path.dirname(exe));
  });
  ipcMain.handle('ps3fw:import', async () => {
    // Route-aware: PS3 defaults to the RetroArch rpcs3 core, which owns no --installfw. There the
    // import STAGES his PUP at <RetroArch system>/rpcs3/PS3UPDAT.PUP (docs.libretro.com/library/rpcs3)
    // and the core installs it on first content load - preflight/launcher count a staged PUP as ready.
    const exe = effectiveExe(api);
    const r = await dialog.showOpenDialog(api.ctx.win, { properties: ['openFile'], filters: [{ name: 'PS3 firmware', extensions: ['pup'] }] });
    if (r.canceled || !r.filePaths[0]) return { ok: false, code: 'canceled' };
    return importPup(api, r.filePaths[0]);
  });
};
