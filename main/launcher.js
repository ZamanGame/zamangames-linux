// OWNER: backend package B4 (process launching, session/play-time tracking, emulator --help probe).
const path = require('path');
const { spawn } = require('child_process');
const ctx = require('./ctx');
const { SYSTEMS } = require('../src/systems');
const { exists } = require('./util');
const { save } = require('./storage');
const { emulatorPath, buildArgs } = require('./emulators');

const sessions = require('./sessions');
const opts = { minSeconds: 5, failWindowSecs: 10, nameGrace: 1500 };

// Fold updated play metadata into the in-memory library. Launch/exit only touches meta
// (plays/seconds/last); a full scan() here walked every ROM folder synchronously and
// stuttered the UI on every game start and exit.
function refreshGameMeta(id) {
  const g = ctx.games.find(x => x.id === id);
  if (!g) return;
  const m = ctx.store.meta[id] || {};
  g.fav = !!m.fav; g.plays = m.plays || 0; g.seconds = m.seconds || 0; g.last = m.last || 0;
}

const fsOnFor = (id, st) => { const v = st && st.graphicsPerGame && st.graphicsPerGame[id] && st.graphicsPerGame[id].fullscreen; return typeof v === 'boolean' ? v : !!(st && st.fullscreen); };
function notify(channel, payload) { try { if (ctx.win && !ctx.win.isDestroyed()) ctx.win.webContents.send(channel, payload); } catch {} }

// Safe graphics: store a low-load per-game entry, remembering what was there (prevSafe).
function applySafeGfx(id, emuId) {
  const G2 = require('../src/graphics');
  const e = G2.getEmulator(emuId);
  const st = ctx.store && ctx.store.settings;
  if (!e || !st) return false;
  const per = st.graphicsPerGame || {};
  const prev = Object.assign({}, per[id] || {});
  if (prev.safe) return false; // already safe, nothing lower to try
  delete prev.prevSafe;
  const ent = { profile: 'performance', smooth: 'off', safe: true, prevSafe: prev };
  if (e.resolution) ent.multiplier = 1;
  if (typeof prev.fullscreen === 'boolean') ent.fullscreen = prev.fullscreen;
  st.graphicsPerGame = Object.assign({}, per, { [id]: ent });
  require('./storage').save();
  return true;
}
function revertSafeGfx(id) {
  const st = ctx.store && ctx.store.settings;
  const per = Object.assign({}, (st && st.graphicsPerGame) || {});
  const cur = per[id];
  if (!cur || !cur.safe) return;
  const back = cur.prevSafe && typeof cur.prevSafe === 'object' ? cur.prevSafe : null;
  if (back && Object.keys(back).length) per[id] = back; else delete per[id];
  st.graphicsPerGame = per;
  require('./storage').save();
}

function launch(id, launchOpts = {}) {
  const { store } = ctx;
  if (typeof id !== 'string') return { ok: false, error: 'game_not_found' };
  const game = ctx.games.find(g => g.id === id);
  if (!game) return { ok: false, error: 'game_not_found' };
  // Multi-disc entries boot their generated playlist; a specific disc may be requested instead.
  const boot = (typeof launchOpts.boot === 'string' && Array.isArray(game.discs) && game.discs.includes(launchOpts.boot)) ? launchOpts.boot : game.path;
  if (sessions.running.has(id)) return { ok: true, already: true }; // double click: launch once
  const sys = SYSTEMS.find(s => s.id === game.system);
  if (!sys) return { ok: false, error: 'game_not_found' };
  // Optional no-BIOS modes: PS1 HLE via RetroArch/PCSX-ReARMed, PS2 via Play! (built-in HLE BIOS).
  const emu = require('./emulators');
  const alt = emu.hleModeOn(sys.id, undefined, id) || emu.playModeOn(sys.id);
  const eff = alt ? emu.effectiveSys(sys, undefined, id) : sys;
  // A per-game exe override applies when the effective mode is still the system's own emulator
  // (HLE yields to DuckStation once a BIOS exists); true alt modes (RetroArch/Play!) resolve theirs.
  let exe = (eff.emulator === sys.emulator && exists(game.exe)) ? game.exe : emulatorPath(eff.emulator);
  if (!exe) return { ok: false, error: 'emulator_missing', emulator: eff.emulator };
  // A bundled emulator under a locked install folder (Program Files) cannot write its own logs/config;
  // mirror it next to the user data on first launch (one-time copy, silent). Skipped for per-game exe overrides.
  if (!(eff.emulator === sys.emulator && exists(game.exe))) {
    try {
      const { app } = require('electron');
      const mirrored = require('./bundled').ensureRunnable(eff.emulator, ctx.store.settings, { userDataDir: app.getPath('userData'), patchSettings: (p) => require('./storage').patchSettings(p) });
      if (mirrored) exe = mirrored;
    } catch { /* mirror is best effort; the resolved exe still launches */ }
  }
  if (eff.core && !exists(emu.corePath(eff, exe))) {
    // Self-repair first: put the exact pinned core back from the app's own data/cores zips
    // (sha256-checked, no download, no admin - the target is the user's own Cores folder).
    try {
      const ucd = emu.userCoresDir();
      if (ucd) require('./handlers/core-restore').restoreSync(eff.core, { coresDir: ucd });
    } catch { /* a failed repair falls through to the reported error */ }
    if (!exists(emu.corePath(eff, exe))) return { ok: false, error: 'core_missing', core: eff.core };
  }
  if (!exists(boot)) return { ok: false, error: 'game_not_found' };
  // PS3: never boot into RPCS3's own firmware error. The Sony firmware must be installed
  // inside RPCS3 (the user imports his own PS3UPDAT.PUP; the app never downloads it).
  // The preflight dialog explains and offers the import; direct launch calls get this code.
  if (sys.biosClass === 'firmware') {
    try {
      const fw = require('./ps3-firmware');
      if (eff.emulator === 'rpcs3') {
        // Standalone RPCS3 keeps its dev_flash next to its exe.
        if (!fw.readInstalled(path.dirname(exe)).installed) return { ok: false, error: 'firmware_missing', system: sys.id };
      } else if (eff.emulator === 'retroarch' && eff.core === 'rpcs3_libretro.dll') {
        // The core keeps everything in <RetroArch system>/rpcs3/; a staged PUP installs on first boot.
        const raSys = require('./lib/emu-bios-wire').raSystemDir(exe);
        if (!fw.coreReady(raSys).ready) return { ok: false, error: 'firmware_missing', system: sys.id };
        emu.ensurePs3CoreOptions(exe); // tuned defaults for smooth play + fast compiles (user edits win)
      }
    } catch { /* a broken firmware check never blocks a launch */ }
  }
  // Xenia silently refuses game files whose name has extra periods before the extension;
  // fail with a clear code instead (the preflight dialog explains the rename fix).
  // (standalone Xenia only: the libretro core mounts through RetroArch and has no such quirk)
  if (sys.id === 'xbox360' && eff.emulator === 'xenia' && path.basename(boot, path.extname(boot)).includes('.')) return { ok: false, error: 'dotted_filename' };
  if (eff.emulator === 'retroarch' && emu.hleModeOn(sys.id, undefined, id)) emu.ensureHleCoreOption(exe); // only when the HLE core actually launches (a real BIOS yields to DuckStation)
  if (eff.emulator === 'retroarch') emu.ensureStealthConfig(exe); // straight into the game: no menu, widgets or decorations (user edits win)
  // Required BIOS missing? Try the drop-in BIOS folder first (the user may have just dropped his dumps there).
  // (eff.bios is null in the no-BIOS modes, so this gate only applies to the normal emulators.)
  if (eff.bios && eff.bios.required) {
    let b = emu.biosFor(eff, ctx.store.settings);
    if (b.found === 0) {      try {
        const { app } = require('electron');
        const dropin = require('./lib/bios-dropin');
        const d = dropin.dropDir({ packaged: app.isPackaged, exeDir: app.isPackaged ? path.dirname(process.execPath) : null, userData: app.getPath('userData') });
        const dirFor = (a) => ((((ctx.store.settings || {}).systems || {})[a] || {}).biosDir) || path.join(app.getPath('userData'), 'BIOS', a);
        dropin.autoImport(d.dir, dirFor, { patchSettings: (x) => require('./storage').patchSettings(x) });
        b = emu.biosFor(eff, ctx.store.settings);
      } catch { /* drop-in is best effort */ }
      if (b.found === 0) return { ok: false, error: 'bios_missing', system: sys.id };
    }
    // Make the emulator itself use the folder (DuckStation/PCSX2 ini keys, eden keys copy). Best effort.
    if (b.found > 0) { try { require('./lib/emu-bios-wire').wire(sys.id, exe, b.dir); } catch { /* wiring is best effort */ } }
  }
  const args = buildArgs(sys, { ...game, path: boot }, exe);
  // PS3 first launch: RPCS3 has no config.yml yet, and every other seed only edits keys it
  // has already written, so a first boot would run on slow factory defaults. Write a sparse
  // config (profile + tier perf keys) when none exists, then a wiki-verified per-game
  // config for known titles (Minecraft) keyed by the serial parsed from the ISO.
  if (eff.emulator === 'rpcs3' || (eff.emulator === 'retroarch' && eff.core === 'rpcs3_libretro.dll')) {
    try {
      const st = ctx.store && ctx.store.settings;
      const gs = (st && st.graphics) || {};
      const pg = st && st.graphicsPerGame && st.graphicsPerGame[id];
      const choice = (pg || gs.rpcs3 || gs.display) ? Object.assign({}, gs.rpcs3 || {}, pg || {}, {
        display: Object.assign({}, gs.display || {}, { fullscreen: fsOnFor(id, st) ? 'on' : 'off' }),
      }) : undefined;
      const ps3cfg = require('./ps3-config');
      if (eff.emulator === 'rpcs3') {
        ps3cfg.ensureSparseConfig(exe, { tier: st && st.hwProfile, choice });
        ps3cfg.ensureDs4Input(exe);
        ps3cfg.applyForGame(exe, boot, { perGame: !!pg, choice, tier: st && st.hwProfile });
      } else {
        // The libretro core mirrors standalone RPCS3 under <RetroArch system>/rpcs3/.
        const raSys = require('./lib/emu-bios-wire').raSystemDir(exe);
        ps3cfg.ensureSparseConfigForCore(raSys, { tier: st && st.hwProfile, choice });
        ps3cfg.applyForGameCore(raSys, boot, { perGame: !!pg, choice, tier: st && st.hwProfile });
      }
    } catch { /* PS3 config seeding is best effort, never blocks a launch */ }
  }
  // Per-game settings, resolved fresh at every launch (src/graphics.js effectiveProfile):
  // manual per-game keys win, then a user-tuned emulator profile, then the CURRENT hardware
  // tier's automatic table - so every game boots with settings chosen for this PC, and a
  // tier-seeded settings.graphics entry is treated as automatic (re-tiers on hardware
  // change). The global TV mode + the app's fullscreen choice merge into the display keys
  // so config files agree with the CLI flag.
  try {
    const settings = ctx.store && ctx.store.settings;
    const G2 = require('../src/graphics');
    if (settings && G2.getEmulator(eff.emulator)) {
      const gs = settings.graphics || {};
      // Real display height feeds the automatic resolution fit (up to 4K on strong
      // machines, 1080p on iGPU). Unavailable (tests, odd setups) -> tier table values.
      let displayHeight = 0;
      try {
        const { screen } = require('electron');
        const disp = screen && screen.getPrimaryDisplay && screen.getPrimaryDisplay();
        displayHeight = (disp && disp.size && disp.size.height) || 0;
      } catch { displayHeight = 0; }
      const res = G2.effectiveProfile(eff.emulator, id, settings, { displayHeight, core: eff.core });
      const choice = {
        profile: res.profile, multiplier: res.multiplier, smooth: res.smooth, enhance: res.enhance, core: eff.core,
        display: Object.assign({}, gs.display || {}, { fullscreen: fsOnFor(id, settings) ? 'on' : 'off' }),
      };
      require('./graphics-apply').applyProfile(eff.emulator, exe, choice, { seed: true });
    }
  } catch { /* graphics profile is best effort, never blocks a launch */ }
  // Per-console button layout (RetroArch core remap file); best effort, never blocks a launch.
  try {
    const PL = require('./pad-layout');
    if (eff.emulator === 'retroarch' && eff.core && PL.LAYOUT_SYSTEMS.includes(sys.id)) {
      const lay = ctx.store && ctx.store.settings && ctx.store.settings.padLayout && ctx.store.settings.padLayout[sys.id];
      PL.applyLayout(exe, eff.core, lay === 'names' ? 'names' : 'position');
    }
  } catch { /* layout is best effort */ }
  // Gamepad presets (RPCS3 handler selection, RetroArch joypad driver): seeded once per
  // pad family, never overwriting existing input configs. Uses the last pad the UI saw.
  try {
    const pad = ctx.store && ctx.store.settings && ctx.store.settings.pad;
    if (pad && pad.family && (eff.emulator === 'rpcs3' || eff.emulator === 'retroarch' || eff.emulator === 'melonds')) {
      require('./pad-apply').applyPadPresets(pad.family, { [eff.emulator]: exe }, { seed: true, padId: pad.id });
    }
  } catch { /* pad presets are best effort, never block a launch */ }
  // Emulator UI language follows the app's language (Arabic), add-only; see main/lang-apply.js.
  try {
    const lang = ctx.store && ctx.store.settings && ctx.store.settings.lang;
    require('./lang-apply').applyLangPreset(eff.emulator, exe, lang);
  } catch { /* language preset is best effort, never blocks a launch */ }
  // Low-latency presets (RetroArch present queue, PPSSPP mailbox present, PCSX2 minimal
  // audio latency on strong PCs) and per-console performance presets (docs/PERFORMANCE.md),
  // both add-only; see main/latency-apply.js, main/perf-apply.js and docs/LATENCY.md.
  try {
    const tier = ctx.store && ctx.store.settings && ctx.store.settings.hwProfile;
    require('./latency-apply').applyLatencyPresets(eff.emulator, exe, { tier });
    require('./perf-apply').applyPerfPresets(eff.emulator, exe, { tier });
    // Max FPS mode (docs/PERFORMANCE.md): global switch, per-game override wins.
    const st = ctx.store && ctx.store.settings;
    const mfGames = (st && st.maxFpsGames) || {};
    const mfOn = mfGames[id] != null ? !!mfGames[id] : !!(st && st.maxFps);
    require('./perf-apply').applyMaxFps(eff.emulator, exe, { tier, on: mfOn });
    require('./fps-overlay').applyFpsOverlay(eff.emulator, exe, st && typeof st.showFps === 'boolean' ? st.showFps : undefined);
    require('./screen-filter').applyScreenFilter(eff.emulator, exe, st && st.screenFilter);
  } catch { /* latency presets are best effort, never block a launch */ }
  // PS2 official widescreen patch (github.com/PCSX2/pcsx2_patches, the archive PCSX2
  // builds ship): keyed by serial+ELF CRC, cached, copied into the emulator's own
  // cheats_ws so the engine's 16:9 toggle actually has a patch to apply. A cached patch
  // copies in synchronously before spawn; a first-time download runs in the background
  // and lands for the next launch, so a slow network never delays the game starting.
  // Best-effort and silent; offline or missing patch changes nothing.
  try {
    if (eff.emulator === 'pcsx2') {
      let app = null;
      try { app = require('electron').app; } catch { app = null; } // tests run without electron
      const cacheDir = path.join(app && app.getPath ? app.getPath('userData') : require('os').tmpdir(), 'ps2-patches');
      let docsDir = null;
      try { docsDir = app && app.getPath ? app.getPath('documents') : null; } catch { docsDir = null; }
      const P = require('./ps2-patches');
      const info = require('./ps2-elf').ps2ElfInfo(boot);
      if (info) {
        const placed = P.applyCached(exe, info, cacheDir, docsDir);
        if (!placed.ok && placed.reason === 'not-cached') {
          P.ensurePatch(boot, cacheDir, { timeoutMs: 6000 })
            .then((r) => { if (r && r.file) P.applyCached(exe, r, cacheDir, docsDir); })
            .catch(() => { /* background fetch is best-effort */ });
        }
      }
    }
  } catch { /* patches are best effort, never block a launch */ }
  const started = Date.now();
  const rec = { id, pid: null, started, stopping: false, tail: [] };
  sessions.running.set(id, rec); // reserve before spawning
  let child;
  try { child = spawn(exe, args, { cwd: path.dirname(exe), detached: true, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }); }
  catch (e) { // Windows can throw synchronously (bad exe format etc.): tell the UI the same way as an async failure
    sessions.running.delete(id);
    const reason = sessions.failReason({ error: e && e.message ? e.message : String(e) });
    try { sessions.appendLog(id, 'sys', 'error: ' + String(e)); } catch {}
    try { require('./applog').log('launch.failed', { id, reason: String(reason || '').slice(0, 200) }); } catch { /* logging never breaks */ }
    notify('game:failed', { id, code: null, reason, tail: [] });
    notify('game:ended', { id, secs: 0, code: null, failed: true, stopped: false, error: String(e) });
    return { ok: false, error: 'spawn_failed', detail: String(e) };
  }
  rec.pid = child.pid; rec.child = child;
  // Bring the emulator's own window to the front (main/x11-window.js). Best effort and never awaited:
  // on X11 with xdotool or wmctrl the window is raised; on Wayland, or with neither tool installed,
  // the reason is logged once and the launch carries on exactly as before. Nothing is claimed that
  // did not happen.
  try {
    require('./x11-window').focusWindow(child.pid).then((r) => {
      try { require('./applog').log('emu.focus', { id, ok: !!r.ok, tool: r.tool || '', why: r.why || '', attempts: r.attempts }); } catch { /* log only */ }
    }).catch(() => { /* never blocks a launch */ });
  } catch { /* best effort */ }
  // Give the running game CPU priority over background apps. Best effort on Windows: the
  // child is a same-user process, so PriorityClass High needs no admin, and any failure is
  // ignored. The shell itself stays at normal priority; it already freezes its renderer
  // while minimized (minimizeOnLaunch), so it costs the game no CPU or input polling.
  if (process.platform === 'win32' && child.pid) {
    try { require('os').setPriority(child.pid, require('os').constants.priority.PRIORITY_HIGH); } catch { /* best effort */ }
  }
  const prevPlay = {};
  let crtFellBack = false;
  let exitCode = null, exitSignal = null, exitAt = null, spawnError = null, finished = false;
  let ps3Prep = null; // the preparing watcher, PS3 sessions only (main/ps3-prep.js)
  const onData = (stream) => (d) => {
    const lines = String(d).split(/\r?\n/).filter(Boolean);
    rec.tail.push(...lines); if (rec.tail.length > 50) rec.tail.splice(0, rec.tail.length - 50);
    sessions.appendLog(id, stream, d);
    // CRT shader rejected by RetroArch: go back to the sharp filter so the next launch is clean.
    if (!crtFellBack && eff.emulator === 'retroarch' && ctx.store && ctx.store.settings && ctx.store.settings.screenFilter === 'crt') {
      try {
        const SF = require('./screen-filter');
        if (SF.shaderFailed(lines)) {
          crtFellBack = true;
          SF.fallbackToSharp(eff.emulator, exe);
          require('./storage').patchSettings({ screenFilter: 'sharp' });
          sessions.appendLog(id, 'sys', 'screen filter: CRT shader was rejected, switched back to sharp');
          try { require('./applog').log('screenfilter.fallback', { emulator: eff.emulator }); } catch { /* logging never breaks */ }
        }
      } catch { /* fallback is best effort */ }
    }
  };
  child.stdout.on('data', onData('out')); child.stderr.on('data', onData('err'));
  // A pipe can break right after a failed start (ENOTCONN/EPIPE on some systems); log it, never throw.
  const pipeErr = (name) => (e) => { try { sessions.appendLog(id, 'sys', name + ' pipe: ' + String(e && e.code || e)); } catch { /* log only */ } };
  child.stdout.on('error', pipeErr('stdout')); child.stderr.on('error', pipeErr('stderr'));
  sessions.appendLog(id, 'sys', 'launch: ' + [exe, ...args].join(' '));
  try { require('./applog').log('launch.start', { system: sys.id, emulator: eff.emulator, core: eff.core || '', mode: alt ? 'alt' : 'normal', retry: launchOpts.rolledBack ? 'after-rollback' : '' }); } catch { /* logging never breaks */ }
  const finish = async () => {
    if (finished) return; finished = true;
    const exitedAfter = ((exitAt || Date.now()) - started) / 1000;
    const quickOk = exitCode === 0 && !spawnError && !rec.stopping && exitedAfter < opts.failWindowSecs;
    // Handoff: 'close' fires only after every holder of our stdio pipes (children included) is done; as a fallback, wait for a same-named process.
    if (!spawnError && !rec.stopping) {
      if (quickOk) await sessions.waitForName(path.basename(exe), { grace: opts.nameGrace });
    }
    const end = Date.now();
    const secs = Math.round((end - started) / 1000);
    const failed = !rec.stopping && (spawnError || (exitCode !== 0 && exitedAfter < opts.failWindowSecs));
    sessions.running.delete(id);
    const m = store.meta[id] || (store.meta[id] = {});
    if (secs >= opts.minSeconds && !failed) m.seconds = (m.seconds || 0) + secs;
    // A launch that failed is not a play: put back the play count and last-played time.
    if (failed) { if (prevPlay.plays === undefined) delete m.plays; else m.plays = prevPlay.plays; if (prevPlay.last === undefined) delete m.last; else m.last = prevPlay.last; }
    sessions.addSession({ id, start: started, end, exitCode, signal: exitSignal, failed: !!failed, stopped: rec.stopping });
    try { require('./handlers/saves-backup').onSessionEnd(); } catch { /* backup is best-effort */ }
    save(); refreshGameMeta(id);
    // A freshly auto-updated core that makes the game die at startup is rolled back to the copy kept
    // before the update (.prev), the exact bad build is remembered so the updater never reinstalls it,
    // and the game is started once more with the old core.
    if (failed && eff.core && !launchOpts.rolledBack) {
      try {
        const rb = require('./handlers/core-update').rollbackAfterFailure(emu.corePath(eff, exe), eff.core, emu.userCoresDir(), { ranFineBefore: (t) => sessions.list({ gameId: id }).some((x) => !x.failed && !x.stopped && Number(x.end) < t) });
        if (rb) {
          try { require('./applog').log('core.rolledback', { core: eff.core }); } catch { /* logging never breaks */ }
          notify('core:rolledback', { core: eff.core });
          sessions.running.delete(id); // free the slot so the retry can reserve it
          const again = module.exports.launch(id, { ...launchOpts, rolledBack: true });
          if (again && again.ok) return;
        }
      } catch { /* a failed rollback falls through to the normal failure report */ }
    }
    // Second self-repair: a game that dies at startup is started once more with safe graphics
    // (lowest quality, sharp filter). The previous per-game entry is kept so one tap restores it.
    // If the safe run also fails, the original entry is put back automatically.
    if (failed && launchOpts.safeGfx) { try { revertSafeGfx(id); notify('game:safe-failed', { id }); } catch { /* best effort */ } }
    if (failed && !launchOpts.safeGfx) {
      try {
        if (applySafeGfx(id, eff.emulator)) {
          try { require('./applog').log('launch.safegfx', { system: sys.id }); } catch { /* logging never breaks */ }
          notify('game:safe-retry', { id });
          sessions.running.delete(id);
          const again = module.exports.launch(id, { ...launchOpts, safeGfx: true });
          if (again && again.ok) return;
          revertSafeGfx(id);
        }
      } catch { /* a failed safe retry falls through to the normal failure report */ }
    }
    if (failed) {
      const tail = rec.tail.slice(-20);
      const reason = sessions.failReason({ code: exitCode, signal: exitSignal, secs: Math.round(exitedAfter), lastLine: tail[tail.length - 1], error: spawnError });
      try { require('./applog').log('launch.crashed', { id, code: exitCode, reason: String(reason || '').slice(0, 200), lastLine: tail.length ? String(tail[tail.length - 1]).slice(0, 200) : '' }); } catch { /* logging never breaks */ }
      notify('game:failed', { id, code: exitCode, reason, tail, lastLine: tail.length ? String(tail[tail.length - 1]).slice(0, 200) : '' });
    }
    try { require('./applog').log('launch.ended', { system: sys.id, secs, code: exitCode, failed: !!failed, stopped: rec.stopping }); } catch { /* logging never breaks */ }
    // PS3 only: remember how long this preparation took, so the preparing screen can say how much time is
    // left next time instead of a number nobody measured (main/ps3-stats.js). Linux has no frame-motion
    // signal yet, so a run is never claimed to have reached a picture: the estimate is worded as the
    // weaker "any finished run" basis, which the stats module labels honestly.
    let ps3PrepEnd = null;
    if (sys.id === 'ps3' && ps3Prep) {
      try { ps3PrepEnd = ps3Prep.stop(); } catch { ps3PrepEnd = null; }
      ps3Prep = null;
    }
    if (sys.id === 'ps3' && !rec.stopping && !failed) {
      // How long the preparation really took, and whether the core ever stopped compiling for it: the
      // watcher measured both, so the next launch can say how much time is left instead of a guess.
      try {
        require('./ps3-stats').record({
          secs: ps3PrepEnd && ps3PrepEnd.prepSecs != null ? ps3PrepEnd.prepSecs : secs,
          picture: !!(ps3PrepEnd && ps3PrepEnd.compiled),
          compiled: !!(ps3PrepEnd && ps3PrepEnd.compiled),
        });
      } catch { /* stats never break a launch */ }
    }
    if (sys.id === 'ps3') {
      try { require('./ps3-stage').end(); } catch { /* the marker is best effort */ }
      // A session that ended on its own and ran long enough is evidence the current rung is not the hang.
      if (!failed && !rec.stopping) { try { require('./ps3-stage').onCleanSession(secs); } catch { /* ladder is best effort */ } }
    }
    // PS3 only: keep what the core said during this session in one file the user can send, and turn the
    // three real failures it can hide (no pad, missing game files, a save that failed) into one line each
    // in the app's language. Best effort: diagnostics never change the outcome of a launch.
    let ps3Say = [];
    if (sys.id === 'ps3') {
      try { require('./ps3-diag').saveRunTails({ secs, code: exitCode, stopped: rec.stopping ? 'yes' : 'no', out: rec.tail.slice(-12) }); } catch { /* best effort */ }
      try {
        const dx = require('./ps3-diagnose');
        const items = dx.analyze(require('./ps3-diag').coreLogTail(400));
        ps3Say = dx.messages(items, 'ar');
        // The same three findings as codes, so the renderer words them itself in the app's language
        // (src/ui/busy.js listens for ps3:diagnosis and shows one line per code).
        notify('ps3:diagnosis', { items: items.filter((i) => !i.logOnly).map((i) => i.code) });
      } catch { ps3Say = []; }
    }
    notify('game:ended', { id, secs, code: exitCode, failed: !!failed, stopped: rec.stopping, error: spawnError || undefined, ps3: ps3Say.length ? ps3Say : undefined });
    const win = ctx.win;
    if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.focus(); }
  };
  child.on('error', (e) => { spawnError = String(e); sessions.appendLog(id, 'sys', 'error: ' + spawnError); finish(); });
  child.on('exit', (code, signal) => { exitCode = code; exitSignal = signal; exitAt = Date.now(); });
  child.on('close', () => { if (exitAt == null) exitAt = Date.now(); finish(); }); // fires once every stdio holder (children too) is done
  child.unref();
  const m = store.meta[id] || (store.meta[id] = {});
  prevPlay.plays = m.plays; prevPlay.last = m.last; // a failed start is undone in finish()
  m.plays = (m.plays || 0) + 1; m.last = started; save(); refreshGameMeta(id);
  if (ctx.win) ctx.win.minimize(); // always: the app gets out of the game's way (no toggle)
  const out = { ok: true, command: [exe, ...args], pid: child.pid };
  // PS3 online: RPCN is on (1.4.4), but play needs his own RPCN account file. Flag it when
  // absent so the UI can show a one-time hint; the app never reads or writes rpcn.yml.
  if (sys.id === 'ps3' && eff.emulator === 'retroarch' && eff.core === 'rpcs3_libretro.dll') {
    try {
      const raSys = require('./lib/emu-bios-wire').raSystemDir(exe);
      out.ps3OnlineHint = !exists(path.join(raSys, 'rpcs3', 'config', 'rpcn.yml'));
    } catch { /* the hint is best effort */ }
    // One log line per PS3 launch: firmware state, the options that decide whether a frame reaches the
    // screen, and where the logs are, so a black screen leaves a trace instead of a guess.
    try { require('./ps3-diag').logEnv({ exe }); } catch { /* logging never breaks a launch */ }
    // While the core compiles, the screen says what is really happening instead of a black window: the
    // module counter the core itself prints, a rate measured from it, and the moment the game begins.
    // Everything it says comes from the log; when the log says nothing it says that, and never a number.
    try {
      const raSys2 = require('./lib/emu-bios-wire').raSystemDir(exe);
      const est = (() => { try { return require('./ps3-stats').estimate(); } catch { return null; } })();
      ps3Prep = require('./ps3-prep').start({
        logFile: path.join(raSys2, 'rpcs3', 'rpcs3_detailed.log'),
        notify: (o) => notify('ps3:prepare', Object.assign({}, o, { system: 'ps3', est: est && o && o.secs != null ? require('./ps3-stats').left(o.secs, est) : null })),
        log: (ev, o) => { try { require('./applog').log(ev, o); } catch { /* log only */ } },
      });
    } catch { ps3Prep = null; }
    // The isolation ladder (main/ps3-stage.js), only when the user turned it on: a leftover marker from
    // the last launch means that session never ended, which names the rung that hung; then the current
    // rung's options are written and a fresh marker goes down before the emulator is handed the game.
    try {
      const ladder = require('./ps3-stage');
      ladder.detectOnStartup();
      ladder.applyStageOptions(exe);
      ladder.begin({ game: path.basename(boot) });
    } catch { /* the ladder never blocks a launch */ }
  }
  return out;
}

// Stop a running game and its whole process tree (taskkill /T on Windows, process group on Linux).
async function stop(id) {
  const rec = typeof id === 'string' ? sessions.running.get(id) : null;
  if (!rec) return { ok: false, error: 'not_running' };
  rec.stopping = true;
  const ok = await sessions.killTree(rec.pid);
  if (process.platform !== 'win32') setTimeout(() => { if (sessions.groupAlive(rec.pid)) sessions.killTree(rec.pid, { force: true }); }, 3000).unref();
  return { ok };
}
function emuHelp(emuId) {
  return new Promise((resolve) => {
    const exe = emulatorPath(emuId);
    if (!exe) return resolve({ ok: false, error: 'emulator_missing' });
    let out = ''; let done = false;
    const fin = (extra) => { if (!done) { done = true; resolve({ ok: true, exe, output: (out + (extra || '')).slice(0, 4000) }); } };
    let c;
    try { c = spawn(exe, ['--help'], { cwd: path.dirname(exe), windowsHide: true }); } catch (e) { return resolve({ ok: false, error: String(e) }); }
    c.stdout.on('data', d => out += d); c.stderr.on('data', d => out += d);
    c.on('error', e => fin(String(e))); c.on('exit', () => fin());
    setTimeout(() => { try { c.kill(); } catch {} fin('\n[timeout]'); }, 6000);
  });
}
function preview(sysId) {
  const sys = SYSTEMS.find(s => s.id === sysId);
  const exe = emulatorPath(sys.emulator) || '(emulator path not set)';
  const g = ctx.games.find(x => x.system === sysId) || { path: '(game file)' };
  return { command: [exe, ...buildArgs(sys, g, exe)] };
}
module.exports = { launch, stop, emuHelp, preview, opts };
