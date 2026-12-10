// Zaman Games main process entry: window + lifecycle only. Logic lives in main/*.js
// Linux edition: RetroArch ships as real .so cores here, so the platform helpers must map core
// names (.dll -> .so) natively. Windows output is unchanged; unit tests load modules directly
// and keep the Windows naming they assert on.
if (process.platform === 'linux' && !process.env.ZG_LINUX_NATIVE) process.env.ZG_LINUX_NATIVE = '1';
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const ctx = require('./main/ctx');
const BRAND = require('./src/brand');
if (process.env.GH_USERDATA) app.setPath('userData', process.env.GH_USERDATA);
else {
  const base = app.getPath('appData');
  const portable = require('./main/lib/portable-data');
  const dec = portable.choose({ packaged: app.isPackaged, exeDir: app.isPackaged ? path.dirname(process.execPath) : null, appDataDir: base, dataDirName: BRAND.dataDir });
  // settings live in %APPDATA%\<BRAND.dataDir>; migrate once from an older folder name (e.g. GameHall)
  const dir = dec.userData;
  if (dec.migrateFrom && dec.migrateFrom !== dir && fs.existsSync(path.join(dec.migrateFrom, 'data.json'))) portable.migrate(dec.migrateFrom, dir);
  app.setPath('userData', dir); // Chromium caches/logs/Crashpad follow userData, so Roaming stays untouched
  if (dec.blocked) ctx.portableBlocked = path.dirname(process.execPath);
  if (!fs.existsSync(path.join(dir, 'data.json'))) for (const old of BRAND.legacyDataDirs || []) {
    const o = path.join(base, old);
    if (fs.existsSync(path.join(o, 'data.json'))) { try { fs.cpSync(o, dir, { recursive: true }); } catch {} break; }
  }
}
const storage = require('./main/storage');
const ipc = require('./main/ipc');
const applog = require('./main/applog');
const { parsePlayArg } = require('./main/lib/play-arg');
let pendingPlay = parsePlayArg(process.argv);
// --check-updates is the background run started by the systemd user timer (main/update-task.js):
// one API call, no window, then it quits. It does not take the single-instance lock, so the app it
// opens when there is something new is a normal first instance and not a second-instance ping.
const CHECK_ONLY = process.argv.includes('--check-updates');
const playNow = (id) => { try { require('./main/launcher').launch(id); } catch { /* game missing: the app just opens */ } };

function createWindow() {
  const win = ctx.win = new BrowserWindow({
    width: 1280, height: 800, minWidth: 900, minHeight: 600, backgroundColor: '#0d1117',
    title: BRAND.name.en, autoHideMenuBar: true, icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.removeMenu();
  const bundled = path.join(__dirname, 'src', 'index.bundled.html');
  win.loadFile(require('fs').existsSync(bundled) && !process.env.GH_NO_BUNDLE ? bundled : path.join(__dirname, 'src', 'index.html'));
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  // Hang/crash evidence (main/applog.js): a frozen or dead renderer lands in the log.
  win.webContents.on('unresponsive', () => applog.log('renderer.unresponsive'));
  win.webContents.on('responsive', () => applog.log('renderer.responsive'));
  win.webContents.on('render-process-gone', (_e, d) => applog.log('renderer.gone', { reason: d && d.reason, exitCode: d && d.exitCode }));
  win.webContents.once('did-finish-load', () => { if (pendingPlay) { const id = pendingPlay; pendingPlay = null; setTimeout(() => playNow(id), 1500); } });
  if (ctx.portableBlocked) {
    const { dialog } = require('electron');
    win.webContents.once('did-finish-load', () => setTimeout(() => dialog.showMessageBox(win, {
      type: 'info', title: BRAND.name.ar,
      message: 'فولدر البرنامج مقفول للكتابة',
      detail: 'فولدر التثبيت مش قابل للكتابة، فالبرنامج بيحفظ بياناتك وبينسخ المحاكيات تلقائيًا في AppData زي أي برنامج عادي. كل حاجة شغالة ومفيش حاجة هتضيع ولا محتاج تعمل أي خطوة.',
      buttons: ['تمام'],
    }).catch(() => {}), 800));
  }
  if (process.env.GH_TEST_HOOK) win.webContents.on('did-finish-load', () => require(process.env.GH_TEST_HOOK)(win, app));
}
// Never die on a stray exception (a broken pipe such as ENOTCONN/EPIPE, a failed child, a torn-down
// window): log it and keep running. Registered before ready so startup errors are covered too.
const safeLog = (kind, e) => { try { applog.logErr(kind, e); } catch { /* the log may not be open yet */ } };
process.on('uncaughtException', (e) => safeLog('uncaughtException', e));
process.on('unhandledRejection', (e) => safeLog('unhandledRejection', e));
for (const s of [process.stdout, process.stderr]) { try { s && s.on && s.on('error', (e) => safeLog('stdio', e)); } catch { /* none */ } }
if (!CHECK_ONLY && !app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', (_e, argv) => { const pid = parsePlayArg(argv); if (pid) playNow(pid); const w = ctx.win; if (w) { if (w.isMinimized()) w.restore(); w.focus(); } });
  app.whenReady().then(() => {
    applog.init(path.join(app.getPath('userData'), 'logs'));
    if (CHECK_ONLY) {
      // Background run: no window, no storage load, nothing downloaded. Quit whatever the answer is.
      const done = () => { try { app.quit(); } catch { /* already gone */ } };
      try {
        require('./main/update-notify').run({ app, log: (ev, o) => applog.log(ev, o) })
          .then((r) => { applog.log('bg-check.done', r || {}); done(); })
          .catch((e) => { applog.log('bg-check.failed', { why: String((e && e.message) || e).slice(0, 120) }); done(); });
      } catch (e) { applog.log('bg-check.failed', { why: String((e && e.message) || e).slice(0, 120) }); done(); }
      return;
    }
    applog.log('startup', { version: app.getVersion(), platform: process.platform, arch: process.arch });
    // Post-update check (main/update-verify.js): the running build against the version the last verified
    // download was for. A mismatch is logged with a plain reason and reported to the UI once.
    try { require('./main/update-verify').onAppStart({ app, log: (ev, o) => applog.log(ev, o) }); } catch { /* never blocks startup */ }
    storage.load(); ctx.debounceSave = true; ipc.register(); createWindow();
    // Leftover sweep (main/paths-cleanup.js): download work folders and helper scripts this app left in
    // the temp folder (24h old or more), a holding folder from an older build (7 days or more) and a lock
    // whose process is gone are deleted. The kv .bak and anything that is not one of those patterns stay.
    // Every deletion is one line in the log; a failure is logged as kept. One pass, never throws.
    setTimeout(() => { try { require('./main/paths-cleanup').sweep(); } catch { /* none */ } }, 8000);
    // Background update check (main/update-task.js): a systemd user timer, or an autostart entry when the
    // session has no systemd. Idempotent, best effort, and the log says which mode is in place.
    setTimeout(() => { try { require('./main/update-task').ensure({ log: (ev, o) => applog.log(ev, o) }); } catch { /* none */ } }, 12000);
    // Cover front-crop for covers downloaded before this version: one lazy pass after
    // startup settles. Best effort; originals are never modified.
    setTimeout(() => {
      try {
        const r = require('./main/cover-crop').cropExisting(require('./main/storage').COVERS());
        if (r.cropped) try { require('./main/scanner').resetCache(); } catch { /* none */ }
      } catch { /* none */ }
    }, 15000);
  });
  app.on('before-quit', () => { try { storage.flush(); } catch {} try { storage.autoBackup(); } catch {} });
  app.on('window-all-closed', () => app.quit());
}
