// Safe quit while a game is running.
//
// Closing the app used to quit straight away, which on Linux leaves the emulator running with nothing
// left to stop it - an orphan process the user has to hunt down. Killing it outright is worse: the
// emulator writes saves and its cache on the way out. So a quit with a live session stops every running
// game the same way the stop button does (close first, hard kill only after the writes), then quits.
// A watchdog timer keeps a stuck stop from holding the app open forever.
function guardQuit({ app, sessions, stop, log, forceMs = 15000 } = {}) {
  let done = false;
  const say = (ev, data) => { try { if (typeof log === 'function') log(ev, data); } catch { /* log only */ } };
  app.on('before-quit', (e) => {
    if (done) return;
    const ids = sessions && sessions.running ? [...sessions.running.keys()] : [];
    if (!ids.length) { done = true; return; }
    done = true;
    try { e.preventDefault(); } catch { /* a stub app may not pass an event */ }
    say('quit.stopping_games', { count: ids.length });
    const all = Promise.all(ids.map((id) => Promise.resolve()
      .then(() => stop(id))
      .then((r) => { say('quit.game_stopped', { id, ok: !!(r && r.ok) }); return r; })
      .catch((err) => { say('quit.game_stop_failed', { id, why: String((err && err.message) || err).slice(0, 120) }); return { ok: false }; })));
    const timer = setTimeout(() => { say('quit.stop_timeout', { forceMs }); try { app.quit(); } catch { /* gone */ } }, forceMs);
    if (timer.unref) timer.unref();
    all.finally(() => { clearTimeout(timer); try { app.quit(); } catch { /* gone */ } });
  });
  return { isGuarded: () => done };
}

module.exports = { guardQuit };
