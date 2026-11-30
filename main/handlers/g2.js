// OWNER: G2. Channel: g2:preflight. Read-only: validates and reports, never changes settings or files.
const path = require('path');
const { SYSTEMS } = require('../../src/systems');
const { preflight } = require('../preflight');

exports.register = (ipcMain, { ctx }) => {
  // g2:preflight(gameId) -> { ok, problems } | { ok: false, error }
  ipcMain.handle('g2:preflight', async (_e, gameId) => {
    if (typeof gameId !== 'string' || !gameId) return { ok: false, error: 'bad_args' };
    const game = ctx.games.find(g => g.id === gameId);
    if (!game) return { ok: false, error: 'game_not_found' };
    const sys = SYSTEMS.find(s => s.id === game.system);
    // PS3 firmware check that also sees the writable mirror (a Program Files install keeps
    // firmware in <userData>/Emulators/...). Read-only: mirrorExeFor never copies anything.
    const ps3Firmware = (exe) => {
      try {
        const fw = require('../ps3-firmware');
        const dirs = [path.dirname(exe)];
        try {
          const { app } = require('electron');
          const mirrored = require('../bundled').mirrorExeFor('rpcs3', { userDataDir: app.getPath('userData') });
          if (mirrored && path.dirname(mirrored) !== dirs[0]) dirs.push(path.dirname(mirrored));
        } catch { /* mirror lookup is best effort */ }
        for (const d of dirs) {
          const st = fw.readInstalled(d);
          if (st.installed) return { installed: true, version: st.version, dir: d };
        }
        return { installed: false };
      } catch { return { installed: true }; } // a broken check never blocks a launch
    };
    const problems = preflight(sys, game, { ps3Firmware });
    return { ok: problems.length === 0, problems };
  });
};
