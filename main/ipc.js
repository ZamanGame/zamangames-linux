// INTEGRATOR owns this file. Each backend package registers its own handlers in main/handlers/<name>.js
// (an exported function `register(ipcMain, api)`), listed in main/handlers/index.js.
const { app, ipcMain, dialog, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const ctx = require('./ctx');
const { SYSTEMS, EMULATORS } = require('../src/systems');
const { exists } = require('./util');
const storage = require('./storage');
const { scan, scanAsync } = require('./scanner');
const emu = require('./emulators');
const applog = require('./applog');
const launcher = require('./launcher');
const covers = require('./covers');

function state() {
  return { settings: ctx.store.settings, games: ctx.games, lockedFinds: ctx.lockedFinds || [], systems: emu.enabledSystems(SYSTEMS, ctx.store.settings).map(({ pattern, ...s }) => s), emulators: EMULATORS,
    // Optional systems (SNES, NES, GBA, ...) with their on/off flag, for the wizard and the More Systems settings section.
    optionalSystems: SYSTEMS.filter(s => s.optional).map(({ pattern, ...s }) => ({ ...s, enabled: emu.isEnabled(s, ctx.store.settings) })),
    // statusPath (settings + persisted cache) only: full detection spawned reg.exe/powershell
    // per emulator and froze the window on every refresh. The background pass warms the cache.
    emuStatus: Object.fromEntries(EMULATORS.map(e => [e.id, emu.statusPath(e.id)])), bios: emu.biosStatus(ctx.store.settings), version: app.getVersion(), platform: process.platform,
    logFile: applog.file() };
}
function register() {
  // Every handler is timed: anything over 800ms or throwing lands in the hang log
  // (main/applog.js) so a freeze report comes with the exact slow call.
  const h = (ch, fn) => ipcMain.handle(ch, async (_e, ...a) => {
    const t0 = Date.now();
    try {
      const r = await fn(...a);
      const ms = Date.now() - t0;
      if (ms > 800) applog.log('ipc.slow', { ch, ms });
      return r;
    } catch (e) { applog.log('ipc.error', { ch, err: String((e && e.message) || e).slice(0, 300) }); throw e; }
  });
  h('app:log', (kind, detail) => { // renderer errors (window.onerror, unhandledrejection)
    if (typeof kind !== 'string' || kind.length > 40) return false;
    const d = detail && typeof detail === 'object' ? detail : {};
    applog.log('renderer.' + kind, { msg: String(d.msg || '').slice(0, 300), src: String(d.src || '').slice(0, 200) });
    return true;
  });
  // Frame-rate sources on this machine (main/perf-source.js): which source can really report frames
  // (MangoHud), and why the others cannot (nvidia-smi and radeontop have no frame counter). The UI
  // shows this instead of a number nothing measured.
  h('perf:sources', () => require('./perf-source').detect());
  // The sync scan() walks every ROM folder on the main process; on a real library it blocked
  // fav toggles, settings changes and the first paint for seconds (the "not smooth" report).
  // The hot paths now await the incremental async scan: warm mtime cache = no disk walk, and the
  // process never blocks either way. onProgress is muted so a fav toggle never flashes scan UI.
  const rescanQuiet = () => scanAsync({ incremental: true, onProgress: () => {} });
  h('state', async () => { if (!ctx.games.length) await rescanQuiet(); return state(); });
  h('scan', async () => { await scanAsync({}); return state(); });
  // UI-only prefs do not change what is on disk, so they skip the rescan.
  // 'display' (grid/list/rail/tv switch) is UI-only too: it must never trigger a library
  // rescan. A rescan on every view switch froze the window on real libraries (v1.0.2 report).
  const UI_ONLY = new Set(['lang', 'theme', 'bigPicture', 'bigPictureAuto', 'maxFps', 'maxFpsGames', 'graphicsPerGame', 'padLayout', 'showFps', 'fullscreen', 'minimizeOnLaunch', 'f3', 'f4', 'b1', 'graphics', 'clarity', 'screenFilter', 'updateAlert', 'hwProfileNote', 'display']);
  h('settings:patch', async (p) => {
    storage.patchSettings(p);
    try { if (p && typeof p === 'object') applog.log('settings.changed', { keys: Object.keys(p).slice(0, 12).join(',') }); } catch { /* logging never breaks */ }
    // Max FPS mode applies/reverts immediately (one-click revert must not wait for a launch).
    if (p && (Object.prototype.hasOwnProperty.call(p, 'maxFps') || Object.prototype.hasOwnProperty.call(p, 'maxFpsGames'))) {
      try {
        const st = ctx.store.settings;
        const perf = require('./perf-apply');
        const emus = require('./emulators');
        // The heavy emulators that have Max FPS specs (main/perf-apply.js MAXFPS_SPECS);
        // emulatorPath covers both custom and auto-detected installs.
        for (const emuId of ['rpcs3', 'xenia']) {
          const exe = emus.emulatorPath(emuId);
          if (exe) perf.applyMaxFps(emuId, exe, { tier: st.hwProfile, on: !!st.maxFps });
        }
      } catch { /* best effort; launch-time reconcile is the safety net */ }
    }
    if (!Object.keys(p || {}).every(k => UI_ONLY.has(k))) await rescanQuiet();
    return state();
  });
  h('settings:reset', async () => { storage.resetSettings(); try { applog.log('settings.reset', {}); } catch { /* logging never breaks */ } await rescanQuiet(); return state(); });
  h('game:patch', async (id, p) => { storage.patchGame(id, p); await rescanQuiet(); return state(); });
  h('game:cover', async (id) => {
    const r = await dialog.showOpenDialog(ctx.win, { properties: ['openFile'], filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp'] }] });
    if (r.canceled) return { ...state(), coverCanceled: true };
    const res = covers.importOwnCover(r.filePaths[0], storage.COVERS(), id);
    if (!res.ok) return { ...state(), coverError: res.reason };
    (ctx.store.meta[id] || (ctx.store.meta[id] = {})).cover = res.file; storage.save(); await rescanQuiet(); return state();
  });
  h('game:cover:clear', async (id) => {
    covers.clearOwnCover(storage.COVERS(), id);
    if (ctx.store.meta[id]) { delete ctx.store.meta[id].cover; storage.save(); }
    await rescanQuiet(); return state();
  });
  h('emu:help', launcher.emuHelp);
  h('preview', launcher.preview);
  // v1.0.4: heavy cores no longer ship inside the zip. When a launch reports core_missing for a
  // core with a pinned download source (data/core-nightly-pins.json), fetch it once - official
  // buildbot, SHA-256-checked - with live progress events for the UI, then retry the launch once.
  // Light cores still restore instantly from the shipped zips inside launcher.launch itself.
  h('launch', async (id, opts) => {
    // GameCube/Wii need Dolphin's open-source Sys data (shaders, fonts, game DB; GPL, not a BIOS) in
    // RetroArch's system dir. It is downloaded on first use and checksum-verified (main/lib/dolphin-sys.js);
    // a failure is reported with a reason instead of starting a core that cannot work.
    try {
      const g = ctx.games.find((x) => x.id === id);
      if (g && (g.system === 'gamecube' || g.system === 'wii')) {
        const raExe = emu.emulatorPath('retroarch');
        if (raExe) {
          const sendD = (st) => { try { if (ctx.win && !ctx.win.isDestroyed()) ctx.win.webContents.send('dolphin-data', st); } catch { /* progress is best effort */ } };
          const dr = await require('./lib/dolphin-sys').ensure(raExe, { onProgress: sendD, log: (ev, o) => applog.log(ev, o) });
          if (!dr.ok) return { ok: false, error: 'dolphin_data_failed', why: dr.error || '' };
        }
      }
    } catch (e) { applog.log('dolphin.data', { step: 'failed', error: String((e && e.message) || e).slice(0, 120) }); }
    let r = launcher.launch(id, opts);
    if (!r.ok && r.error === 'core_missing' && r.core) {
      const cr = require('./handlers/core-restore');
      const sendDl = (name, st) => { try { if (ctx.win && !ctx.win.isDestroyed()) ctx.win.webContents.send('core-dl', { core: name, state: st.state, pct: st.pct }); } catch { /* progress is best effort */ } };
      cr.onProgress(sendDl);
      sendDl(r.core, { state: 'working', pct: 0 });
      const dl = await cr.restore(r.core, { coresDir: emu.userCoresDir() });
      if (dl.ok) r = launcher.launch(id, opts);
    }
    return r;
  });
  h('bigpicture', (on) => { if (ctx.win) ctx.win.setFullScreen(!!on); return !!on; });
  // The renderer reports a connected gamepad (Gamepad.id): remember its family and seed
  // per-emulator presets (RPCS3 handler, RetroArch joypad driver) so the pad plays with
  // no manual setup. Never overwrites existing input configs (main/pad-apply.js).
  h('pads:report', (padId) => {
    const padApply = require('./pad-apply');
    const family = padApply.familyForPadId(padId);
    const s = ctx.store.settings;
    s.pad = { id: String(padId || ''), family, at: Date.now() };
    try { storage.save(); } catch { /* best effort */ }
    const exeByEmu = {};
    for (const id of ['rpcs3', 'retroarch', 'melonds']) {
      const p = s.emulators && s.emulators[id] && s.emulators[id].path;
      if (p) { try { if (fs.existsSync(p)) exeByEmu[id] = p; } catch { /* skip */ } }
    }
    return { family, applied: padApply.applyPadPresets(family, exeByEmu, { seed: true, padId }) };
  });
  h('pick', async (kind) => {
    const r = await dialog.showOpenDialog(ctx.win, kind === 'folder' ? { properties: ['openDirectory'] }
      : { properties: ['openFile'], filters: [{ name: 'Executable', extensions: ['exe'] }] });
    return r.canceled ? null : r.filePaths[0];
  });
  // Opens ONLY a fixed allowlist of official help pages in the user's browser (never arbitrary URLs).
  const LINKS = { rpcs3: 'https://www.rpcs3.net/quickstart', rpcs3dl: 'https://rpcs3.net/download', 'sony-ps3-fw': 'https://www.playstation.com/en-us/support/hardware/ps3/system-software/', vcredist: 'https://aka.ms/vc14/vc_redist.x64.exe' };
  try { const C = require('./handlers/emu-install').CATALOG; Object.keys(C).forEach((id) => { LINKS['site-' + id] = C[id].site; }); } catch { /* optional */ }
  h('openLink', (key) => { const u = LINKS[key]; if (!u) return false; shell.openExternal(u); return true; });
  h('open', (p) => { if (exists(p)) shell.showItemInFolder(p); });
  h('detect', async (emuId) => {
    const p = await emu.detectAsync(emuId); // full detection, but never blocking the event loop
    if (p) storage.patchSettings({ emulators: { [emuId]: { path: p } } });
    return state();
  });
  try { require('./handlers').forEach(m => m.register(ipcMain, { state, scan, ctx, storage })); } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; }
  // Warm the detection cache in the background: async reg/powershell, one emulator at a time.
  setImmediate(() => {
    emu.refreshDetection().then((changed) => {
      if (changed) try { if (ctx.win && !ctx.win.isDestroyed()) ctx.win.webContents.send('emu-status'); } catch { /* notify is best effort */ }
    }).catch(() => {});
  });
}
module.exports = { register, state };
