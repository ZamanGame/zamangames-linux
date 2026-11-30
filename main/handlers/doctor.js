// OWNER: B3. Channels: doctor:run, doctor:fix, doctor:setEnabled, doctor:repair, doctor:repair-status.
// doctor:repair is the Doctor's active role: it diagnoses every enabled system and fixes what the app owns
// (missing emulators via the SHA-256-checked one-click catalog, missing RetroArch cores via the shipped
// pinned restore zips). BIOS, firmware and keys are never downloaded: they are reported under needsUser.
const fs = require('fs');
const path = require('path');
const emu = require('../emulators');
const { SYSTEMS, EMULATORS } = require('../../src/systems');

const str = (v) => typeof v === 'string' && v.length > 0 && v.length < 1000 && !v.includes('\0');
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };

// fix: { system?: id, emulator?: id, kind: 'emulator'|'bios'|'roms'|'searchDir', path?: string }
function fix(arg, { ctx, storage }) {
  if (!arg || typeof arg !== 'object') return { ok: false, reason: 'bad_args' };
  const { kind } = arg;
  const sys = SYSTEMS.find(s => s.id === arg.system);
  if (kind === 'emulator') {
    const id = arg.emulator || (sys && sys.emulator);
    if (!EMULATORS.some(e => e.id === id)) return { ok: false, reason: 'unknown_emulator' };
    let p = arg.path;
    if (p !== undefined) { if (!str(p) || !isFile(p) || !/\.exe$/i.test(p)) return { ok: false, reason: 'not_an_exe' }; }
    else { p = emu.detect(id); if (!p) return { ok: false, reason: 'not_found' }; }
    storage.patchSettings({ emulators: { [id]: { path: p } } });
    return { ok: true, kind, emulator: id, path: p };
  }
  if (kind === 'bios' || kind === 'roms') {
    if (!sys) return { ok: false, reason: 'unknown_system' };
    if (kind === 'bios' && !sys.bios) return { ok: false, reason: 'no_bios_for_system' };
    if (!str(arg.path) || !isDir(arg.path)) return { ok: false, reason: 'not_a_folder' };
    storage.patchSettings({ systems: { [sys.id]: { [kind === 'bios' ? 'biosDir' : 'romsDir']: arg.path } } });
    return { ok: true, kind, system: sys.id, path: arg.path };
  }
  if (kind === 'searchDir') {
    if (!str(arg.path) || !isDir(arg.path)) return { ok: false, reason: 'not_a_folder' };
    const cur = ctx.store.settings.doctor || {};
    const dirs = [...new Set([...(cur.searchDirs || []), arg.path])].slice(0, 20);
    storage.patchSettings({ doctor: { ...cur, searchDirs: dirs } });
    return { ok: true, kind, searchDirs: dirs };
  }
  return { ok: false, reason: 'bad_kind' };
}
function setEnabled(arg, { ctx, storage }) {
  const sys = arg && SYSTEMS.find(s => s.id === arg.system);
  if (!sys || typeof arg.enabled !== 'boolean') return { ok: false, reason: 'bad_args' };
  const cur = ctx.store.settings.doctor || {};
  storage.patchSettings({ doctor: { ...cur, enabled: { ...(cur.enabled || {}), [sys.id]: arg.enabled } } });
  return { ok: true, system: sys.id, enabled: arg.enabled };
}
exports.fix = fix; exports.setEnabled = setEnabled;
const repairStatus = { state: 'idle', current: null, fixed: [], failed: [], needsUser: [] };

// deps (tests): { install, restoreFn, coresDir, baseDir } replace the real installers.
async function repair(api, deps = {}) {
  if (repairStatus.state === 'working') return { ok: false, error: 'busy' };
  Object.assign(repairStatus, { state: 'working', current: null, fixed: [], failed: [], needsUser: [] });
  try {
    const install = deps.install;
    const restoreFn = deps.restoreFn;
    const coresDir = deps.coresDir;
    const set = api.ctx.store.settings || {};
    const { preflight } = require('../preflight');
    for (const sys0 of emu.enabledSystems(SYSTEMS, set)) {
      const sys = emu.effectiveSys(sys0, set);
      const exe = emu.emulatorPath(sys.emulator, {});
      if (!exe && install) {
        repairStatus.current = sys.emulator;
        const r = await install(sys.emulator);
        (r && r.ok ? repairStatus.fixed : repairStatus.failed).push({ kind: 'emulator', id: sys.emulator });
      } else if (exe && sys.core && restoreFn && !fs.existsSync(emu.corePath(sys, exe, { userCoresDir: coresDir }))) {
        repairStatus.current = sys.core;
        const r = await restoreFn(sys.core, { coresDir });
        (r && r.ok ? repairStatus.fixed : repairStatus.failed).push({ kind: 'core', id: sys.core });
      }
    }
    // What still needs the user himself (BIOS, firmware, keys, games): diagnose, never download.
    for (const sys0 of emu.enabledSystems(SYSTEMS, set)) {
      const probs = preflight(sys0, null, { settings: set })
        .filter(p => p.code === 'bios_missing' || (p.code === 'emulator_missing' && !p.fixAction) || (p.code === 'core_missing' && !p.fixAction));
      for (const p of probs) repairStatus.needsUser.push({ system: sys0.id, code: p.code, name: p.name });
    }
    repairStatus.state = 'done'; repairStatus.current = null;
    return { ok: true, fixed: repairStatus.fixed, failed: repairStatus.failed, needsUser: repairStatus.needsUser };
  } catch (e) {
    repairStatus.state = 'error'; repairStatus.current = null;
    return { ok: false, error: String((e && e.message) || e) };
  }
}

exports.repair = repair; exports.repairStatus = repairStatus;
exports.register = (ipcMain, api) => {
  ipcMain.handle('doctor:run', async () => emu.runDoctor(api.ctx.store.settings));
  ipcMain.handle('doctor:repair', () => {
    const emuInstall = require('./emu-install');
    const coreRestore = require('./core-restore');
    const { app } = require('electron');
    const { base, portable } = emuInstall.resolveEmuBase(app);
    return repair(api, {
      install: (id) => emuInstall.install(id, { baseDir: base, portable, patchSettings: (p) => api.storage.patchSettings(p) }),
      restoreFn: coreRestore.restore,
      coresDir: path.join(app.getPath('userData'), 'Cores'),
    });
  });
  ipcMain.handle('doctor:repair-status', () => repairStatus);
  ipcMain.handle('doctor:fix', async (_e, arg) => { const r = fix(arg, api); return { ...r, report: emu.runDoctor(api.ctx.store.settings) }; });
  ipcMain.handle('doctor:setEnabled', async (_e, arg) => { const r = setEnabled(arg, api); return { ...r, report: emu.runDoctor(api.ctx.store.settings) }; });
};
