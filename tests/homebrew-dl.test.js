const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const { createHash } = require('crypto');
const ctx = require('../main/ctx'); const dl = require('../main/handlers/homebrew-dl'); const pack = require('../src/lib/emulatorPack.cjs');
const item = pack.getPlatforms().flatMap((p) => p.homebrew.map((h) => ({ p, h }))).find((x) => x.h.download.type !== 'zip');
test('host allowlist is https + known hosts only', () => {
  assert.ok(dl.hostOk('https://github.com/a/b'));
  assert.ok(!dl.hostOk('http://github.com/a/b'));
  assert.ok(!dl.hostOk('https://evil.example/a'));
  assert.ok(!dl.hostOk('https://github.com.evil.example/a'));
});
test('refuses without opt-in, without folder, and on checksum mismatch', async () => {
  ctx.store = { settings: { systems: {} } };
  assert.strictEqual((await dl.install(item.h.id)).error, 'not_opted_in');
  ctx.store.settings.freeGamesOptIn = true;
  assert.strictEqual((await dl.install(item.h.id)).error, 'no_games_folder');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zghb-'));
  const sys = item.p.id === 'sega' ? 'genesis' : item.p.id; ctx.store.settings.systems[sys] = { romsDir: dir };
  assert.strictEqual((await dl.install(item.h.id, { download: async (u, d) => fs.writeFileSync(d, 'not the real file') })).error, 'sha_mismatch');
  assert.ok(!fs.existsSync(path.join(dir, item.h.id)));
});
test('unknown item id is rejected', async () => { ctx.store = { settings: { freeGamesOptIn: true } }; assert.strictEqual((await dl.install('nope')).error, 'unknown_item'); });
test('open BIOS fallback installs into the BIOS folder, not the games folder', async () => {
  const of = pack.getPlatforms().map((p) => ({ p, of: p.bios && p.bios.openFallback })).find((x) => x.of && x.of.download);
  assert.ok(of, 'manifest has an open BIOS fallback');
  const sys = of.p.id === 'sega' ? 'genesis' : of.p.id;
  const biosDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zgbios-'));
  const romsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zgroms-'));
  ctx.store = { settings: { freeGamesOptIn: true, systems: { [sys]: { biosDir, romsDir } } } };
  // missing BIOS folder setting is reported distinctly
  ctx.store.settings.systems[sys].biosDir = '';
  assert.strictEqual((await dl.install(of.of.id)).error, 'no_bios_folder');
  ctx.store.settings.systems[sys].biosDir = biosDir;
  const payload = Buffer.alloc(of.of.download.sizeBytes || 8, 7);
  const good = { ...of.of.download };
  const fake = async (u, d) => fs.writeFileSync(d, payload);
  // getPlatforms() re-parses the manifest, so stub it to control the expected checksum
  const origGet = pack.getPlatforms;
  pack.getPlatforms = () => origGet().map((p) => p.bios && p.bios.openFallback && p.bios.openFallback.id === of.of.id
    ? { ...p, bios: { ...p.bios, openFallback: { ...p.bios.openFallback, download: { ...p.bios.openFallback.download, sha256: createHash('sha256').update(payload).digest('hex') } } } }
    : p);
  try {
    // tampered content is refused (manifest restored inside the stub? no: stub says payload is right, so flip it)
    pack.getPlatforms = () => origGet().map((p) => p.bios && p.bios.openFallback && p.bios.openFallback.id === of.of.id
      ? { ...p, bios: { ...p.bios, openFallback: { ...p.bios.openFallback, download: { ...p.bios.openFallback.download, sha256: '0'.repeat(64) } } } }
      : p);
    assert.strictEqual((await dl.install(of.of.id, { download: fake })).error, 'sha_mismatch');
    // correct content lands in the BIOS folder with the manifest file name
    pack.getPlatforms = () => origGet().map((p) => p.bios && p.bios.openFallback && p.bios.openFallback.id === of.of.id
      ? { ...p, bios: { ...p.bios, openFallback: { ...p.bios.openFallback, download: { ...p.bios.openFallback.download, sha256: createHash('sha256').update(payload).digest('hex') } } } }
      : p);
    const r = await dl.install(of.of.id, { download: fake });
    assert.strictEqual(r.ok, true);
  } finally { pack.getPlatforms = origGet; }
  const dest = path.join(biosDir, good.mainFile || good.fileName);
  assert.ok(fs.existsSync(dest), 'file in the BIOS folder');
  assert.ok(!fs.existsSync(path.join(romsDir, good.mainFile || good.fileName)), 'not in the games folder');
  assert.strictEqual((await dl.install(of.of.id, { download: fake })).already, true); // re-run is a no-op
});
test('OpenBIOS installs from its own channel without the homebrew opt-in', async () => {
  const of = pack.getPlatforms().map((p) => ({ p, of: p.bios && p.bios.openFallback })).find((x) => x.of && x.of.id === 'openbios-ps1');
  assert.ok(of, 'OpenBIOS fallback is in the manifest');
  const biosDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zgopenbios-'));
  // No freeGamesOptIn: the MIT BIOS is legal on its own, while games still need the switch.
  ctx.store = { settings: { systems: { ps1: { biosDir } } } };
  const payload = Buffer.alloc(of.of.download.sizeBytes || 8, 11);
  const origGet = pack.getPlatforms;
  pack.getPlatforms = () => origGet().map((p) => p.bios && p.bios.openFallback && p.bios.openFallback.id === 'openbios-ps1'
    ? { ...p, bios: { ...p.bios, openFallback: { ...p.bios.openFallback, download: { ...p.bios.openFallback.download, sha256: createHash('sha256').update(payload).digest('hex') } } } }
    : p);
  try {
    const r = await dl.installOpenBios({ download: async (u, d) => fs.writeFileSync(d, payload), dirFor: () => biosDir });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.ok(fs.existsSync(path.join(biosDir, 'openbios.bin')));
    // The channel is hard-coded: it cannot be used to install a homebrew game.
    const bad = await dl.installOpenBios({ download: async () => { throw new Error('must not fetch'); } });
    assert.equal(bad.ok, true, 'a second run is an idempotent no-op, not a game download');
  } finally { pack.getPlatforms = origGet; }
});
