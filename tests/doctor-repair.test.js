const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const ctx = require('../main/ctx');
const doctor = require('../main/handlers/doctor');
const emu = require('../main/emulators');
const { SYSTEMS } = require('../src/systems');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'dr-'));
const api = () => ({ ctx, storage: { patchSettings() {} } });

test('doctor repair installs missing emulators, restores missing cores, never touches BIOS/firmware/keys', async () => {
  const coresDir = tmp();
  ctx.store.settings = { emulators: { retroarch: { path: __filename } } }; // RetroArch "present"
  const installed = []; const restored = [];
  const r = await doctor.repair(api(), {
    install: async (id) => { installed.push(id); return { ok: true, path: '/fake/' + id + '.exe' }; },
    restoreFn: async (core) => { restored.push(core); return { ok: true, path: path.join(coresDir, core) }; },
    coresDir,
  });
  assert.equal(r.ok, true);
  const enabled = emu.enabledSystems(SYSTEMS, ctx.store.settings).map(s => emu.effectiveSys(s, ctx.store.settings).emulator);
  for (const id of [...new Set(enabled)]) {
    if (id === 'retroarch') continue;
    assert.ok(installed.includes(id), 'install called for missing ' + id);
  }
  assert.ok(!installed.includes('retroarch'), 'present emulator left alone');
  // RetroArch present but its pinned cores are absent here: restore, not download.
  assert.ok(restored.includes('genesis_plus_gx_libretro.dll'));
  assert.ok(restored.includes('pcsx_rearmed_libretro.dll'), 'ps1 HLE default core restored');
  // BIOS/firmware/keys systems are reported, never downloaded.
  const nu = r.needsUser.map(x => x.system);
  assert.ok(nu.includes('ps2') && nu.includes('switch'), 'bios/keys systems reported (ps3 firmware lives outside preflight, on the needs page via zg:ps3-fw)');
  assert.ok(r.needsUser.every(x => x.code === 'bios_missing' || x.code === 'emulator_missing' || x.code === 'core_missing'));
  assert.equal(doctor.repairStatus.state, 'done');
  ctx.store.settings = {};
});

test('repair refuses to run twice at once', async () => {
  ctx.store.settings = {};
  let release; const gate = new Promise((r) => { release = r; });
  const p1 = doctor.repair(api(), { install: () => gate, restoreFn: async () => ({ ok: true }), coresDir: tmp() });
  const r2 = await doctor.repair(api(), { install: async () => ({ ok: true }), restoreFn: async () => ({ ok: true }), coresDir: tmp() });
  assert.equal(r2.ok, false); assert.equal(r2.error, 'busy');
  release({ ok: true });
  const r1 = await p1;
  assert.equal(r1.ok, true);
  assert.equal(doctor.repairStatus.state, 'done');
});

test('repair reports a failed install and keeps going', async () => {
  ctx.store.settings = {};
  const r = await doctor.repair(api(), {
    install: async (id) => (id === 'retroarch' ? { ok: false, error: 'offline' } : { ok: true, path: '/fake/' + id + '.exe' }),
    restoreFn: async () => ({ ok: true }),
    coresDir: tmp(),
  });
  assert.equal(r.ok, true);
  assert.ok(r.failed.some(x => x.kind === 'emulator' && x.id === 'retroarch'));
  assert.ok(r.fixed.length > 0, 'other systems still fixed');
  ctx.store.settings = {};
});
