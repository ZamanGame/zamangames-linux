// OWNER: scope H (automatic covers). Policy layer over main/covers.js. No Electron, no UI.
// ON by default per the owner decision (WhatsApp 2026-11-27: covers must show game art, download automatically). The user can still turn it off in Settings. Fetches one cover per game, on demand,
// from the public libretro-thumbnails repo by name match. Nothing is bundled or redistributed. Cached locally, easy to remove.
// The user's own picked image (manual mode) always wins over an automatic one.
const fs = require('fs');
const path = require('path');
const covers = require('./covers');
const romId = require('./rom-id');

const NOTICE_VERSION = 2; // v2: cover sources grew past libretro-thumbnails (GameTDB, archive.org scans)
// Plain-language notice, Egyptian voice (docs/VOICE.md): first person, no emoji, no exclamation marks.
const NOTICE_AR = {
  title: 'الأغلفة التلقائية',
  body: [
    'لو شغّلت ده، هجيب غلاف كل لعبة لوحدي من مكتبات أغلفة عامة على الإنترنت: libretro-thumbnails، وGameTDB لألعاب نينتندو، وسكانات archive.org.',
    'الأغلفة دي ملك الشركات اللي طرحت الألعاب، والمكتبات دي مالهاش رخصة واضحة. أنا مش بشحنها مع البرنامج ولا بوزّعها.',
    'بنزّل الغلاف لجهازك إنت بس، لكل لعبة وإنت بتفتحها، وبيتحفظ عندك للاستخدام الشخصي.',
    'المطلوب مني بس اسم اللعبة أو كودها، ومفيش أي حاجة تانية بتتبعت.',
    'تقدر توقّفه في أي وقت، وتمسح كل الأغلفة اللي نزلت بزرار واحد.',
  ],
  accept: 'فاهم، شغّله',
  decline: 'لا، بملفاتي بس',
  remove: 'امسح الأغلفة المنزّلة',
};

const SAFE_ID = /^[A-Za-z0-9._-]{1,120}$/;
const EXTS = ['.png', '.jpg', '.webp'];

function createAutoCovers(opts) {
  const { stateFile, cacheDir } = opts || {};
  if (!stateFile || !cacheDir) throw new Error('stateFile and cacheDir are required');
  const makeJob = opts.createJob || covers.createJob; // injectable for tests
  const jobOpts = opts.jobOptions || {};
  const now = opts.now || (() => new Date().toISOString());
  const inflight = new Map(); // id -> { job, promise }

  function readState() {
    try {
      const s = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
      if (typeof s.enabled !== 'boolean') return { enabled: true, acceptedAt: null, noticeVersion: NOTICE_VERSION }; // default on
      return { enabled: s.enabled === true && s.noticeVersion === NOTICE_VERSION, acceptedAt: s.acceptedAt || null, noticeVersion: s.noticeVersion || 0 };
    } catch { return { enabled: true, acceptedAt: null, noticeVersion: 0 }; }
  }
  function writeState(s) {
    fs.mkdirSync(path.dirname(stateFile), { recursive: true });
    fs.writeFileSync(stateFile + '.tmp', JSON.stringify(s));
    fs.renameSync(stateFile + '.tmp', stateFile);
  }
  const cachedFile = (id) => {
    if (!SAFE_ID.test(String(id))) return null;
    for (const e of EXTS) { const f = path.join(cacheDir, id + e); if (fs.existsSync(f)) return f; }
    return null;
  };

  // Turn on. Default state; no notice gate (the risk was accepted project-wide).
  function enable() {
    writeState({ enabled: true, acceptedAt: now(), noticeVersion: NOTICE_VERSION });
    return { ok: true };
  }
  // Turn off. Stops running fetches. removeCache:true also deletes the downloaded covers.
  function disable({ removeCache = false } = {}) {
    writeState({ enabled: false, acceptedAt: null, noticeVersion: NOTICE_VERSION });
    for (const { job } of inflight.values()) job.cancel();
    inflight.clear();
    const removed = removeCache ? removeAll().removed : 0;
    return { ok: true, removed };
  }

  // game: { id, system, path, title }. Returns { status, file? }.
  // status: disabled | cached | found | unsupported | notfound | cancelled | error | bad-id
  async function fetchForGame(game) {
    if (!readState().enabled) return { status: 'disabled' };
    if (!game || !SAFE_ID.test(String(game.id))) return { status: 'bad-id' };
    const hit = cachedFile(game.id);
    if (hit) return { status: 'cached', file: hit };
    if (!covers.folderFor(game.system)) return { status: 'unsupported' };
    // Identity from the dump itself: serials/codes unlock lookup by code (archive.org
    // scans, GameTDB) and real titles beat any file-name guess (PS3/PSP PARAM.SFO).
    const g = { ...game };
    if (g.path) {
      const id = romId.identify(g.system, g.path);
      if (id.serial) g.serial = id.serial;
      if (id.code) g.code = id.code;
      if (id.extraTitles && id.extraTitles.length) g.extraTitles = id.extraTitles;
    }
    let entry = inflight.get(game.id);
    if (!entry) {
      const job = makeJob([g], { concurrency: 1, ...jobOpts, destDir: cacheDir });
      entry = { job, promise: job.promise };
      inflight.set(game.id, entry);
      entry.promise.finally(() => { if (inflight.get(game.id) === entry) inflight.delete(game.id); }).catch(() => {});
    }
    try {
      const [r] = await entry.promise;
      if (!r) return { status: 'error' };
      return r.status === 'found' ? { status: 'found', file: r.file } : { status: r.status, reason: r.reason };
    } catch (e) { return { status: 'error', reason: String(e.message || e).slice(0, 120) }; }
  }

  // Which cover to show: the user's own image first, then the automatic one (never fetches).
  function resolveCover(id, ownDir) {
    if (!SAFE_ID.test(String(id))) return null;
    if (ownDir) for (const e of EXTS) { const f = path.join(ownDir, id + e); if (fs.existsSync(f)) return { file: f, source: 'own' }; }
    const a = cachedFile(id);
    return a ? { file: a, source: 'auto' } : null;
  }

  function removeCover(id) {
    if (!SAFE_ID.test(String(id))) return false;
    const e = inflight.get(id); if (e) { e.job.cancel(); inflight.delete(id); }
    for (const x of EXTS) { try { fs.unlinkSync(path.join(cacheDir, id + x)); } catch { /* none */ } }
    try { fs.unlinkSync(path.join(cacheDir, 'snaps', id + '.png')); } catch { /* none */ }
    return true;
  }
  function removeAll() {
    let removed = 0;
    for (const { job } of inflight.values()) job.cancel();
    inflight.clear();
    try { fs.rmSync(path.join(cacheDir, 'snaps'), { recursive: true, force: true }); } catch { /* none */ }
    let names = [];
    try { names = fs.readdirSync(cacheDir); } catch { /* no cache */ }
    for (const n of names) {
      if (!EXTS.includes(path.extname(n)) && !n.endsWith('.tmp')) continue; // only files we wrote
      try { fs.unlinkSync(path.join(cacheDir, n)); removed++; } catch { /* ignore */ }
    }
    return { removed };
  }
  function cacheInfo() {
    let count = 0, bytes = 0;
    try { for (const n of fs.readdirSync(cacheDir)) { if (!EXTS.includes(path.extname(n))) continue; count++; bytes += fs.statSync(path.join(cacheDir, n)).size; } } catch { /* none */ }
    return { count, bytes };
  }

  return { getState: readState, enable, disable, fetchForGame, resolveCover, removeCover, removeAll, cacheInfo, notice: NOTICE_AR };
}

module.exports = { createAutoCovers, NOTICE_AR, NOTICE_VERSION };
