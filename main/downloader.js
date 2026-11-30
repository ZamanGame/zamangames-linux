'use strict';
// Generic HTTP(S) file downloader with resume. It ships with no addresses at all:
// every URL comes from the user (typed, pasted, or filled in the catalog file).
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MAX_REDIRECTS = 5;
const STALL_MS = 30000;

function parseUrl(u) {
  let x;
  try { x = new URL(String(u || '').trim()); } catch { return null; }
  return x.protocol === 'http:' || x.protocol === 'https:' ? x : null;
}

function safeName(n) {
  let s = String(n || '').replace(/\\/g, '/');
  s = s.slice(s.lastIndexOf('/') + 1);
  s = s.replace(/[<>:"|?*\u0000-\u001f]/g, '_').replace(/^\.+/, '').replace(/[ .]+$/, '').trim();
  return s.slice(0, 200) || 'download.bin';
}

function nameFromUrl(u) {
  const x = typeof u === 'string' ? parseUrl(u) : u;
  if (!x) return '';
  const seg = x.pathname.split('/').filter(Boolean).pop() || '';
  try { return safeName(decodeURIComponent(seg)); } catch { return safeName(seg); }
}

function nameFromDisposition(cd) {
  if (!cd) return '';
  let m = /filename\*\s*=\s*(?:UTF-8|utf-8)''([^;]+)/.exec(cd);
  if (m) { try { return safeName(decodeURIComponent(m[1].trim())); } catch { /* fall through */ } }
  m = /filename\s*=\s*"([^"]+)"/.exec(cd) || /filename\s*=\s*([^;]+)/.exec(cd);
  return m ? safeName(m[1].trim()) : '';
}

function partPath(dir, url) {
  return path.join(dir, '.zg-' + crypto.createHash('sha1').update(String(url)).digest('hex').slice(0, 14) + '.part');
}

function open(url, headers, redirects = 0) {
  return new Promise((resolve, reject) => {
    const x = parseUrl(url);
    if (!x) return reject(Object.assign(new Error('bad-url'), { code: 'bad-url' }));
    const lib = x.protocol === 'https:' ? https : http;
    const req = lib.get(x, { headers: { 'User-Agent': 'ZamanGames', ...headers } }, (res) => {
      const st = res.statusCode || 0;
      if (st >= 300 && st < 400 && res.headers.location) {
        res.resume();
        if (redirects >= MAX_REDIRECTS) return reject(Object.assign(new Error('too-many-redirects'), { code: 'redirects' }));
        let next;
        try { next = new URL(res.headers.location, x); } catch { return reject(Object.assign(new Error('bad-redirect'), { code: 'bad-url' })); }
        if (x.protocol === 'https:' && next.protocol === 'http:') return reject(Object.assign(new Error('downgrade'), { code: 'downgrade' }));
        return open(next.href, headers, redirects + 1).then(resolve, reject);
      }
      resolve({ res, req, finalUrl: x.href });
    });
    req.on('error', (e) => reject(Object.assign(e, { code: e.code || 'network' })));
    req.setTimeout(STALL_MS, () => req.destroy(Object.assign(new Error('timeout'), { code: 'timeout' })));
  });
}

// Downloads url into stagingDir. Resumes a matching .part file. Returns { file, name, size }.
// opts: { stagingDir, onProgress({received,total}), onName(name), cancel: { cancelled } }
async function download(url, opts) {
  const { stagingDir, onProgress, onName } = opts;
  const cancel = opts.cancel || { cancelled: false };
  fs.mkdirSync(stagingDir, { recursive: true });
  const part = partPath(stagingDir, url);
  let have = 0;
  try { have = fs.statSync(part).size; } catch { have = 0; }
  let conn = await open(url, have ? { Range: 'bytes=' + have + '-' } : {});
  let st = conn.res.statusCode;
  if (st === 416) { conn.res.resume(); have = 0; try { fs.unlinkSync(part); } catch { /* none */ } conn = await open(url, {}); st = conn.res.statusCode; }
  if (st !== 200 && st !== 206) { conn.res.resume(); throw Object.assign(new Error('http-' + st), { code: 'http-' + st }); }
  const resumed = st === 206 && have > 0;
  if (!resumed) have = 0;
  const len = Number(conn.res.headers['content-length']);
  const total = Number.isFinite(len) && len > 0 ? len + have : 0;
  const name = nameFromDisposition(conn.res.headers['content-disposition']) || nameFromUrl(conn.finalUrl) || nameFromUrl(url) || 'download.bin';
  if (onName) onName(name);
  const out = fs.createWriteStream(part, { flags: resumed ? 'a' : 'w' });
  let received = have;
  await new Promise((resolve, reject) => {
    const poll = setInterval(() => { if (cancel.cancelled) { clearInterval(poll); conn.req.destroy(Object.assign(new Error('cancelled'), { code: 'cancelled' })); } }, 200);
    const end = (err) => { clearInterval(poll); err ? reject(err) : resolve(); };
    conn.res.on('data', (c) => { received += c.length; if (onProgress) onProgress({ received, total }); });
    conn.res.on('error', (e) => { out.destroy(); end(Object.assign(e, { code: cancel.cancelled ? 'cancelled' : (e.code || 'network') })); });
    conn.res.on('aborted', () => { out.destroy(); end(Object.assign(new Error('aborted'), { code: cancel.cancelled ? 'cancelled' : 'network' })); });
    conn.res.pipe(out);
    out.on('error', (e) => end(Object.assign(e, { code: 'disk' })));
    out.on('finish', () => end(null));
  });
  if (total && received < total) throw Object.assign(new Error('incomplete'), { code: 'network' });
  return { file: part, name, size: received };
}

module.exports = { download, parseUrl, safeName, nameFromUrl, nameFromDisposition, partPath };
