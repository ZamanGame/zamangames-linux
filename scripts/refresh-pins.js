// Re-download pinned emulator files from their official hosts, recompute SHA-256 and report differences
// against data/emulator-pins.json. Same host allowlist as the installer: a pin is never refreshed from, or
// written for, a host the installer would refuse. A response whose byte count does not match its
// Content-Length is a truncated download and counts as a failure, never as a new pin.
// Usage: node scripts/refresh-pins.js [id ...]   (check only; exit 1 if any hash differs or a URL fails)
//        node scripts/refresh-pins.js --write [id ...]   (write new hashes; review the git diff before committing)
const fs = require('fs'); const path = require('path'); const { createHash } = require('crypto');
const file = path.join(__dirname, '..', 'data', 'emulator-pins.json'); const pins = JSON.parse(fs.readFileSync(file, 'utf8'));
const HOSTS = [/^buildbot\.libretro\.com$/, /^github\.com$/, /^objects\.githubusercontent\.com$/, /^release-assets\.githubusercontent\.com$/];
const hostOk = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && HOSTS.some((r) => r.test(x.hostname)); } catch { return false; } };
const write = process.argv.includes('--write');
const only = process.argv.slice(2).filter((a) => a !== '--write');
(async () => {
  let bad = 0;
  for (const id of Object.keys(pins).filter((k) => k[0] !== '_' && (!only.length || only.includes(k)))) for (const p of pins[id].parts) {
    try {
      if (!hostOk(p.url)) throw new Error('host not on the installer allowlist');
      const res = await fetch(p.url, { headers: { 'User-Agent': 'ZamanGames' } }); if (!res.ok) throw new Error('http ' + res.status);
      if (!hostOk(res.url)) throw new Error('redirected to a host outside the allowlist: ' + res.url);
      const announced = Number(res.headers.get('content-length')) || 0;
      const h = createHash('sha256'); let n = 0; const rd = res.body.getReader();
      for (;;) { const { done, value } = await rd.read(); if (done) break; h.update(value); n += value.length; }
      if (announced && n !== announced) throw new Error('truncated download: got ' + n + ' of ' + announced + ' bytes');
      const hex = h.digest('hex');
      if (hex === p.sha256) console.log('same ', id, p.url); else { bad++; console.log('DIFF ', id, p.url, '\n  old', p.sha256, '\n  new', hex); if (write) { p.sha256 = hex; p.bytes = n; } }
    } catch (e) { bad++; console.log('FAIL ', id, p.url, String(e.message || e)); }
  }
  if (write && bad) fs.writeFileSync(file, JSON.stringify(pins, null, 2) + '\n');
  if (write && bad) console.log('Wrote updated pins. Review the git diff before committing.');
  process.exit(bad && !write ? 1 : 0);
})();
