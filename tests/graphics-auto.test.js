// Auto graphics defaults: hardware-tuned values are seeded once per emulator, the user's
// own choices always win, and every seeded value lands inside the emulator's cited range.
const test = require('node:test'); const assert = require('node:assert');
const G = require('../src/graphics');
const auto = require('../main/graphics-auto');

test('seeds every emulator that has an entry in HARDWARE_DEFAULTS plus the TV mode', () => {
  const s = {};
  const filled = auto.seedDefaults(s);
  assert.deepEqual(new Set(filled), new Set(Object.keys(G.HARDWARE_DEFAULTS)));
  assert.deepEqual(s.graphics.display, { mode: 'widescreen' });
  for (const id of filled) assert.deepEqual(s.graphics[id], G.HARDWARE_DEFAULTS[id]);
  // every default is a valid profile and, where the emulator scales, inside its cited bounds
  for (const [id, def] of Object.entries(G.HARDWARE_DEFAULTS)) {
    assert.ok(G.PROFILES.includes(def.profile), id);
    const emu = G.getEmulator(id);
    if (emu.resolution) {
      const r = G.resolveMultiplier(id, def.multiplier);
      assert.ok(r.factor > 0, id);
      // build() must accept the seeded pair and emit keys
      const b = G.build(id, def.profile, def.multiplier);
      assert.ok(Object.keys(b.keys).length >= 1, id);
    } else if (emu.coreResolution) {
      // retroarch: the multiplier applies per core via retroarch-core-options.cfg
      assert.ok(def.multiplier >= 1, id);
      const b = G.build(id, def.profile, def.multiplier, null, null, null, 'mednafen_psx_hw_libretro.dll');
      assert.ok(b.extraFiles && b.multiplierApplied >= 1, id);
    } else {
      assert.equal(def.multiplier, undefined, id + ' has no resolution key, no multiplier expected');
    }
  }
});

test('never overwrites the user\'s own values and is a no-op on re-run', () => {
  const s = { graphics: { pcsx2: { profile: 'performance', multiplier: 2 }, display: { mode: 'pixelPerfect' } } };
  const filled = auto.seedDefaults(s);
  assert.ok(!filled.includes('pcsx2'));
  assert.deepEqual(s.graphics.pcsx2, { profile: 'performance', multiplier: 2 });
  assert.deepEqual(s.graphics.display, { mode: 'pixelPerfect' });
  assert.equal(auto.seedDefaults(s).length, 0); // second run fills nothing
});

test('tolerates junk input', () => {
  assert.deepEqual(auto.seedDefaults(null), []);
  assert.deepEqual(auto.seedDefaults('x'), []);
  const s = { graphics: 'junk' };
  auto.seedDefaults(s);
  assert.equal(typeof s.graphics, 'object');
});

test('legacy all-quality-4x signature is detected for repair', () => {
  const gfx = {};
  for (const id of G.LEGACY_ALL_QUALITY_IDS) gfx[id] = { profile: 'quality', multiplier: 4 };
  assert.ok(G.isLegacyAllQuality(gfx));
  gfx.pcsx2 = { profile: 'quality', multiplier: 6 }; // a user-tuned row breaks the signature
  assert.ok(!G.isLegacyAllQuality(gfx));
  assert.ok(!G.isLegacyAllQuality(null));
  assert.ok(!G.isLegacyAllQuality({}));
  // the frozen list stays the ten ids the old picker wrote, even as new emulators join
  assert.deepStrictEqual(G.LEGACY_ALL_QUALITY_IDS.slice().sort(),
    ['azahar', 'duckstation', 'eden', 'flycast', 'melonds', 'mgba', 'pcsx2', 'ppsspp', 'retroarch', 'rpcs3']);
});

test('tuned defaults stay inside each emulator\'s cited bounds', () => {
  // the defaults target a strong desktop (discrete GPU): sharp but not extreme
  assert.ok(G.HARDWARE_DEFAULTS.duckstation.multiplier <= 4);
  assert.ok(G.HARDWARE_DEFAULTS.pcsx2.multiplier <= 4);
  assert.ok(G.HARDWARE_DEFAULTS.ppsspp.multiplier <= 5);
});

test('every tier seeds a valid table and build() accepts every pair', () => {
  for (const tier of ['high', 'mid', 'low']) {
    const s = {};
    const filled = auto.seedDefaults(s, { tier });
    const table = G.HARDWARE_TIERS[tier];
    assert.deepEqual(new Set(filled), new Set(Object.keys(table)), tier);
    for (const [id, def] of Object.entries(table)) {
      assert.deepEqual(s.graphics[id], def);
      assert.ok(G.PROFILES.includes(def.profile), tier + ' ' + id);
      const emu = G.getEmulator(id);
      if (emu.resolution) {
        const r = G.resolveMultiplier(id, def.multiplier);
        assert.ok(r.factor > 0, tier + ' ' + id);
        const b = G.build(id, def.profile, def.multiplier);
        assert.ok(Object.keys(b.keys).length >= 1, tier + ' ' + id);
      } else if (emu.coreResolution) {
        assert.ok(def.multiplier >= 1, tier + ' ' + id);
      } else {
        assert.equal(def.multiplier, undefined, tier + ' ' + id + ' has no resolution key, no multiplier expected');
      }
    }
  }
  // heavy 3D systems stay at or near native on the lower tiers
  assert.equal(G.HARDWARE_TIERS.mid.rpcs3.multiplier, 1);
  assert.equal(G.HARDWARE_TIERS.mid.eden.multiplier, 1);
  assert.equal(G.HARDWARE_TIERS.low.pcsx2.multiplier, 1);
  assert.equal(G.HARDWARE_TIERS.low.ppsspp.multiplier, 2);
});

test('auto PS1 default: Beetle PSX gets 8x on high tier, other cores keep the generic value', () => {
  const s = { hwProfile: 'high' };
  const ps1 = G.effectiveProfile('retroarch', 'g', s, { core: 'mednafen_psx_hw_libretro.dll', displayHeight: 1080 });
  assert.equal(ps1.source, 'auto');
  assert.equal(ps1.multiplier, 8);
  const psp = G.effectiveProfile('retroarch', 'g', s, { core: 'ppsspp_libretro.dll', displayHeight: 1080 });
  assert.equal(psp.multiplier, 4); // generic retroarch high-tier default, capped at 4
  // a manual per-game multiplier is never raised or capped by the core tables
  const manual = G.effectiveProfile('retroarch', 'g', { hwProfile: 'high', graphicsPerGame: { g: { multiplier: 2 } } }, { core: 'mednafen_psx_hw_libretro.dll' });
  assert.equal(manual.multiplier, 2);
  assert.equal(manual.source, 'manual');
});

test('classifyHardware: weak CPU/RAM is low, iGPU is mid, discrete or unknown is high', () => {
  assert.equal(auto.classifyHardware({ gpuKind: 'discrete', logicalCores: 20, ramGB: 32 }), 'high');
  assert.equal(auto.classifyHardware({ gpuKind: 'integrated', logicalCores: 8, ramGB: 16 }), 'mid');
  assert.equal(auto.classifyHardware({ gpuKind: 'integrated', logicalCores: 4, ramGB: 16 }), 'low');
  assert.equal(auto.classifyHardware({ gpuKind: 'discrete', logicalCores: 16, ramGB: 4 }), 'low');
  assert.equal(auto.classifyHardware({ gpuKind: null, logicalCores: 16, ramGB: 16 }), 'high');
  assert.equal(auto.classifyHardware({}), 'high'); // unknown hardware keeps the historical default
});

test('reseedToProfile rewrites only seeded entries, in both directions', () => {
  const s = {};
  auto.seedDefaults(s); // strong-PC seed, as on a fresh install
  s.graphics.pcsx2 = { profile: 'quality', multiplier: 3 }; // user tuned this one himself
  let changed = auto.reseedToProfile(s, 'mid');
  assert.ok(!changed.includes('pcsx2'), 'user value must win');
  assert.deepEqual(s.graphics.pcsx2, { profile: 'quality', multiplier: 3 });
  for (const id of changed) assert.deepEqual(s.graphics[id], G.HARDWARE_TIERS.mid[id]);
  assert.equal(auto.reseedToProfile(s, 'mid').length, 0); // idempotent
  // hardware upgrade: seeded mid entries move up to high, the user's pcsx2 still wins
  changed = auto.reseedToProfile(s, 'high');
  assert.ok(changed.includes('rpcs3'));
  assert.deepEqual(s.graphics.rpcs3, G.HARDWARE_TIERS.high.rpcs3);
  assert.deepEqual(s.graphics.pcsx2, { profile: 'quality', multiplier: 3 });
  assert.deepEqual(auto.reseedToProfile(null, 'low'), []);
  assert.deepEqual(auto.reseedToProfile({}, 'low'), []);
  assert.deepEqual(auto.reseedToProfile(s, 'bogus'), []);
});

test('detectGPUKind returns null without Electron (tests run under plain node)', async () => {
  assert.equal(await auto.detectGPUKind(), null);
});

test('applyHardwareProfile: first detection marks the note, repeats stay quiet', async () => {
  const s = {};
  auto.seedDefaults(s);
  let saves = 0;
  const r = await auto.applyHardwareProfile(s, () => saves++);
  assert.ok(['high', 'mid', 'low'].includes(r.tier));
  assert.equal(s.hwProfile, r.tier);
  assert.equal(s.hwProfileNote, true); // first detection: the user hears about it once
  assert.ok(saves >= 1);
  const savesBefore = saves;
  const r2 = await auto.applyHardwareProfile(s, () => saves++);
  assert.equal(r2.changed.length, 0);
  assert.equal(saves, savesBefore); // same tier, nothing to save
});

test('storage: picking a clarity level drops per-emulator entries, keeps the TV mode and per-game settings', () => {
  const fs = require('fs'), os = require('os'), path = require('path');
  process.env.GH_USERDATA = fs.mkdtempSync(path.join(os.tmpdir(), 'gh-clarity-'));
  const ctx = require('../main/ctx');
  const storage = require('../main/storage');
  storage.load();
  const s = ctx.store.settings;
  s.graphics = { pcsx2: { profile: 'performance', multiplier: 1 }, display: { mode: 'widescreen' } };
  s.graphicsPerGame = { g1: { multiplier: 3 } };
  storage.patchSettings({ clarity: 'sd' });
  assert.strictEqual(ctx.store.settings.clarity, 'sd');
  assert.strictEqual(ctx.store.settings.graphics.pcsx2, undefined);
  assert.deepStrictEqual(ctx.store.settings.graphics.display, { mode: 'widescreen' });
  assert.deepStrictEqual(ctx.store.settings.graphicsPerGame, { g1: { multiplier: 3 } });
  storage.patchSettings({ clarity: 'nonsense' });
  assert.strictEqual(ctx.store.settings.clarity, undefined);
});
