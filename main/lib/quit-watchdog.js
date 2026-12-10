// Quit watchdog (ChatGPT review: "capture the Windows exit hang at process level").
// A hung renderer or a stuck shutdown handler used to leave the app half-closed
// with no evidence. While a quit is in flight we log what is still alive, then
// force the process out after forceMs so the window cannot linger forever.
// storage.flush()/autoBackup() already ran synchronously before this is armed,
// so the forced exit loses nothing but the stuck shutdown itself.
function handleNames() {
  try {
    const hs = process._getActiveHandles ? process._getActiveHandles() : [];
    return hs.map((h) => (h && h.constructor ? h.constructor.name : typeof h)).slice(0, 40);
  } catch { return []; }
}

function arm({ app, applog, sessions, stallMs = 6000, forceMs = 12000, log } = {}) {
  const say = typeof log === 'function'
    ? log
    : (tag, data) => { try { applog.log(tag, data); } catch { /* logging never breaks */ } };
  const dump = (phase) => say('quit.stall', {
    phase,
    handles: handleNames(),
    runningGames: sessions && sessions.running ? sessions.running.size : 0,
  });
  const t1 = setTimeout(() => dump(stallMs + 'ms'), stallMs);
  const t2 = setTimeout(() => {
    dump(forceMs + 'ms');
    say('quit.forced');
    try { app.exit(0); } catch { process.exit(0); }
  }, forceMs);
  if (t1.unref) t1.unref();
  if (t2.unref) t2.unref();
  const disarm = () => { clearTimeout(t1); clearTimeout(t2); };
  try { app.once('will-quit', disarm); } catch { /* tests may pass a bare stub */ }
  return disarm;
}

module.exports = { arm, handleNames };
