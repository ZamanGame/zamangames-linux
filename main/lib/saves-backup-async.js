// One save backup on a worker thread.
// The copy can be gigabytes: RetroArch keeps every save state next to the exe, and the backup
// snapshots the whole saves+states tree. That copy used to run synchronously inside the game-exit
// handler, before the window was even told the game had ended, so a big folder froze the UI process
// (Windows: "not responding", the taskbar click does nothing). Nothing in this module may block the
// caller: the work is handed to a worker and the promise settles when the worker reports.
const path = require('path');
const { Worker } = require('worker_threads');
const SB = require('../saves-backup');

// Systems whose battery save sits next to the ROM (main/saves-backup.js ROM_SAVE_EXTS). Only these
// games are sent to the worker, so a big library never becomes a big message.
const SIDE_SAVE_SYSTEMS = new Set(['ds', 'gba']);
const EMU_IDS = ['duckstation', 'pcsx2', 'ppsspp', 'rpcs3', 'eden', 'retroarch'];

// A function cannot cross into a worker: resolve the emulator paths here, as plain strings.
function payload(opts = {}) {
  const paths = {};
  const fn = typeof opts.emulatorPath === 'function' ? opts.emulatorPath : null;
  for (const id of Array.isArray(opts.emus) ? opts.emus : EMU_IDS) {
    try { const p = fn ? fn(id) : null; if (p) paths[id] = String(p); } catch { /* no path for this emulator */ }
  }
  const games = Array.isArray(opts.games)
    ? opts.games.filter((g) => g && SIDE_SAVE_SYSTEMS.has(g.system) && typeof g.path === 'string').map((g) => ({ system: g.system, path: g.path }))
    : [];
  return { opts: { ...opts, emulatorPath: undefined, games }, paths };
}

const WORKER_SRC = `
const { parentPort, workerData } = require('worker_threads');
try {
  const SB = require(workerData.module);
  const paths = workerData.paths || {};
  const opts = Object.assign({}, workerData.opts, { emulatorPath: (id) => paths[id] || null });
  parentPort.postMessage({ ok: true, result: SB.backup(opts) });
} catch (e) {
  parentPort.postMessage({ ok: false, error: String((e && e.message) || e) });
}
`;

// Last resort when a worker cannot start at all (an environment without worker support): run the
// same copy on this thread, but only after the caller has finished and the window has come back.
function fallback(o, paths, delayMs) {
  return new Promise((resolve) => {
    setTimeout(() => {
      try { resolve(SB.backup({ ...o, emulatorPath: (id) => paths[id] || null })); }
      catch (e) { resolve({ ok: false, error: 'failed', detail: String((e && e.message) || e) }); }
    }, delayMs);
  });
}

let inFlight = null;

// backupAsync(opts) -> Promise<result of saves-backup.backup>. Never rejects.
function backupAsync(opts = {}, { fallbackDelayMs = 1500 } = {}) {
  if (inFlight) return Promise.resolve({ ok: true, skipped: 'busy' });
  const { opts: o, paths } = payload(opts);
  const modulePath = path.join(__dirname, '..', 'saves-backup.js');
  inFlight = new Promise((resolve) => {
    let done = false;
    let w = null;
    const finish = (r) => { if (done) return; done = true; inFlight = null; resolve(r || { ok: false, error: 'failed' }); };
    const onFail = (why) => { fallback(o, paths, fallbackDelayMs).then((r) => finish({ ...r, worker: why })); };
    try {
      w = new Worker(WORKER_SRC, { eval: true, workerData: { module: modulePath, opts: o, paths } });
    } catch (e) {
      onFail('unavailable:' + String((e && e.code) || e));
      return;
    }
    w.once('message', (m) => {
      try { w.terminate(); } catch { /* already gone */ }
      if (m && m.ok) return finish(m.result);
      onFail('error:' + String((m && m.error) || ''));
    });
    w.once('error', (e) => onFail('error:' + String((e && e.code) || e)));
    w.once('exit', (code) => { if (!done) onFail('exit:' + code); });
  });
  return inFlight;
}

const isBusy = () => !!inFlight;

module.exports = { backupAsync, isBusy, payload };
