// Update notifier: checks the PUBLIC zamangames-releases repo for a newer release.
// One read-only API call at most every 12h; offline or API trouble is silent (no
// error UI for a nicety). It never downloads anything: the only action offered to
// the user is opening the releases page in the browser, on their click.
const https = require('https');

const REPO = 'ZamanGame/zamangames-releases';
// One repo holds every product, told apart by tag prefix (v1.x = desktop app, android-*, linux-*, converter-*).
// So we read the list and pick the newest non-prerelease v<number> release instead of /releases/latest.
const API = 'https://api.github.com/repos/' + REPO + '/releases?per_page=30';
function pickRelease(j) {
  if (!Array.isArray(j)) return j;
  return j.find((r) => r && !r.draft && !r.prerelease && /^v\d/.test(r.tag_name || '')) || null;
}
const PAGE = 'https://github.com/' + REPO + '/releases/latest';
// The Linux edition is published as prereleases with its own tag shape: v1.0.26-linux.4. The Windows
// picker ignores those, so Linux needs its own: newest base version, then newest linux build number.
const LINUX_TAG = /^v?(\d+)\.(\d+)\.(\d+)-linux\.(\d+)$/;
function parseLinuxVer(v) {
  const m = String(v || '').trim().match(LINUX_TAG);
  return m ? { base: [+m[1], +m[2], +m[3]], linux: +m[4] } : null;
}
function cmpLinux(a, b) {
  for (let i = 0; i < 3; i++) { if (a.base[i] !== b.base[i]) return a.base[i] - b.base[i]; }
  return a.linux - b.linux;
}
function newerLinuxThan(latest, current) {
  const a = parseLinuxVer(latest), b = parseLinuxVer(current);
  if (!a || !b) return false;
  return cmpLinux(a, b) > 0;
}
function pickLinuxRelease(j) {
  if (!Array.isArray(j)) return null;
  let best = null, bestV = null;
  for (const r of j) {
    if (!r || r.draft) continue;
    const v = parseLinuxVer(r.tag_name);
    if (!v) continue;
    if (!bestV || cmpLinux(v, bestV) > 0) { best = r; bestV = v; }
  }
  return best;
}
const RECHECK_MS = 12 * 60 * 60 * 1000;

// v1.3.10 > v1.3.2; a tag that is not semver never counts as newer.
function parseVer(v) {
  const m = String(v || '').trim().replace(/^v/i, '').match(/^(\d+)\.(\d+)\.(\d+)/);
  return m ? [+m[1], +m[2], +m[3]] : null;
}
function newerThan(latest, current) {
  const a = parseVer(latest), b = parseVer(current);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) { if (a[i] !== b[i]) return a[i] > b[i]; }
  return false;
}

function fetchLatest(o = {}) {
  const get = o.get || https.get;
  return new Promise((resolve) => {
    let settled = false;
    const done = (r) => { if (!settled) { settled = true; resolve(r); } };
    let req;
    try {
      req = get(API, { headers: { 'User-Agent': 'ZamanGames-UpdateCheck', Accept: 'application/vnd.github+json' }, timeout: o.timeoutMs || 5000 }, (res) => {
        if (res.statusCode !== 200) { res.resume(); return done({ ok: false, error: 'http_' + res.statusCode }); }
        let body = '';
        res.on('data', (d) => { body += d; if (body.length > 4 * 1024 * 1024) { try { req.destroy(); } catch {} } });
        res.on('end', () => {
          try {
            const parsed = JSON.parse(body);
            const product = o.product === 'linux' ? 'linux' : 'windows';
            const j = product === 'linux' ? pickLinuxRelease(parsed) : pickRelease(parsed);
            if (!j) return done({ ok: false, error: 'no_release' });
            const assetRe = product === 'linux'
              ? /^ZamanGames-Linux-.*\.AppImage$/
              : (o.edition === 'full' ? /^ZamanGames-Full-v[\d.]+\.zip$/ : /^ZamanGames-Windows-v[\d.]+\.zip$/);
            const asset = (Array.isArray(j.assets) ? j.assets : []).find((a) => a && assetRe.test(a.name || ''));
            done({ ok: true, tag: typeof j.tag_name === 'string' ? j.tag_name : '', zipSize: asset && typeof asset.size === 'number' ? asset.size : 0 });
          } catch { done({ ok: false, error: 'bad_json' }); }
        });
      });
    } catch { return done({ ok: false, error: 'offline' }); }
    req.on('timeout', () => { try { req.destroy(); } catch {} done({ ok: false, error: 'timeout' }); });
    req.on('error', () => done({ ok: false, error: 'offline' }));
  });
}

let cache = { at: 0, result: null };
async function check(current, o = {}) {
  const now = Date.now();
  if (!o.force && cache.result && now - cache.at < RECHECK_MS) return cache.result;
  const r = await fetchLatest(o);
  const newer = o.product === 'linux' ? newerLinuxThan : newerThan;
  const result = !r.ok
    ? { ok: false, error: r.error }
    : { ok: true, update: newer(r.tag, current), latest: String(r.tag || '').replace(/^v/i, ''), zipSize: r.zipSize || 0, checkedAt: new Date(now).toISOString() };
  cache = { at: now, result };
  return result;
}
const _reset = () => { cache = { at: 0, result: null }; };

module.exports = { pickRelease, pickLinuxRelease, check, newerThan, newerLinuxThan, parseVer, parseLinuxVer, PAGE, REPO, RECHECK_MS, _reset };
