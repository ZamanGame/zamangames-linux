// One-click PS3 firmware: fetch Sony's own PS3UPDAT.PUP from Sony's official update server (the same
// address Sony's PS3 system software page links to) into a temp file, verify size and SHA-256 against
// the pinned values, hand the file to the installer. Nothing is stored in the app, and any mismatch
// (Sony published a newer build, the file moved, a damaged download) deletes the file and returns a code so
// the dialog can fall back to the file picker.
const fs = require('fs'); const os = require('os'); const path = require('path'); const crypto = require('crypto');

// Pinned build (Sony PS3 system software page, checked 2026-11-29). md5 is Sony's own build id (URL folder and ETag).
const PIN = {
  url: 'http://dus01.ps3.update.playstation.net/update/ps3/image/us/2026_0318_a2b60b6ac1d2e49e230144345616927c/PS3UPDAT.PUP',
  host: 'dus01.ps3.update.playstation.net',
  size: 206197916,
  sha256: '158471fd834f8ea8036136b6aab43cd86c7ba73d79ca30e0af3c0fe0001cf365',
};

// get(url, onChunk) -> Promise<{status, total}> streaming via the supplied writer; injectable for tests.
function nodeGet(url, onData, signal) {
  return new Promise((resolve, reject) => {
    const lib = url.startsWith('https:') ? require('https') : require('http');
    const req = lib.get(url, { headers: { 'User-Agent': 'ZamanGames-PS3FW' } }, (res) => {
      if (res.statusCode !== 200) { res.resume(); return resolve({ status: res.statusCode }); }
      res.on('data', onData); res.on('end', () => resolve({ status: 200 })); res.on('error', reject);
    });
    req.on('error', reject); req.setTimeout(30000, () => req.destroy(new Error('timeout')));
    if (signal) signal.addEventListener('abort', () => req.destroy(new Error('canceled')));
  });
}

async function downloadFirmware({ onProgress, get = nodeGet, pin = PIN, dir, signal } = {}) {
  const tmpDir = dir || fs.mkdtempSync(path.join(os.tmpdir(), 'zg-ps3fw-'));
  const file = path.join(tmpDir, 'PS3UPDAT.PUP');
  let u; try { u = new URL(pin.url); } catch { return { ok: false, code: 'bad-url' }; }
  if (u.hostname !== pin.host) return { ok: false, code: 'bad-host' };
  const out = fs.openSync(file, 'w'); const hash = crypto.createHash('sha256'); let got = 0; let last = -1;
  const cleanup = () => { try { fs.closeSync(out); } catch { /* closed */ } };
  try {
    const r = await get(pin.url, (buf) => {
      fs.writeSync(out, buf); hash.update(buf); got += buf.length;
      const pct = Math.min(99, Math.floor((got / pin.size) * 100));
      if (onProgress && pct !== last) { last = pct; onProgress(pct); }
    }, signal);
    cleanup();
    if (r.status !== 200) { try { fs.unlinkSync(file); } catch { /* gone */ } return { ok: false, code: r.status === 404 ? 'moved' : 'http' }; }
    if (got !== pin.size || hash.digest('hex') !== pin.sha256) { try { fs.unlinkSync(file); } catch { /* gone */ } return { ok: false, code: 'changed' }; }
    return { ok: true, file, dir: tmpDir };
  } catch (e) {
    cleanup(); try { fs.unlinkSync(file); } catch { /* gone */ }
    return { ok: false, code: String(e && e.message) === 'canceled' ? 'canceled' : 'network' };
  }
}
module.exports = { PIN, downloadFirmware };
