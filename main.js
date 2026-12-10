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
  // Window placement memory (main/window-state.js): the app opens fullscreen the first time, and whatever
  // the user last had - windowed bounds, maximized, fullscreen - comes back on the next launch. Saved
  // coordinates are only restored when they still land on a connected display, so a monitor that went
  // away can never strand the window off-screen.
  const wstate = require('./main/window-state');
  const wsFile = path.join(app.getPath('userData'), 'window-state.json');
  const prev = wstate.load(wsFile);
  let place = {};
  try {
    const { screen } = require('electron');
    if (wstate.visibleOn(screen.getAllDisplays(), prev)) place = { x: prev.x, y: prev.y };
  } catch { /* screen not ready: the window manager places it */ }
  const win = ctx.win = new BrowserWindow({
    width: prev.width, height: prev.height, ...place, minWidth: 900, minHeight: 600, backgroundColor: '#0d1117',
    title: BRAND.name.en, autoHideMenuBar: true, icon: path.join(__dirname, 'build', 'icon.png'),
    fullscreen: prev.fullscreen !== false, // fullscreen by default, F11 toggles (same as the Windows build)
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.removeMenu();
  if (prev.maximized && prev.fullscreen === false) win.maximize();
  // F11 toggles fullscreen. Linux window managers may also offer their own shortcut; this one is ours so
  // the app behaves the same wherever it runs.
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') { e.preventDefault(); win.setFullScreen(!win.isFullScreen()); }
  });
  // Placement memory: debounced while the user drags or resizes, final on close.
  let wsT = null;
  const saveLater = () => { clearTimeout(wsT); wsT = setTimeout(() => wstate.save(wsFile, win), 500); };
  win.on('resize', saveLater); win.on('move', saveLater);
  win.on('close', () => wstate.save(wsFile, win));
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
    storage.load(); ctx.debounceSave = true; ipc.register();
    // Hardware audit (main/hw-audit.js): the machine's real core count against the thread keys we write.
    // A pinned thread count below what the CPU has is replaced with the core's own Auto and logged with
    // the hardware reading that produced it; nothing else in the config is touched.
    try { require('./main/hw-audit').run(); } catch { /* never blocks startup */ }
    // Which frame-rate source this machine has, logged once so a report of "no numbers" can be traced
    // to the machine instead of the app. Nothing is measured here.
    try { const ps = require('./main/perf-source').detect(); applog.log('perf.sources', { session: ps.session, usable: ps.usable }); } catch { /* log only */ }
    // Leftovers from a run that ended badly (main/stale-emu.js): a process still running OUR emulator
    // binary, with no live session behind it, gets SIGTERM before it can fight the next launch for the
    // port or the save files. The user's own RetroArch (same name, other path) is never touched.
    try {
      const emu = require('./main/emulators');
      const exe = emu.emulatorPath('retroarch');
      const sessions = require('./main/sessions');
      if (exe) {
        const r = require('./main/stale-emu').killStray({ exePath: exe, running: [...sessions.running.keys()].map((k) => (sessions.running.get(k) || {}).pid).filter(Boolean) });
        if (r.found.length) applog.log('emu.stray', { found: r.found, killed: r.killed });
      }
    } catch { /* never blocks startup */ }
    createWindow();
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
  // Closing the app while a game runs: the running game is stopped the safe way first (close, then hard
  // kill only after the writes), so quitting never leaves an orphaned emulator behind and never cuts a
  // save in half. With nothing running this changes nothing.
  try {
    require('./main/quit-games').guardQuit({
      app,
      sessions: require('./main/sessions'),
      stop: (id) => require('./main/launcher').stop(id),
      log: (ev, o) => { try { applog.log(ev, o); } catch { /* log only */ } },
    });
  } catch { /* never blocks quitting */ }
  app.on('before-quit', () => {
    try { storage.flush(); } catch {} try { storage.autoBackup(); } catch {}
    // Watchdog AFTER data is flushed: logs a stalled quit (handles still alive, games still running), then
    // forces the exit so a hung renderer or a stuck emulator teardown cannot leave the app half-closed with
    // no evidence. Nothing is lost but the stuck shutdown itself.
    try { require('./main/lib/quit-watchdog').arm({ app, applog, sessions: require('./main/sessions') }); } catch { /* never block quit */ }
    // A way out of a fullscreen game that cannot hang: the emulator no longer owns its own exit, so the app
    // does. Ctrl+Alt+Q stops the running game the safe way - close first, hard kill only after the writes.
    try {
      require('electron').globalShortcut.register('Control+Alt+Q', () => {
        try {
          const sessions = require('./main/sessions');
          const id = [...sessions.running.keys()][0];
          if (id) {
            try { applog.log('game.exit_key', { key: 'ctrlaltq', id }); } catch { /* log only */ }
            require('./main/launcher').stop(id);
          }
        } catch { /* the app's own stop button still works */ }
      });
      app.on('will-quit', () => { try { require('electron').globalShortcut.unregisterAll(); } catch { /* ignore */ } });
    } catch { /* no shortcut support: nothing else changes */ }
  });
  app.on('window-all-closed', () => app.quit());
}
