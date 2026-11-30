// Integrator: IPC for opt-in automatic covers (scope H). OFF by default, notice-gated.
// coversAuto:state | :notice | :enable {acknowledged} | :disable {removeCache} | :fetch {id} | :wipe
const { svc } = require('../covers-auto-svc');

exports.register = (ipcMain, deps) => {
  const { scan, ctx } = deps || {};
  const h = (ch, fn) => ipcMain.handle('coversAuto:' + ch, async (_e, a) => { try { return await fn(a && typeof a === 'object' ? a : {}); } catch (e) { return { ok: false, error: String(e && e.message || e).slice(0, 120) }; } });
  h('state', () => ({ ...svc().getState(), cache: svc().cacheInfo() }));
  h('notice', () => svc().notice);
  h('enable', (a) => svc().enable({ acknowledged: a.acknowledged === true }));
  h('disable', (a) => svc().disable({ removeCache: a.removeCache === true }));
  h('fetch', async (a) => {
    const g = ctx && ctx.games ? ctx.games.find(x => x.id === a.id) : null;
    if (!g) return { status: 'bad-id' };
    const r = await svc().fetchForGame({ id: g.id, system: g.system, path: g.path, title: g.title });
    return r; // no per-cover rescan: the renderer asks for one 'flush' per batch
  });
  h('flush', () => { if (scan) scan(); return { ok: true }; });
  h('wipe', () => svc().removeAll());
};
