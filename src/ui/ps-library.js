// Zaman Games PS5-style library (integrator, per approved docs/PS5-UI.md):
// filter chips (الكل / المفضلة / لعبتها قريب / one per system), one horizontal row per
// system with a natural Arabic plural count, full pad navigation. Shown instead of the
// desktop library when the display mode is rail or tv; grid/list keep the desktop view.
// Own files only: this file + src/css/ps-library.css.
(() => {
  Object.assign(I18N.ar, {
    plAll: 'الكل', plFav: 'المفضلة', plRecent: 'لعبتها قريب',
    plGames: (n) => (n === 1 ? 'لعبة واحدة' : n === 2 ? 'لعبتين' : n >= 3 && n <= 10 ? `${n} ألعاب` : `${n} لعبة`),
    plEmpty: 'مفيش ألعاب تحت الفلتر ده.', plSearch: 'دوّر في المكتبة...', plNoResults: 'مفيش نتايج للبحث ده.',
    plHint: 'الأسهم تتحرك · Enter أو A التفاصيل · F أو X مفضلة · B يرجّع',
  });
  Object.assign(I18N.en, {
    plAll: 'All', plFav: 'Favorites', plRecent: 'Recently played',
    plGames: (n) => `${n} game${n === 1 ? '' : 's'}`,
    plEmpty: 'No games under this filter.', plSearch: 'Search the library...', plNoResults: 'No results for this search.',
    plHint: 'Arrows move · Enter or A details · F or X favorite · B back',
  });
  const esc = (s) => GH.esc(s);
  const t = (k) => GH.t(k) || k;
  const num = (n) => Number(n).toLocaleString(GH.state.settings.lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB');
  const art = (g) => GH.covers.artStyle(g);
  const initial = (g) => g.cover ? '' : esc(GH.covers.initial(g.title));
  const playIcon = (size) => GH.icon ? GH.icon('play', { size }) : '';

  let filter = 'all'; // all | fav | recent | <systemId>
  let query = ''; // title search inside the current filter (normSearch: Arabic-insensitive)
  const norm = (s) => (window.ZGUx && window.ZGUx.normSearch ? window.ZGUx.normSearch(s) : String(s || '').toLowerCase());
  let rows = [], r = 0, c = 0, raf = null;

  function buildRowsRaw() {
    const games = GH.state.games.filter(g => !g.hidden);
    const byTitle = (a, b) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' });
    if (filter === 'fav') { const l = games.filter(g => g.fav).sort(byTitle); return l.length ? [{ id: 'fav', name: t('plFav'), games: l }] : []; }
    if (filter === 'recent') { const l = games.filter(g => g.last).sort((a, b) => b.last - a.last); return l.length ? [{ id: 'recent', name: t('plRecent'), games: l }] : []; }
    if (filter.startsWith('col:')) { const name = filter.slice(4); const ids = ((GH.libraryF1 && GH.libraryF1.data().collections) || {})[name] || []; const l = games.filter(g => ids.includes(g.id)).sort(byTitle); return l.length ? [{ id: filter, name, games: l }] : []; }
    const sysIds = GH.state.systems.map(s => s.id).filter(id => games.some(g => g.system === id));
    const wanted = filter === 'all' ? sysIds : sysIds.filter(id => id === filter);
    return wanted.map(id => ({ id, name: GH.sysName(id), games: games.filter(g => g.system === id).sort(byTitle) })).filter(x => x.games.length);
  }

  function buildRows() {
    const out = buildRowsRaw();
    const q = norm(query).trim();
    if (!q) return out;
    return out.map(row => Object.assign({}, row, { games: row.games.filter(g => norm(g.title).includes(q)) })).filter(row => row.games.length);
  }

  function chipsHtml() {
    const games = GH.state.games.filter(g => !g.hidden);
    const chip = (id, label, n) => `<button class="zpl-chip${filter === id ? ' on' : ''}" data-chip="${id}" aria-pressed="${filter === id}">${esc(label)} <span class="zpl-n">${num(n)}</span></button>`;
    const out = [chip('all', t('plAll'), games.length), chip('fav', t('plFav'), games.filter(g => g.fav).length), chip('recent', t('plRecent'), games.filter(g => g.last).length)];
    for (const s of GH.state.systems) { const n = games.filter(g => g.system === s.id).length; if (n) out.push(chip(s.id, GH.sysName(s.id), n)); }
    const cols = (GH.libraryF1 && GH.libraryF1.data().collections) || {};
    for (const cname of Object.keys(cols).sort((a, b) => a.localeCompare(b))) { const n = games.filter(g => (cols[cname] || []).includes(g.id)).length; if (n) out.push(chip('col:' + cname, cname, n)); }
    return out.join('');
  }

  function rowsHtml() {
    if (!rows.length) return `<div class="zpl-empty">${esc(t('plEmpty'))}</div>`;
    return rows.map((row, ri) => `<section class="zpl-row" data-r="${ri}">
      <h3>${esc(row.name)} <span class="zpl-n">${esc(t('plGames')(row.games.length))}</span></h3>
      <div class="zpl-strip" role="list">${row.games.map((g, ci) => `<button class="zpl-tile${ri === r && ci === c ? ' on' : ''}" role="listitem" data-r="${ri}" data-c="${ci}" aria-label="${esc(g.title)}">
        <span class="zpl-art" style="${art(g)}"><span class="zpl-init">${initial(g)}</span></span><span class="zpl-title">${esc(g.title)}</span></button>`).join('')}</div>
    </section>`).join('');
  }

  function render() {
    const S = GH.state;
    if (!S || !Array.isArray(S.games)) return '<div class="zpl"></div>';
    rows = buildRows();
    if (r >= rows.length) r = 0;
    if (rows[r] && c >= rows[r].games.length) c = 0;
    return `<div class="zpl" dir="${S.settings.lang === 'ar' ? 'rtl' : 'ltr'}">
      <header class="zpl-top"><h2>${esc(t('psLibrary'))}</h2></header>
      <input class="field zpl-search" id="zplSearch" type="search" placeholder="${esc(t('plSearch'))}" value="${esc(query)}" aria-label="${esc(t('plSearch'))}">
      <div class="zpl-chips" id="zplChips">${chipsHtml()}</div>
      <div class="zpl-body" id="zplBody">${rowsHtml()}</div>
      <div class="zpl-hint">${t('plHint')}</div></div>`;
  }

  function focusTile(root, ri, ci, smooth) {
    if (!rows[ri]) return;
    r = ri; c = Math.max(0, Math.min(ci, rows[ri].games.length - 1));
    root.querySelectorAll('.zpl-tile').forEach(el => el.classList.toggle('on', +el.dataset.r === r && +el.dataset.c === c));
    const el = root.querySelector(`.zpl-tile[data-r="${r}"][data-c="${c}"]`);
    if (el) el.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: smooth ? 'smooth' : 'auto' });
  }
  const cur = () => (rows[r] && rows[r].games[c]) || null;
  async function fav(id) { const g = GH.state.games.find(x => x.id === id); if (!g) return; await GH.invoke('game:patch', id, { fav: !g.fav }); await GH.refresh(); }

  function bind(root) {
    const box = root.querySelector('.zpl'); if (!box) return;
    if (GH.modes) GH.modes.bind(root);
    const si = root.querySelector('#zplSearch');
    if (si) si.oninput = () => { query = si.value; r = 0; c = 0; rows = buildRows();
      root.querySelector('#zplBody').innerHTML = rowsHtml();
      bindTiles(root); focusTile(root, 0, 0, false); };
    root.querySelectorAll('[data-chip]').forEach(b => b.onclick = () => { filter = b.dataset.chip; r = 0; c = 0; rows = buildRows();
      root.querySelector('#zplChips').innerHTML = chipsHtml();
      root.querySelector('#zplBody').innerHTML = rowsHtml();
      bindTiles(root); bindChips(root); focusTile(root, 0, 0, false); });
    function bindChips(root2) { root2.querySelectorAll('[data-chip]').forEach(b => b.onclick = () => { filter = b.dataset.chip; r = 0; c = 0; rows = buildRows();
      root2.querySelector('#zplChips').innerHTML = chipsHtml();
      root2.querySelector('#zplBody').innerHTML = rowsHtml();
      bindTiles(root2); bindChips(root2); focusTile(root2, 0, 0, false); }); }
    function bindTiles(root2) { root2.querySelectorAll('.zpl-tile').forEach(b => b.onclick = () => { const ri = +b.dataset.r, ci = +b.dataset.c;
      if (ri === r && ci === c) { const g = cur(); if (g) GH.openModal(g.id); } else focusTile(root2, ri, ci, true); }); }
    bindTiles(root);
    focusTile(root, r, c, false);

    const rtl = () => GH.state.settings.lang === 'ar';
    document.onkeydown = (e) => {
      if (!document.getElementById('zplBody') || document.querySelector('.modal-backdrop,#modal .dlg,.f3-dlg,.ds-layer')) return;
      if (/INPUT|TEXTAREA/.test(e.target.tagName)) return; // typing in the search box is not tile navigation
      const fwd = rtl() ? 'ArrowLeft' : 'ArrowRight';
      const back = rtl() ? 'ArrowRight' : 'ArrowLeft';
      if (e.key === fwd) { focusTile(box, r, c + 1, true); e.preventDefault(); }
      else if (e.key === back) { focusTile(box, r, c - 1, true); e.preventDefault(); }
      else if (e.key === 'ArrowDown') { focusTile(box, Math.min(r + 1, rows.length - 1), c, true); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { focusTile(box, Math.max(r - 1, 0), c, true); e.preventDefault(); }
      else if (e.key === 'Enter' && !/BUTTON|INPUT/.test(e.target.tagName)) { const g = cur(); if (g) GH.openModal(g.id); }
      else if (e.key.toLowerCase() === 'f') { const g = cur(); if (g) fav(g.id); }
    };
    // Gamepad actions arrive through the f4 input layer: own them here so one d-pad press moves
    // exactly one tile instead of wandering over chips/rows as plain DOM focus.
    GH.screenNav = (action) => {
      if (!document.getElementById('zplBody') || document.querySelector('.modal-backdrop,#modal .dlg,.f3-dlg,.ds-layer')) return false;
      const fwdA = rtl() ? 'left' : 'right';
      if (action === fwdA) { focusTile(box, r, c + 1, true); return true; }
      if (action === 'left' || action === 'right') { focusTile(box, r, c - 1, true); return true; }
      if (action === 'down') { focusTile(box, Math.min(r + 1, rows.length - 1), c, true); return true; }
      if (action === 'up') { focusTile(box, Math.max(r - 1, 0), c, true); return true; }
      if ((action === 'confirm' || action === 'play')) { const g = cur(); if (g) { GH.openModal(g.id); return true; } return false; }
      if (action === 'fav') { const g = cur(); if (g) { fav(g.id); return true; } return false; }
      return false;
    };
    cancelAnimationFrame(raf); let last = 0, held = {};
    const poll = (ts) => {
      if (!document.getElementById('zplBody')) return;
      const p = (navigator.getGamepads && [...navigator.getGamepads()].find(Boolean)) || null;
      if (p && ts - last > 160) {
        const b = (n) => p.buttons[n] && p.buttons[n].pressed, ax0 = p.axes[0] || 0, ax1 = p.axes[1] || 0;
        const padFwd = rtl() ? (b(14) || ax0 < -.6) : (b(15) || ax0 > .6);
        const padBack = rtl() ? (b(15) || ax0 > .6) : (b(14) || ax0 < -.6);
        if (padBack) { focusTile(box, r, c - 1, true); last = ts; }
        else if (padFwd) { focusTile(box, r, c + 1, true); last = ts; }
        else if (b(13) || ax1 > .6) { focusTile(box, Math.min(r + 1, rows.length - 1), c, true); last = ts; }
        else if (b(12) || ax1 < -.6) { focusTile(box, Math.max(r - 1, 0), c, true); last = ts; }
        const g = cur();
        if (b(0) && !held.a && g) GH.openModal(g.id); held.a = b(0);
        if (b(2) && !held.x && g) fav(g.id); held.x = b(2);
      }
      raf = requestAnimationFrame(poll);
    };
    raf = requestAnimationFrame(poll);
  }

  // Let other views (collections) aim the rail library at a collection.
  GH.psLibrary = { setCollection: (name) => { filter = name ? 'col:' + name : 'all'; r = 0; c = 0; } };

  // Replace the desktop library in rail/tv modes; grid/list keep it.
  const orig = GH.views.find(v => v.id === 'library');
  if (!orig) return;
  GH.views = GH.views.filter(v => v.id !== 'library');
  const ps5 = () => GH.modes && ['rail', 'tv'].includes(GH.modes.current());
  GH.registerView({
    id: 'library', icon: orig.icon, label: orig.label,
    render: () => (ps5() ? render() : orig.render()),
    bind: (root) => { if (ps5()) bind(root); else if (orig.bind) orig.bind(root); },
  });
})();
