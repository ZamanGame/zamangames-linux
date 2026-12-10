// Systems view: one uniform card per supported system with its game count; click opens that
// system's games on the home screen. Arrow keys and the d-pad move between cards.
if (typeof window !== 'undefined' && window.GH) (() => {
  const GH = window.GH;
  Object.assign(I18N.ar, { sgTitle: 'الأنظمة', sgGames: (n) => n === 0 ? 'مفيش ألعاب' : n === 1 ? 'لعبة واحدة' : n === 2 ? 'لعبتين' : n <= 10 ? `${n.toLocaleString('ar-EG-u-nu-latn')} ألعاب` : `${n.toLocaleString('ar-EG-u-nu-latn')} لعبة`, sgExp: 'تجريبي', psSystems: 'الأنظمة' });
  Object.assign(I18N.en, { sgTitle: 'Systems', sgGames: (n) => `${n} game${n === 1 ? '' : 's'}`, sgExp: 'Experimental', psSystems: 'Systems' });
  const EXPERIMENTAL = new Set(['n64', '3ds', 'xbox360', 'switch', 'dc', 'gamecube', 'wii', 'saturn']);
  const t = (k) => GH.t(k) || k;
  let cards = [], cur = 0;
  const counts = () => { const c = {}; (GH.state.games || []).filter((g) => !g.hidden).forEach((g) => { c[g.system] = (c[g.system] || 0) + 1; }); return c; };
  function render() {
    const S = GH.state; const c = counts();
    // Linux test build: no system has been played on a real Linux desktop yet, so all carry the badge.
    const expAll = S.platform === 'linux';
    const shown = window.ZGUx ? window.ZGUx.navSystems(S.systems || [], c, (S.settings.f3 || {}).devices) : (S.systems || []);
    const items = shown.map((s) => {
      const n = c[s.id] || 0;
      return `<button class="zsg-card${n ? '' : ' empty'}" data-sys="${GH.esc(s.id)}" aria-label="${GH.esc(GH.sysName(s.id))}">
        ${(expAll || EXPERIMENTAL.has(s.id)) ? `<span class="zsg-exp">${GH.esc(t('sgExp'))}</span>` : ''}
        <span class="zsg-art"><img src="assets/systems/${GH.esc(s.id)}.webp" alt="" onerror="this.style.display='none'"></span>
        <span class="zsg-name">${GH.esc(GH.sysName(s.id))}</span>
        <span class="zsg-count">${GH.esc(I18N[GH.state.settings.lang || 'ar'].sgGames(n))}</span></button>`;
    }).join('');
    return `<div class="zsg" dir="${GH.state.settings.lang === 'ar' ? 'rtl' : 'ltr'}"><h2>${GH.esc(t('sgTitle'))}</h2><div class="zsg-grid" id="zsgGrid">${items}</div></div>`;
  }
  const open = (id) => GH.go(id); // the sidebar uses the system id as its view id
  function move(dir) {
    if (!cards.length) return;
    const rtl = GH.state.settings.lang === 'ar';
    const cols = Math.max(1, Math.round(cards[0].parentElement.clientWidth / (cards[0].offsetWidth + 1)));
    let n = cur;
    if (dir === 'left') n += rtl ? 1 : -1; else if (dir === 'right') n += rtl ? -1 : 1;
    else if (dir === 'up') n -= cols; else if (dir === 'down') n += cols;
    cur = Math.min(cards.length - 1, Math.max(0, n)); cards[cur].focus();
  }
  function bind(root) {
    cards = [...root.querySelectorAll('.zsg-card')]; cur = 0;
    cards.forEach((b, i) => { b.onclick = () => open(b.dataset.sys); b.onfocus = () => { cur = i; }; });
    if (cards[0]) cards[0].focus();
    document.onkeydown = (e) => {
      if (!document.getElementById('zsgGrid') || document.querySelector('.modal-backdrop,#modal .dlg,.f3-dlg,.ds-layer')) return;
      const m = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' }[e.key];
      if (m) { move(m); e.preventDefault(); } else if (e.key === 'Escape') GH.go('home');
    };
    GH.screenNav = (a) => {
      if (!document.getElementById('zsgGrid')) return false;
      if (['left', 'right', 'up', 'down'].includes(a)) { move(a); return true; }
      if ((a === 'confirm' || a === 'play') && cards[cur]) { open(cards[cur].dataset.sys); return true; }
      return false;
    };
  }
  GH.registerView({ id: 'systems', icon: 'folder', label: (tt) => tt('psSystems'), render, bind });
})();
