// PS3 preparation watcher.
//
// The owner's screenshot of 2026-12-06 settled what the black screen was: RPCS3 was compiling PPU
// modules ("Compiling PPU Modules... file 75 of 75, module 136 of 274 (5m remaining)"). Not firmware,
// not an encrypted disc, not a crash. The emulator was working the whole time and the app was blind,
// so the user saw a black window and waited for something that looked broken.
//
// This watcher reads the core's own log (and the emulator's stdout) while a PS3 session has not
// presented a frame yet, and tells the UI what is happening: the timer, the real module counter as a
// percentage, and - once ten modules have gone by and there is something to measure - a remaining-time
// estimate that ticks down every second. Before that it says "getting ready" and never invents a
// number. It never kills or shortens a session: the session is left alone until the core presents a
// frame or the game window goes away.
//
// It also decides the moment the game itself begins (reveal): the compile lines stop for a while, or
// nothing was ever written and the wait is clearly not a compile. Until then the launcher keeps our
// own window in front and the emulator's window out of sight (owner's rule, 2026-12-06: during
// preparation our window is the only one visible, the emulator takes over fullscreen when the game
// starts, never both at once).
const fs = require('fs');

const POLL_MS = 2500;         // how often the log is read
const HEARTBEAT_MS = 1000;    // how often the countdown is refreshed between reads
const WAIT_AFTER_MS = 12000;  // no frame and no compile line after this: still say "getting ready"
const REPEAT_MS = 5000;       // repeat an unchanged state at most this often
const RATE_MIN_MODULES = 10;  // modules needed before a rate is worth showing (owner's rule)
const QUIET_MS = 25000;       // compile progress stopped this long: the game itself is starting
// No reveal this long after the last install line. It used to be five minutes, which kept the prep
// screen up long after the writes had stopped (owner 2026-12-07: the prep screen must not outlive its
// reason). The hold exists so a session is not cut inside a write; a minute past the last write is enough.
const INSTALL_HOLD_MS = 60000;
// Owner 2026-12-07: the prep screen covers the gap until the game is up, nothing more, and it must not
// outlive its reason. Twenty seconds of a live log with no compile line is a stuck or already-running
// core, not a compile: the emulator's own window comes up so he can see what it says.
const REVEAL_CAP_MS = 18000;
// With no readable log we cannot tell a compile from a stuck emulator, so this is the backstop for the
// blind case. It was 30 s and that is exactly what put him in front of a frozen window: his 2026-12-08
// log shows the cap firing at 30 s with compiled=false while the picture was still static (fps=0.3, 3
// distinct frames in 6 s). The draw check (main/launcher.js) now looks for a moving picture for the same
// two minutes and reveals the moment it sees one, so the cap only decides when to give up on the check.
const LONG_CAP_MS = 120000;
const SAMPLES_MAX = 60;
// PS2 (pcsx2_libretro / play_libretro) has no PPU compile to watch: the core opens the game in a few
// seconds and the only question is whether the picture has started. So the PS2 profile keys off log
// activity alone - the core writing anything means it is working, and a log that stops growing after it
// has grown means the game is up - with short caps instead of the ten-minute PS3 blind cap. Revealing a
// couple of seconds early only shows the core's own boot screen; revealing late leaves him on a banner
// while the game runs behind it, which is the thing this whole pipeline exists to prevent.
const PS2_QUIET_MS = 4000;    // log grew, then stopped this long: the game itself has started
const PS2_CAP_MS = 12000;     // nothing to read at all: hand the screen to the emulator anyway
const PS2_BLIND_CAP_MS = 20000; // no log file ever grew: same, but give a cold start more room

const COMPILE_RE = /compiling\s+(?:ppu|spu)|compil(?:e|ing)\s+modules?|ppu\s+modules?/i;
// The game itself is running the moment RPCS3 starts executing its own PPU threads: the compile phase
// is over and the picture is either there or one frame away. His 2026-12-07 core log is full of these
// lines ("{PPU[0x1000019] Thread (WORKER THREAD) ...}") while the prep screen was still covering it.
const STARTED_RE = /\{PPU\[0x[0-9a-f]+\]\s*Thread\b/i;
// WWE 2K17 installs game data into the emulated HDD on the first boot and writes it from a GameData
// thread. A session that ends inside that write is what leaves "Game data is corrupt" on the next run
// (RPCS3 issue #5184: "After installing the game data, it goes after correctly. But when loading it for
// the second time, it shows the message 'Game data is corrupt'. Only removing the folder
// /dev_hdd0/game/<TITLEID> helps"), and the same thread is visible in his own log
// ("{PPU} Thread (GameData(HDD))"). While it is writing, the app says so and never treats the session
// as finished.
const INSTALL_RE = /GameData\(HDD\)|installing\s+(?:game\s+)?data|Installing\s+data\b|cellFsWrite[^\n]*\/dev_hdd0\/game\//i;
const PROGRESS_RE = /(\d+)\s*(?:\/|of)\s*(\d+)/i;

function tailText(file, bytes = 16384) {
  if (!file) return '';
  try {
    const s = fs.statSync(file);
    if (!s.size) return '';
    const len = Math.min(bytes, s.size);
    const fd = fs.openSync(file, 'r');
    const buf = Buffer.alloc(len);
    try { fs.readSync(fd, buf, 0, len, s.size - len); } finally { fs.closeSync(fd); }
    return buf.toString('utf8');
  } catch { return ''; }
}

// The last "X of Y" pair on the line: the core writes "file 75 of 75, module 136 of 274", and the
// module count is the finer granularity. Returns null when the numbers are not there, which is a
// normal case (the core does not always log them) and never a reason to show nothing.
function parseProgress(text) {
  const line = String(text || '').split(/\r?\n/).filter((l) => COMPILE_RE.test(l)).slice(-1)[0] || '';
  const all = [...line.matchAll(new RegExp(PROGRESS_RE.source, 'gi'))];
  if (!all.length) return null;
  const m = all[all.length - 1];
  const done = Number(m[1]), total = Number(m[2]);
  if (!(total > 0) || done > total) return null;
  return { done, total, pct: Math.round((done / total) * 100) };
}

// Modules per second and the seconds left, measured between the newest sample and the oldest sample
// that is at least RATE_MIN_MODULES behind it. Returns null until that much movement has been seen,
// so the first few modules show no estimate instead of a wild one.
function rateFrom(samples) {
  if (!Array.isArray(samples) || samples.length < 2) return null;
  const last = samples[samples.length - 1];
  let first = null;
  for (const s of samples) {
    if (last.done - s.done >= RATE_MIN_MODULES) { first = s; break; }
  }
  if (!first) return null;
  const dt = (last.t - first.t) / 1000;
  const dd = last.done - first.done;
  if (!(dt > 0) || !(dd > 0)) return null;
  const perSec = dd / dt;
  const left = Math.max(0, last.total - last.done);
  return { perSec: Math.round(perSec * 100) / 100, etaSecs: Math.round(left / perSec) };
}

// start(): returns { stop(), state(), revealState() }.
// opts: logFile, tailText(), notify(o), log(ev, o), onReveal(o), now(), pollMs
function start(opts = {}) {
  const notify = typeof opts.notify === 'function' ? opts.notify : () => {};
  const log = typeof opts.log === 'function' ? opts.log : () => {};
  const onReveal = typeof opts.onReveal === 'function' ? opts.onReveal : () => {};
  const now = typeof opts.now === 'function' ? opts.now : () => Date.now();
  const started = now();
  const profile = opts.profile === 'ps2' ? 'ps2' : 'ps3';
  const tag = profile === 'ps2' ? 'ps2' : 'ps3';
  const quietMs = profile === 'ps2' ? PS2_QUIET_MS : QUIET_MS;
  const capMs = profile === 'ps2' ? PS2_CAP_MS : REVEAL_CAP_MS;
  const blindCapMs = profile === 'ps2' ? PS2_BLIND_CAP_MS : LONG_CAP_MS;
  let lastGrowAt = 0, seenActivity = false;
  let stopped = false, seenCompile = false, loggedLine = false, loggedRate = false, revealed = false;
  // Every candidate log a core can write, and their size at session start: a file that never grows means
  // the core is not logging at all, and then the log cannot tell us anything.
  const logFiles = (Array.isArray(opts.logFiles) ? opts.logFiles : [opts.logFile]).filter(Boolean);
  const sizes0 = logFiles.map((f) => { try { return fs.statSync(f).size; } catch { return -1; } });
  // Per-poll sizes for the PS2 profile (see the PS2 branch in tick()).
  const lastSizes = sizes0.slice();
  let blind = false, loggedBlind = false;
  let lastKey = '', lastAt = 0, lastCompileAt = 0, revealedAt = null, revealReason = '', lastCompileLine = '';
  let samples = [];
  let progress = null, rate = null;
  let installing = false, lastInstallLine = '', lastInstallAt = 0;

  const secsNow = () => Math.round((now() - started) / 1000);

  const emit = (o, key, force) => {
    const t = now();
    if (!force && key === lastKey && t - lastAt < REPEAT_MS) return;
    lastKey = key; lastAt = t;
    notify(o);
  };

  const reveal = (reason) => {
    if (revealed) return;
    revealed = true; revealedAt = now(); revealReason = reason;
    const o = { reason, at: secsNow(), compiled: seenCompile, pct: progress ? progress.pct : null };
    log(tag + '.reveal', o);
    try { onReveal(o); } catch { /* the caller's window handling is best effort */ }
  };

  // Only what the core wrote AFTER this session started can say anything about this session: the log
  // files survive between runs, and a stale "PPU thread" line from the last game would reveal the window
  // before the compile even began (the black-screen report of 2026-12-06).
  const newText = () => {
    let out = '';
    logFiles.forEach((f, i) => {
      try {
        const size = fs.statSync(f).size;
        const from = Math.max(0, sizes0[i] || 0);
        if (size <= from) return;
        const len = Math.min(size - from, 131072);
        const buf = Buffer.alloc(len);
        const fd = fs.openSync(f, 'r');
        try { fs.readSync(fd, buf, 0, len, size - len); } finally { fs.closeSync(fd); }
        out += '\n' + buf.toString('latin1');
      } catch { /* unreadable file: no marker from it */ }
    });
    return out;
  };

  const tick = () => {
    if (stopped) return;
    const t = now();
    const extra = typeof opts.tailText === 'function' ? String(opts.tailText() || '') : '';
    const text = logFiles.map((f) => tailText(f)).join('\n') + '\n' + extra;
    // PS2: the only signal is whether the core is writing. A growing log is work in progress; a log
    // that stopped growing after it grew is the game running. Nothing is parsed out of it, so no
    // number is ever invented for a PS2 session.
    if (profile === 'ps2') {
      // Growth is measured against the previous poll, not against the session start: a log that wrote
      // once and then went quiet is the game running, and comparing with the start would read that one
      // write as activity forever.
      const grew = logFiles.some((f, i) => {
        let size = -1; try { size = fs.statSync(f).size; } catch { size = -1; }
        const was = lastSizes[i];
        if (size > Math.max(0, was == null ? sizes0[i] : was)) { lastSizes[i] = size; return true; }
        if (size >= 0) lastSizes[i] = size;
        return false;
      }) || extra.length > 0;
      if (grew) { seenActivity = true; lastGrowAt = t; }
      if (seenActivity && lastGrowAt && t - lastGrowAt >= quietMs) reveal('activity-quiet');
      else if (!seenActivity && t - started >= blindCapMs) reveal('no-signal-blind');
      else if (t - started >= capMs) reveal('no-signal');
      if (revealed) return;
      emit({ waiting: true, secs: secsNow(), system: 'ps2', blind: !seenActivity }, 'w' + Math.floor(secsNow() / 5));
      return;
    }
    // The game's own PPU threads are executing: the compile phase is over and the picture is there or
    // one frame away, so the prep screen has no reason left to cover the emulator (owner 2026-12-07:
    // reveal the moment the emulator is drawing, do not wait out a timer).
    // A PPU thread line is not proof the game has started: the game-data install runs in its own PPU
    // thread ("Thread (GameData(HDD))"), and revealing there would end the prep screen inside a write
    // that must not be interrupted. The install branch below owns that case.
    const fresh = newText();
    if (STARTED_RE.test(fresh) && !INSTALL_RE.test(fresh)) { reveal('started'); return; }
    if (COMPILE_RE.test(text)) {
      seenCompile = true;
      // Only a *new* compile line counts as progress. The tail keeps old lines for a while, so a stale
      // line would otherwise look like activity forever and the reveal would never fire.
      const line = String((text.split(/\r?\n/).filter((l) => COMPILE_RE.test(l)).slice(-1)[0] || '')).trim();
      if (line !== lastCompileLine) { lastCompileLine = line; lastCompileAt = t; }
      if (!loggedLine) {
        loggedLine = true;
        log(tag + '.compile', { line: line.slice(0, 200), at: secsNow() });
      }
      const p = parseProgress(text);
      if (p && (!progress || p.done !== progress.done || p.total !== progress.total)) {
        progress = p;
        samples.push({ t, done: p.done, total: p.total });
        if (samples.length > SAMPLES_MAX) samples = samples.slice(-SAMPLES_MAX);
        const r = rateFrom(samples);
        if (r) {
          rate = r;
          if (!loggedRate) { loggedRate = true; log(tag + '.compile.rate', { perSec: r.perSec, etaSecs: r.etaSecs, done: p.done, total: p.total, at: secsNow() }); }
        }
      }
    }
    // Game data being written right now: say it, and never call the game started while it runs.
    const installLine = String((text.split(/\r?\n/).filter((l) => INSTALL_RE.test(l)).slice(-1)[0] || '')).trim();
    if (installLine && installLine !== lastInstallLine) {
      lastInstallLine = installLine;
      lastInstallAt = t;
      if (!installing) { installing = true; log(tag + '.install', { line: installLine.slice(0, 200), at: secsNow() }); }
    }
    // Once the game has written its own data, the prep screen stays up for a long while after the last
    // install line: ending the session inside that write is what leaves the data corrupt on the next
    // boot, so the emulator window is not brought forward and nothing is declared "started" in there.
    if (installing && t - lastInstallAt < INSTALL_HOLD_MS) {
      emit({ installing: true, secs: secsNow() }, 'i' + Math.floor(secsNow() / 10));
      return;
    }
    // Can we see the core at all? RPCS3 writes its own log only when its logging is on, and the compile
    // text he saw on screen never reached our log on 2026-12-06 (compiled=no, prepSecs=n/a). If no
    // candidate file exists or grew in the first ten seconds and no compile line ever appeared, the
    // watcher is blind: it must not give up early and uncover a window that is still compiling.
    if (!seenCompile && !blind && t - started >= 10000) {
      const grew = logFiles.some((f, i) => { try { return fs.statSync(f).size > Math.max(0, sizes0[i]); } catch { return false; } });
      if (!grew) {
        blind = true;
        if (!loggedBlind) { loggedBlind = true; log(tag + '.prep_blind', { files: logFiles.length, sizes: sizes0.join(','), names: logFiles.map((f) => String(f).split(/[\\/]/).pop()).join(','), at: secsNow() }); }
      }
    }
    // The game begins when the core stops writing compile lines. A core that writes nothing at all is
    // not a compile, and hiding its window forever would leave the user with nothing to look at - but
    // with no log to read at all, "nothing written" is not evidence of anything, so the cap is long and
    // the prep screen offers the manual way out.
    if (seenCompile && lastCompileAt && t - lastCompileAt >= QUIET_MS) reveal('compiled');
    else if (!seenCompile && t - started >= (blind ? LONG_CAP_MS : REVEAL_CAP_MS)) reveal(blind ? 'no-signal-blind' : 'no-signal');
    if (revealed) return;
    if (seenCompile) {
      // The current step, in the core's own numbers ("136 / 274"), so the screen can say where it is
      // instead of only how far along (owner 2026-12-06: a real bar plus a step line).
      const step = progress ? progress.done + ' / ' + progress.total : '';
      emit({ compiling: true, secs: secsNow(), progress, eta: rate ? rate.etaSecs : null, step, moduleDone: progress ? progress.done : null, moduleTotal: progress ? progress.total : null }, 'c' + (progress ? progress.pct : 'x'));
      return;
    }
    if (secsNow() * 1000 >= WAIT_AFTER_MS) emit({ waiting: true, secs: secsNow(), blind }, 'w' + Math.floor(secsNow() / 15));
  };

  // Between log reads the countdown keeps moving: one second off the estimate per second elapsed,
  // without pretending the percentage moved. Nothing is sent once the game has begun.
  const beat = () => {
    if (stopped || revealed || !seenCompile || !rate) return;
    const t = now();
    const since = progress ? Math.max(0, (t - samples[samples.length - 1].t) / 1000) : 0;
    const eta = Math.max(1, Math.round(rate.etaSecs - since));
    emit({ compiling: true, secs: secsNow(), progress, eta, step: progress ? progress.done + ' / ' + progress.total : '', moduleDone: progress ? progress.done : null, moduleTotal: progress ? progress.total : null }, 'e' + eta, true);
  };

  const timer = setInterval(tick, opts.pollMs || POLL_MS);
  if (timer.unref) timer.unref();
  const beatTimer = setInterval(beat, HEARTBEAT_MS);
  if (beatTimer.unref) beatTimer.unref();
  tick();

  return {
    stop() {
      stopped = true;
      clearInterval(timer); clearInterval(beatTimer);
      return { secs: secsNow(), compiled: seenCompile, installing, installAt: lastInstallAt ? Math.round((lastInstallAt - started) / 1000) : null, prepSecs: revealedAt ? Math.round((revealedAt - started) / 1000) : null, revealReason };
    },
    state() { return { compiled: seenCompile, secs: secsNow(), revealed, pct: progress ? progress.pct : null, eta: rate ? rate.etaSecs : null }; },
    revealState() { return { revealed, reason: revealReason, at: revealedAt ? Math.round((revealedAt - started) / 1000) : null }; },
    // Test seam: run one poll or one heartbeat without waiting for the timers.
    _tick: tick, _beat: beat,
  };
}

module.exports = { start, parseProgress, rateFrom, tailText, COMPILE_RE, INSTALL_RE, INSTALL_HOLD_MS, POLL_MS, RATE_MIN_MODULES, QUIET_MS, REVEAL_CAP_MS, LONG_CAP_MS, PS2_QUIET_MS, PS2_CAP_MS, PS2_BLIND_CAP_MS };
