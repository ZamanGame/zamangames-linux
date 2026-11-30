// Opt-in download of free, legally redistributable homebrew listed in the bundled manifest (src/data/platforms.json).
// Rules: needs settings.freeGamesOptIn === true; the renderer sends only an item id (never a URL); https only to an
// allowlisted host; size is capped; SHA-256 must match the manifest or nothing is installed.
const fs = require('fs'); const os = require('os'); const path = require('path'); const { createHash } = require('crypto');
const pack = require('../../src/lib/emulatorPack.cjs'); const { extractZip } = require('../../src/lib/zipExtract.cjs');
const ctx = require('../ctx');
const FROM_PACK = { sega: 'genesis' };
const HOSTS = [/^github\.com$/, /^objects\.githubusercontent\.com$/, /^release-assets\.githubusercontent\.com$/, /^raw\.githubusercontent\.com$/, /^archive\.org$/, /(^|\.)us\.archive\.org$/, /(^|\.)archive\.org$/];
const hostOk = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && HOSTS.some((r) => r.test(x.hostname)); } catch { return false; } };
const sha256 = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const safeName = (s) => String(s).replace(/[^A-Za-z0-9._-]/g, '_');

function findItem(itemId) {
  for (const p of pack.getPlatforms()) {
    for (const it of (p.homebrew || [])) if (it.id === itemId) return { platform: p, item: it };
    const of = p.bios && p.bios.openFallback;
    if (of && of.id === itemId) return { platform: p, item: of, isBios: true };
  }
  return null;
}
async function download(url, dest, maxBytes) {
  let cur = url;
  for (let hop = 0; hop < 5; hop++) {
    if (!hostOk(cur)) throw new Error('blocked_host');
    const res = await fetch(cur, { redirect: 'manual' });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) { cur = new URL(res.headers.get('location'), cur).toString(); continue; }
    if (!res.ok) throw new Error('http_' + res.status);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > maxBytes) throw new Error('too_big');
    fs.writeFileSync(dest, buf); return;
  }
  throw new Error('too_many_redirects');
}
async function installItem(itemId, deps = {}, opts = {}) {
  const s = (ctx.store && ctx.store.settings) || {};
  if (opts.requireOptIn !== false && !s.freeGamesOptIn) return { ok: false, error: 'not_opted_in' };
  const f = findItem(itemId); if (!f) return { ok: false, error: 'unknown_item' };
  const { platform, item, isBios } = f; const dl = item.download; const sysId = FROM_PACK[platform.id] || platform.id;
  if (!dl || !dl.url) return { ok: false, error: 'no_download' };
  // An open BIOS replacement (dl.extractTo 'BIOS/<sys>') lands in the system's BIOS folder, not with the games.
  const baseDir = isBios
    ? ((s.systems && s.systems[sysId] && s.systems[sysId].biosDir) || (opts.dirFor && opts.dirFor(sysId)))
    : (s.systems && s.systems[sysId] && s.systems[sysId].romsDir);
  if (!baseDir) return { ok: false, error: isBios ? 'no_bios_folder' : 'no_games_folder' };
  const destDir = isBios ? baseDir : path.join(baseDir, safeName(item.id));
  const finalFile = path.join(destDir, safeName(dl.mainFile || dl.fileName));
  if (fs.existsSync(finalFile)) return { ok: true, already: true, dir: destDir };
  const tmp = path.join(os.tmpdir(), 'zamanhb-' + safeName(item.id) + (dl.type === 'zip' ? '.zip' : path.extname(dl.fileName)));
  try {
    await (deps.download || download)(dl.url, tmp, Math.ceil((dl.sizeBytes || 0) * 1.1) + 1024);
    if (sha256(tmp) !== dl.sha256) { fs.unlinkSync(tmp); return { ok: false, error: 'sha_mismatch' }; }
    if (dl.type === 'zip') extractZip(tmp, destDir); else { fs.mkdirSync(destDir, { recursive: true }); fs.copyFileSync(tmp, finalFile); }
    fs.unlinkSync(tmp);
    return { ok: true, dir: destDir };
  } catch (e) { try { fs.unlinkSync(tmp); } catch {} return { ok: false, error: String(e && e.message || e) }; }
}
const install = (itemId, deps = {}) => installItem(itemId, deps, { requireOptIn: true });

// OpenBIOS is MIT-licensed and verified in the manifest, so the PS1 BIOS page can offer it as a
// standalone, explicit one-click install. It does NOT opt the user into homebrew games: every
// game download still requires freeGamesOptIn. The id is hard-coded here so this channel can
// never be used to download a copyrighted BIOS or a game.
const OPEN_BIOS_ID = 'openbios-ps1';
async function installOpenBios(deps = {}) {
  const f = findItem(OPEN_BIOS_ID);
  if (!f || !f.isBios) return { ok: false, error: 'unknown_item' };
  return installItem(OPEN_BIOS_ID, deps, { requireOptIn: false, dirFor: deps.dirFor });
}

exports.install = install; exports.installOpenBios = installOpenBios; exports.hostOk = hostOk;
exports.register = (ipcMain) => {
  ipcMain.handle('zg:homebrew-install', (_e, id) => (typeof id === 'string' && /^[a-z0-9-]{2,40}$/.test(id) ? install(id) : { ok: false, error: 'bad_id' }));
  ipcMain.handle('zg:openbios-install', () => {
    // Same fallback as the BIOS board: the configured folder, or <userData>/BIOS/ps1.
    const dirFor = (sys) => {
      const s = (ctx.store && ctx.store.settings) || {};
      const cur = ((s.systems || {})[sys] || {}).biosDir;
      if (cur) return cur;
      try { return path.join(require('electron').app.getPath('userData'), 'BIOS', sys); } catch { return null; }
    };
    return installOpenBios({ dirFor });
  });
};
