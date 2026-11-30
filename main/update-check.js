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
            const j = pickRelease(JSON.parse(body));
            if (!j) return done({ ok: false, error: 'no_release' });
            const zipRe = o.edition === 'full' ? /^ZamanGames-Full-v[\d.]+\.zip$/ : /^ZamanGames-Windows-v[\d.]+\.zip$/;
            const zip = (Array.isArray(j.assets) ? j.assets : []).find((a) => a && zipRe.test(a.name || ''));
            done({ ok: true, tag: typeof j.tag_name === 'string' ? j.tag_name : '', zipSize: zip && typeof zip.size === 'number' ? zip.size : 0 });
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
  const result = !r.ok
    ? { ok: false, error: r.error }
    : { ok: true, update: newerThan(r.tag, current), latest: String(r.tag || '').replace(/^v/i, ''), zipSize: r.zipSize || 0, checkedAt: new Date(now).toISOString() };
  cache = { at: now, result };
  return result;
}
const _reset = () => { cache = { at: 0, result: null }; };

module.exports = { pickRelease, check, newerThan, parseVer, PAGE, REPO, RECHECK_MS, _reset };
