// Full-edition emulator pack: the build script places resources/Emulators/bundled-emulators.json
// in the packaged app. A Lite install has no such manifest and is a no-op. ZG_BUNDLE_DIR exists
// only for explicit tests/dev runs; an ordinary source checkout is treated as Lite, so local
// build artifacts can never silently turn a Lite instance into Full.
const fs = require('fs');
const path = require('path');

const NAME = 'bundled-emulators.json';
function baseDir() {
  const override = process.env.ZG_BUNDLE_DIR;
  if (override && fs.existsSync(path.join(override, NAME))) return override;
  const packaged = process.resourcesPath && path.join(process.resourcesPath, 'Emulators');
  if (packaged && fs.existsSync(path.join(packaged, NAME))) return packaged;
  return null;
}
function manifest() {
  const dir = baseDir();
  if (!dir) return { edition: 'lite', emulators: [] };
  try { return JSON.parse(fs.readFileSync(path.join(dir, NAME), 'utf8')); }
  catch { return { edition: 'lite', emulators: [] }; }
}
function isFull() { return manifest().edition === 'full'; }
// Point settings at the shipped executables so the library never shows a bundled emulator as missing.
// Anything the user already configured (or downloaded himself) always wins. Any manifest with
// emulators seeds them: the Full edition ships several; the standard Portable edition (v1.0.4+)
// ships only the trimmed RetroArch.
function seed(settings) {
  const m = manifest();
  if (!m.emulators || !m.emulators.length) return [];
  const out = [];
  const root = baseDir();
  for (const e of m.emulators) {
    if (!e || typeof e.id !== 'string' || typeof e.path !== 'string') continue;
    const exe = path.join(root, e.path);
    if (!fs.existsSync(exe)) continue;
    const cur = ((settings.emulators || {})[e.id] || {}).path;
    if (cur && fs.existsSync(cur)) continue;
    settings.emulators = settings.emulators || {};
    settings.emulators[e.id] = { ...(settings.emulators[e.id] || {}), path: exe };
    out.push(e.id);
  }
  return out;
}
// A bundled emulator that cannot write next to its exe (e.g. the app was installed under
// C:\Program Files, where only admins may write) gets mirrored into <userData>/Emulators/<folder>
// on first launch: silent, one-time per emulator, and the saved path is repointed so later
// launches skip the probe. The bundled originals stay untouched as a repair source.
// opts: { userDataDir, patchSettings, writable(dir) } - injected by tests; returns the exe to launch.
function testWritable(dir) {
  try { const f = path.join(dir, '.zg-wtest-' + process.pid); fs.writeFileSync(f, ''); fs.unlinkSync(f); return true; } catch { return false; }
}
function ensureRunnable(id, settings, opts = {}) {
  const root = baseDir(); const userData = opts.userDataDir;
  if (!root || !userData) return null;
  const entry = (manifest().emulators || []).find((e) => e && e.id === id);
  if (!entry || typeof entry.path !== 'string') return null;
  const exe = path.join(root, entry.path);
  if (!fs.existsSync(exe)) return null;
  const mirrorRoot = path.join(userData, 'Emulators');
  const cur = ((settings.emulators || {})[id] || {}).path;
  if (cur && fs.existsSync(cur)) {
    if (cur.startsWith(mirrorRoot + path.sep)) return cur; // mirrored earlier: keep
    if (!cur.startsWith(root + path.sep)) return null; // the user's own install: never touch
  }
  const writable = opts.writable || testWritable;
  if (writable(path.dirname(exe))) return exe; // per-user install: run the bundled copy in place
  const folder = entry.path.split('/')[0];
  const src = path.join(root, folder);
  const dest = path.join(mirrorRoot, folder);
  const destExe = path.join(dest, entry.path.slice(folder.length + 1));
  try {
    if (!fs.existsSync(destExe)) {
      const stage = dest + '.new';
      fs.rmSync(stage, { recursive: true, force: true });
      fs.mkdirSync(mirrorRoot, { recursive: true });
      fs.cpSync(src, stage, { recursive: true });
      fs.rmSync(dest, { recursive: true, force: true }); // a partial earlier mirror never ran from here
      fs.renameSync(stage, dest);
    }
    if (!fs.existsSync(destExe)) return exe;
    settings.emulators = settings.emulators || {};
    settings.emulators[id] = { ...(settings.emulators[id] || {}), path: destExe };
    if (opts.patchSettings) opts.patchSettings({ emulators: { [id]: { path: destExe } } });
    return destExe;
  } catch { return exe; } // mirror failed (disk, AV): try the bundled copy as before
}
// Read-only mirror lookup (preflight/status checks): the mirrored exe if it already exists,
// else null. Never copies or probes writability; ensureRunnable owns the mutating path.
function mirrorExeFor(id, opts = {}) {
  const root = baseDir(); const userData = opts.userDataDir;
  if (!root || !userData) return null;
  const entry = (manifest().emulators || []).find((e) => e && e.id === id);
  if (!entry || typeof entry.path !== 'string') return null;
  const folder = entry.path.split('/')[0];
  const destExe = path.join(userData, 'Emulators', folder, entry.path.slice(folder.length + 1));
  return fs.existsSync(destExe) ? destExe : null;
}
module.exports = { manifest, baseDir, isFull, seed, ensureRunnable, mirrorExeFor, NAME };
