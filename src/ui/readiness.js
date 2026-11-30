// Game detail dialog: one line saying whether the game can start, plus a single fix button.
// Asks main (zg:readiness) and reuses existing channels for the fix. Never downloads BIOS, firmware or keys.
(() => {
  const GH = window.GH; if (!GH) return;
  const esc = GH.esc || ((s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  const inv = (ch, ...a) => (GH.invoke ? GH.invoke : window.api.invoke)(ch, ...a);
  const lang = () => ((GH.state && GH.state.settings && GH.state.settings.lang) === 'en' ? 'en' : 'ar');
  const L = {
    ar: { title: 'هل اللعبة جاهزة؟', checking: 'بشوف الأول', busy: 'ثواني', done: 'خلّصنا، بنجرّب تاني', again: 'ماقدرتش أخلّصها. تحب تجرّب تاني؟', fail: 'مش قادر أتأكد دلوقتي', cancel: 'إلغاء' },
    en: { title: 'Readiness', checking: 'Checking', busy: 'One moment', done: 'Done, checking again', again: 'I could not finish that. Try again?', fail: 'I cannot check right now', cancel: 'Cancel' },
  };
  // Gamepads: input.js hides navigator.getGamepads, so count the connect events the browser sends.
  const pads = new Set();
  window.addEventListener('gamepadconnected', (e) => { pads.add(e.gamepad && e.gamepad.index); });
  window.addEventListener('gamepaddisconnected', (e) => { pads.delete(e.gamepad && e.gamepad.index); });

  async function doFix(g, fix) {
    const sysId = g.system;
    switch (fix.action) {
      case 'rescan': await inv('scan'); break;
      case 'install-emulator': { const r = await inv('zg:emu-install', fix.arg); if (!r || r.ok === false) return false; await inv('detect', fix.arg); break; }
      case 'open-settings': if (GH.dialog && GH.dialog.closeAll) GH.dialog.closeAll(); if (GH.go) GH.go('settings'); return null;
      case 'open-emulator': { const p = (GH.state.emuStatus || {})[GH.state.systems.find((s) => s.id === sysId)?.emulator]; if (p) await inv('open', p); return null; }
      case 'import-bios': {
        const r = await inv('zg:bios-check', sysId);
        if (!r || !r.ok || !r.paths) return null;
        const x = await inv('zg:bios-import', sysId, r.paths);
        if (!x || !x.ok) return false; break;
      }
      case 'import-firmware': { const r = await inv('ps3fw:import'); if (!r || r.code === 'canceled') return null; if (!r.ok) return false; break; }
      case 'pick-bios-dir': {
        const d = await inv('pick', 'folder'); if (!d) return null;
        await inv('settings:patch', { systems: { [sysId]: { biosDir: d } } }); break;
      }
      default: return null;
    }
    return true;
  }

  GH.registerModalSection((g) => ({
    html: `<div class="f2-sec" data-rd><div class="f2-lbl">${esc(L[lang()].title)}</div>
      <div class="row" style="margin:0;align-items:center"><span data-rd-line style="flex:1">${esc(L[lang()].checking)}</span><button class="btn sm hidden" data-rd-fix></button></div></div>`,
    async bind(root) {
      const line = root.querySelector('[data-rd-line]'); const btn = root.querySelector('[data-rd-fix]');
      const run = async () => {
        let r; try { r = await inv('zg:readiness', g.id, { controllers: pads.size }); } catch { r = null; }
        if (!r || r.error) { line.textContent = L[lang()].fail; btn.classList.add('hidden'); return; }
        line.textContent = r.line[lang()];
        line.dataset.state = r.state;
        if (r.fix) { btn.textContent = r.fix.label[lang()]; btn.classList.remove('hidden'); btn.disabled = false; btn.onclick = click(r.fix); }
        else btn.classList.add('hidden');
      };
      const click = (fix) => async () => {
        btn.disabled = true; line.textContent = L[lang()].busy;
        let ok; try { ok = await doFix(g, fix); } catch { ok = false; }
        if (ok === false) { line.textContent = L[lang()].again; btn.disabled = false; return; }
        await run();
      };
      await run();
      window.addEventListener('gamepadconnected', run, { once: true });
    },
  }));
  GH.readiness = { _count: () => pads.size };
})();
