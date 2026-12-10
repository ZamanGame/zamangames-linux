// Dolphin's Sys data for the Linux edition (GameCube + Wii).
//
// The Dolphin libretro core needs its own open-source data folder (shaders, fonts, game database) in
// RetroArch's system dir under dolphin-emu/Sys. This is GPL data, NOT a BIOS, firmware, key or ROM, and
// the approved decision for this edition is that it is downloaded on first use instead of being bundled
// in the package (it would add ~3 MB compressed / 15 MB unpacked of files nobody with no GameCube game
// ever needs).
//
// The download is pinned: URL, byte size and sha256 live in data/dolphin-sys-pin.json. A mismatch deletes
// the file and the launch is refused with a reason instead of starting a core that will fail. Nothing is
// fetched until a GameCube or Wii game is actually launched.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createHash } = require('crypto');
const { extractZipAsync } = require('../../src/lib/zipExtract.cjs');

const PIN = require('../../data/dolphin-sys-pin.json');

function targetDir(raExe) {
  const raSys = require('./emu-bios-wire').raSystemDir(raExe);
  return path.join(raSys, 'dolphin-emu', 'Sys');
}

// The two folders the core refuses to work without.
function ready(raExe) {
  try {
    const d = targetDir(raExe);
    return fs.existsSync(path.join(d, 'GC')) && fs.existsSync(path.join(d, 'GameSettings'));
  } catch { return false; }
}

async function hashFile(file) {
  const h = createHash('sha256');
  await new Promise((resolve, reject) => {
    const st = fs.createReadStream(file);
    st.on('data', (d) => h.update(d));
    st.on('error', reject);
    st.on('end', resolve);
  });
  return h.digest('hex');
}

async function download(url, dest, onProgress) {
  const res = await fetch(url, { redirect: 'follow', headers: { 'User-Agent': 'ZamanGames-Linux' } });
  if (!res.ok) throw new Error('http_' + res.status);
  const total = Number(res.headers.get('content-length') || 0);
  const out = fs.createWriteStream(dest);
  let got = 0;
  for await (const chunk of res.body) {
    got += chunk.length;
    out.write(chunk);
    if (onProgress) onProgress({ state: 'downloading', pct: total ? Math.round((got / total) * 100) : 0, bytes: got, total });
  }
  await new Promise((resolve, reject) => out.end((e) => (e ? reject(e) : resolve())));
  return got;
}

// Ensure the data is in place. {ok:true, already:true} when it was there, {ok:true, bytes} after a
// download, {ok:false, error} when it could not be done (never throws).
async function ensure(raExe, opts = {}) {
  const log = opts.log || (() => {});
  try {
    if (!raExe) return { ok: false, error: 'no_retroarch' };
    if (ready(raExe)) return { ok: true, already: true };
    const pin = opts.pin || PIN;
    if (!pin || !pin.url || !pin.sha256) return { ok: false, error: 'no_pin' };
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'zg-dolphin-'));
    const zip = path.join(work, 'dolphin-sys.zip');
    try {
      if (opts.onProgress) opts.onProgress({ state: 'downloading', pct: 0 });
      const bytes = await download(pin.url, zip, opts.onProgress);
      if (pin.bytes && bytes !== pin.bytes) throw new Error('size_mismatch_' + bytes);
      const got = await hashFile(zip);
      if (got !== pin.sha256) throw new Error('sha256_mismatch');
      if (opts.onProgress) opts.onProgress({ state: 'unpacking', pct: 100 });
      const unpack = path.join(work, 'unpacked');
      fs.mkdirSync(unpack, { recursive: true });
      await extractZipAsync(zip, unpack);
      const dest = targetDir(raExe);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      // The zip holds the Sys tree at its root; copy it into place, replacing an incomplete older copy.
      try { fs.rmSync(dest, { recursive: true, force: true }); } catch { /* none */ }
      fs.cpSync(unpack, dest, { recursive: true });
      const ok = ready(raExe);
      log('dolphin.data', { step: 'installed', ok, bytes: bytes || 0, to: dest });
      return ok ? { ok: true, bytes: bytes || 0, dest } : { ok: false, error: 'incomplete_copy' };
    } finally {
      try { fs.rmSync(work, { recursive: true, force: true }); } catch { /* none */ }
    }
  } catch (e) {
    const error = String((e && e.message) || e).slice(0, 120);
    log('dolphin.data', { step: 'failed', error });
    return { ok: false, error };
  }
}

module.exports = { ensure, ready, targetDir, PIN };
