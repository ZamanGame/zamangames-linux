// Locked-system notice: the scanner counts games sitting in folders of systems
// the user never enabled (or switched off). One quiet line offers a one-tap
// enable; "Later" dismisses that exact finding (new counts show again).
if (typeof window !== 'undefined' && window.GH) (() => {
  const GH = window.GH;

  Object.assign(I18N.ar, {
    lkFind: (n, sys) => `لقيت ${ZGUx.numAr(n)} لعبة لـ«${sys}» لكن النظام مقفول.`,
    lkEnable: 'فعّل النظام',
    lkLater: 'بعدين',
    lkOn: 'النظام اتفعّل والألعاب بتتفحص',
  });
  Object.assign(I18N.en, {
    lkFind: (n, sys) => `Found ${n} games for "${sys}", but that system is off.`,
    lkEnable: 'Enable it',
    lkLater: 'Later',
    lkOn: 'System enabled, scanning your games',
  });

  const LS = 'zg.locked.dismissed';
  const T = (k) => I18N[(GH.state && GH.state.settings.lang) || 'ar'][k];
  const finds = () => (GH.state && GH.state.lockedFinds) || [];
  const sig = (f) => f.map((x) => x.id + ':' + x.count).join(',');
  const dismissed = () => { try { return localStorage.getItem(LS); } catch { return null; } };

  function paint() {
    const old = document.getElementById('lkBanner');
    if (old) old.remove();
    const f = finds();
    if (!f.length || dismissed() === sig(f)) return;
    if (GH.dialog.count() > 0) return; // never cover an open dialog
    const first = f[0];
    const bar = document.createElement('div');
    bar.id = 'lkBanner';
    bar.className = 'upd-banner lk-banner';
    bar.innerHTML = `<span class="upd-text">${GH.esc(T('lkFind')(first.count, GH.sysName(first.id)))}</span>
      <button class="btn sm" id="lkGo">${GH.esc(T('lkEnable'))}</button>
      <button class="btn ghost sm" id="lkLater">${GH.esc(T('lkLater'))}</button>`;
    document.body.appendChild(bar);
    bar.querySelector('#lkGo').onclick = async () => {
      const cur = (GH.state.settings.doctor || {}).enabled || {};
      let map = cur;
      for (const x of f) map = ZGUx.nextEnabledMap(map, x.id, true);
      const doctor = Object.assign({}, GH.state.settings.doctor || {}, { enabled: map });
      await GH.patchSettings({ doctor }); // rescan runs server-side; state comes back with the games
      GH.toast(T('lkOn'));
    };
    bar.querySelector('#lkLater').onclick = () => { try { localStorage.setItem(LS, sig(f)); } catch {} bar.remove(); };
  }

  GH.onRender(paint);

  // QA hook: paint from a fake finding list.
  GH.lockedNotice = { preview: (f) => { if (GH.state) GH.state.lockedFinds = f; paint(); }, repaint: paint };
})();
