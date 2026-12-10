// The --check-updates run for Linux: no window, one API call, then the app is opened so the user sees
// the update notice it already has. Offline or a failed call exits quietly in well under three
// seconds; nothing is downloaded and nothing is written except a log line and the remembered version.
// Owner 2026-12-08 (Windows): the update toast is gone for good, the update window is the only surface,
// and the fifteen minute cadence must not reopen the app for a release it already announced.
const CHECK_TIMEOUT_MS = 5000; // a short ceiling, so no network means no wait

// Under an AppImage process.execPath is the binary inside the mounted image; the .AppImage file itself
// is the thing to start again, so it is preferred when the runtime tells us where it is.
function exePath() {
  return process.env.APPIMAGE || process.execPath;
}

function openApp(o) {
  const { spawn } = require('child_process');
  const exe = o.exe || exePath();
  const child = spawn(exe, [], { detached: true, stdio: 'ignore' });
  if (child && child.unref) child.unref();
}

function toldPath(app) {
  try { return require('path').join(app.getPath('userData'), 'update-notified.json'); } catch { return null; }
}
function toldGet(o) {
  if (o.store) { try { return String(o.store.get() || ''); } catch { return ''; } }
  const f = toldPath(o.app); if (!f) return '';
  try { return String(JSON.parse(require('fs').readFileSync(f, 'utf8')).version || ''); } catch { return ''; }
}
function toldSet(o, v) {
  if (o.store) { try { o.store.set(v); } catch { /* best effort */ } return; }
  const f = toldPath(o.app); if (!f) return;
  try {
    require('fs').mkdirSync(require('path').dirname(f), { recursive: true });
    require('fs').writeFileSync(f, JSON.stringify({ version: String(v), at: new Date().toISOString() }));
  } catch { /* best effort */ }
}

async function run(o = {}) {
  const uc = o.uc || require('./update-check');
  const current = o.current || (o.app && o.app.getVersion ? o.app.getVersion() : '0.0.0');
  const product = o.product || (process.platform === 'linux' ? 'linux' : 'windows');
  const log = o.log || (() => {});
  let r;
  try { r = await uc.check(current, { product, force: true, timeoutMs: o.timeoutMs || CHECK_TIMEOUT_MS }); }
  catch (e) { r = { ok: false, error: 'threw:' + String((e && e.message) || e) }; }
  if (!r || !r.ok || !r.update) {
    log('bg-check', { opened: false, reason: (r && r.error) || 'no_update', latest: (r && r.latest) || '', current });
    return { ok: true, opened: false, reason: (r && r.error) || 'no_update' };
  }
  const told = toldGet(o);
  if (told && told === String(r.latest)) {
    log('bg-check', { opened: false, reason: 'already_told', latest: r.latest, current });
    return { ok: true, opened: false, reason: 'already_told', latest: r.latest };
  }
  toldSet(o, r.latest);
  let opened = true;
  try { (o.openApp || (() => openApp(o)))(); } catch { opened = false; }
  log('bg-check', { opened, latest: r.latest, current });
  return { ok: true, opened, latest: r.latest };
}

module.exports = { run, CHECK_TIMEOUT_MS, exePath };
