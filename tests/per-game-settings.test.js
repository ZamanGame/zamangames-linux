// Per-game settings engine (src/graphics.js effectiveProfile) and its launch wiring:
// manual per-game keys win, then a user-tuned emulator profile, then the CURRENT hardware
// tier's automatic table - a settings.graphics entry the app itself seeded stays automatic.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zg-pgset-'));
process.env.GH_USERDATA = path.join(root, 'ud');
const G = require('../src/graphics');
const ctx = require('../main/ctx');
const storage = require('../main/storage');
ctx.win = { webContents: { send: () => {} }, isDestroyed: () => false, isMinimized: () => false, restore() {}, focus() {}, minimize() {} };
storage.load();

test('engine layers: manual per-game > user-tuned emulator > current tier automatic', () => {
  const mid = G.HARDWARE_TIERS.mid.melonds;
  const st = { hwProfile: 'mid', graphics: {}, graphicsPerGame: {} };
  let r = G.effectiveProfile('melonds', 'g1', st);
  assert.equal(r.source, 'auto');
  assert.equal(r.profile, mid.profile);
  assert.equal(r.multiplier, mid.multiplier);
  // user tuned the emulator profile away from the tier table -> that profile wins
  st.graphics.melonds = { profile: 'quality', multiplier: 3 };
  r = G.effectiveProfile('melonds', 'g1', st);
  assert.equal(r.source, 'emulator');
  assert.equal(r.profile, 'quality');
  assert.equal(r.multiplier, 3);
  // manual per-game keys win over everything, layer over the emulator base
  st.graphicsPerGame.g1 = { profile: 'performance' };
  r = G.effectiveProfile('melonds', 'g1', st);
  assert.equal(r.source, 'manual');
  assert.equal(r.profile, 'performance');
  assert.equal(r.multiplier, 3, 'unset manual key layers over the emulator base');
});

test('engine: an app-seeded tier entry stays automatic and re-tiers with the hardware', () => {
  const st = { hwProfile: 'mid', graphics: { melonds: Object.assign({}, G.HARDWARE_TIERS.mid.melonds) }, graphicsPerGame: {} };
  let r = G.effectiveProfile('melonds', 'g1', st);
  assert.equal(r.source, 'auto', 'entry identical to the tier table is automatic, not user-tuned');
  st.hwProfile = 'low';
  r = G.effectiveProfile('melonds', 'g1', st);
  assert.equal(r.source, 'auto');
  assert.equal(r.profile, G.HARDWARE_TIERS.low.melonds.profile, 'follows the current tier');
  // but a manual per-game override survives the tier switch
  st.graphicsPerGame.g1 = { profile: 'quality' };
  r = G.effectiveProfile('melonds', 'g1', st);
  assert.equal(r.source, 'manual');
  assert.equal(r.profile, 'quality');
});

test('launch resolves per game: fresh settings get the current tier profile applied', () => {
  const launcher = require('../main/launcher');
  const ga = require('../main/graphics-apply');
  const calls = [];
  const orig = ga.applyProfile;
  ga.applyProfile = (...args) => { calls.push(args); return { ok: true, changed: false }; };
  const rom = path.join(root, 'game.nds'); fs.writeFileSync(rom, 'x');
  // RetroArch-first: ds runs the melonds_libretro core under RetroArch.
  const raDir = path.join(root, 'ra'); fs.mkdirSync(path.join(raDir, 'cores'), { recursive: true });
  fs.copyFileSync(process.execPath, path.join(raDir, 'retroarch'));
  fs.writeFileSync(path.join(raDir, 'cores', 'melonds_libretro.dll'), 'x');
  ctx.store.settings.systems = { ds: {} };
  ctx.store.settings.fullscreen = false;
  ctx.store.settings.hwProfile = 'mid';
  ctx.store.settings.graphics = {};            // nothing seeded yet
  ctx.store.settings.graphicsPerGame = {};
  ctx.store.settings.emulators = { retroarch: { path: path.join(raDir, 'retroarch') } };
  ctx.games = [{ id: 'pg1', system: 'ds', path: rom, title: 'pg1' }];
  let r = launcher.launch('pg1');
  assert.equal(calls.length, 1, 'graphics applied even with untouched settings: ' + JSON.stringify(r));
  assert.equal(calls[0][2].profile, G.effectiveProfile('retroarch', 'pg1', ctx.store.settings).profile);
  assert.equal(calls[0][2].display.fullscreen, 'off');
  if (r.ok && !r.already) { try { launcher.stop('pg1'); } catch { /* already exited */ } }

  // a manual per-game override reaches the same launch
  calls.length = 0;
  ctx.store.settings.graphicsPerGame = { pg2: { profile: 'quality', multiplier: 3 } };
  ctx.games = [{ id: 'pg2', system: 'ds', path: rom, title: 'pg2' }];
  r = launcher.launch('pg2');
  ga.applyProfile = orig;
  assert.equal(calls.length, 1, JSON.stringify(r));
  assert.equal(calls[0][2].profile, 'quality');
  assert.equal(calls[0][2].multiplier, 3);
  if (r.ok && !r.already) { try { launcher.stop('pg2'); } catch { /* already exited */ } }
});

test('automatic display fit: resolution follows the screen, capped per tier and emulator', () => {
  const st = { hwProfile: 'high', graphics: {}, graphicsPerGame: {} };
  // 4K display, strong PC: PS1 renders at 9x (2160/240), PS2 at 4x (2160/448)
  let r = G.effectiveProfile('duckstation', 'g', st, { displayHeight: 2160 });
  assert.equal(r.multiplier, 9);
  r = G.effectiveProfile('pcsx2', 'g', st, { displayHeight: 2160 });
  assert.equal(r.multiplier, 4);
  // Xenia is capped at 2: above that effects render incorrectly (cited in the registry)
  r = G.effectiveProfile('xenia', 'g', st, { displayHeight: 2160 });
  assert.equal(r.multiplier, 2);
  // 1080p display on the same PC: PS1 4x (supersampling floor kept), PS2 4x (table wins over fit 2)
  r = G.effectiveProfile('duckstation', 'g', st, { displayHeight: 1080 });
  assert.equal(r.multiplier, 4);
  // iGPU laptop: capped at 1080p even on a 4K screen
  st.hwProfile = 'mid';
  r = G.effectiveProfile('duckstation', 'g', st, { displayHeight: 2160 });
  assert.equal(r.multiplier, 4, 'mid tier never exceeds 1080p fit');
  r = G.effectiveProfile('rpcs3', 'g', st, { displayHeight: 2160 });
  assert.equal(r.multiplier, 1, 'PS3 stays native on an iGPU');
  // weak PC: display never pushes anything
  st.hwProfile = 'low';
  r = G.effectiveProfile('duckstation', 'g', st, { displayHeight: 2160 });
  assert.equal(r.multiplier, 1);
  // no display info: tuned table values, unchanged behaviour
  st.hwProfile = 'high';
  r = G.effectiveProfile('duckstation', 'g', st);
  assert.equal(r.multiplier, 4);
  // manual and emulator sources are never display-fitted
  st.graphicsPerGame = { g: { multiplier: 2 } };
  r = G.effectiveProfile('duckstation', 'g', st, { displayHeight: 2160 });
  assert.equal(r.multiplier, 2);
});

test('enhancements resolve per key: manual > user emulator > tier, and reach the config text', () => {
  const st = { hwProfile: 'high', graphics: {}, graphicsPerGame: {} };
  let r = G.effectiveProfile('duckstation', 'g', st);
  assert.deepEqual(r.enhance, { pgxp: 'on', msaa: '4', persample: 'on' });
  // a user-tuned emulator entry without enhance keys still inherits the tier's enhancements
  st.graphics.duckstation = { profile: 'quality', multiplier: 2 };
  r = G.effectiveProfile('duckstation', 'g', st);
  assert.equal(r.source, 'emulator');
  assert.equal(r.enhance.pgxp, 'on');
  // a manual per-game enhance key wins over the tier
  st.graphicsPerGame = { g: { pgxp: 'off' } };
  r = G.effectiveProfile('duckstation', 'g', st);
  assert.equal(r.enhance.pgxp, 'off');
  assert.equal(r.enhance.msaa, '4', 'other keys still follow the tier');
  // low tier has no enhancement keys
  const low = { hwProfile: 'low', graphics: {}, graphicsPerGame: {} };
  r = G.effectiveProfile('duckstation', 'g', low);
  assert.deepEqual(r.enhance, {});
});

test('build writes the enhancement + widescreen keys into real config text', () => {
  // DuckStation: PGXP/MSAA in [GPU], widescreen hack on 16:9
  let out = G.serialize(G.build('duckstation', 'quality', 4, undefined,
    { mode: 'widescreen' }, { pgxp: 'on', msaa: '4', persample: 'on' }));
  assert.match(out, /\[GPU\][\s\S]*?PGXPEnable = true/);
  assert.match(out, /\[GPU\][\s\S]*?Multisamples = 4/);
  assert.match(out, /\[GPU\][\s\S]*?WidescreenHack = true/);
  assert.match(out, /\[Display\][\s\S]*?AspectRatio = 16:9/);
  // leaving widescreen turns the hack off explicitly
  out = G.serialize(G.build('duckstation', 'quality', 4, undefined, { mode: 'pixelPerfect' }, {}));
  assert.match(out, /\[GPU\][\s\S]*?WidescreenHack = false/);
  // PCSX2: aniso in [EmuCore/GS], widescreen patches in [EmuCore]
  out = G.serialize(G.build('pcsx2', 'quality', 4, undefined, { mode: 'widescreen' }, { aniso: '16' }));
  assert.match(out, /\[EmuCore\/GS\][\s\S]*?MaxAnisotropy = 16/);
  assert.match(out, /\[EmuCore\][\s\S]*?EnableWideScreenPatches = true/);
  // RPCS3: FSR output scaling under Video
  out = G.serialize(G.build('rpcs3', 'balanced', 2, undefined, undefined, { fsr: 'on' }));
  assert.match(out, /Video:\n([\s\S]*?)Output Scaling Mode: FidelityFX Super Resolution/);
  // melonDS: BetterPolygons in [3D.GL]; Eden: SMAA; Play!: bilinear as a boolean Preference
  out = G.serialize(G.build('melonds', 'balanced', 4, undefined, undefined, { betterpolygons: 'on' }));
  assert.match(out, /BetterPolygons = true/);
  out = G.serialize(G.build('eden', 'balanced', 2, 'on', undefined, { aa: 'smaa' }));
  assert.match(out, /anti_aliasing = Smaa/);
  out = G.serialize(G.build('play', 'quality', 2, undefined, undefined, { bilinear: 'on' }));
  assert.match(out, /Name="renderer\.opengl\.forcebilineartextures" Type="boolean" Value="true"/);
  // unknown enhancement values write nothing
  out = G.serialize(G.build('duckstation', 'quality', 4, undefined, undefined, { msaa: '99' }));
  assert.ok(!/Multisamples/.test(out));
});

test('reseed upgrades installs seeded before the enhancement fields existed', () => {
  const auto = require('../main/graphics-auto');
  const settings = { hwProfile: 'mid', graphics: { duckstation: { profile: 'balanced', multiplier: 2 } } };
  const changed = auto.reseedToProfile(settings, 'mid');
  assert.ok(changed.includes('duckstation'), 'old seeded entry (no pgxp key) still counts as seeded');
  assert.equal(settings.graphics.duckstation.pgxp, 'on');
  // a user-tuned value is never rewritten
  const st2 = { hwProfile: 'mid', graphics: { duckstation: { profile: 'quality', multiplier: 2 } } };
  const changed2 = auto.reseedToProfile(st2, 'mid');
  assert.ok(!changed2.includes('duckstation'));
  assert.equal(st2.graphics.duckstation.profile, 'quality');
});
