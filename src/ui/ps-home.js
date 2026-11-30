// Zaman Games console home (Helper A, flat navy spec): top tabs + display-mode
// switch, horizontal cover rail, focused tile enlarged with a 2px accent outline,
// dim low-saturation backdrop of the focused game, quick-resume row, clock and
// controller indicator. No gradients, no glows, no shadows, no emoji.
// Own files only: this file + src/css/ps-home.css. Replaces the registered "home" view.
(() => {
  Object.assign(I18N.ar, {
    psGames: 'ألعاب', psLibrary: 'المكتبة', psSettings: 'الإعدادات', psResume: 'كمّل لعب',
    psPad: 'الدراع اتوصل', psNoPad: 'وصّل دراع ودوس أي زرار فيه',
    psHint: 'الأسهم تتحرك · Enter أو A العب · Y التفاصيل · LB/RB الشاشات', psLastNever: '', psSearch: 'دوّر على لعبة...', psNoResults: 'مفيش نتايج للبحث ده.',
    psAll: 'كل الألعاب', psFav: 'مفضلة', psFavOn: 'في المفضلة', psCats: 'الأجهزة', psPlays: (n) => `${n} مرة لعب`,
  });
  Object.assign(I18N.en, {
    psGames: 'Games', psLibrary: 'Library', psSettings: 'Settings', psResume: 'Resume',
    psPad: 'Controller connected', psNoPad: 'No controller',
    psHint: 'Arrows move · Enter or A play · Y details · LB/RB screens', psLastNever: '', psSearch: 'Search games...', psNoResults: 'No results for this search.',
    psAll: 'All games', psFav: 'Favorite', psFavOn: 'Favorited', psCats: 'Systems', psPlays: (n) => `${n} plays`,
  });
  const esc = (s) => GH.esc(s);
  const t = (k) => GH.t(k) || k;
  const bidi = (s) => /\p{Script=Arabic}/u.test(String(s)) ? `<bdi>${esc(s)}</bdi>` : `<bdi dir="ltr">${esc(s)}</bdi>`;
  const art = (g) => GH.covers.artStyle(g);
  // Hero backdrop: the focused game's art fills the screen (PS5-style). Without a cover,
  // fall back to a soft gradient in the system's color over navy so the hero never looks empty.
  const sysColor = (id) => { const s = (GH.state.systems || []).find((x) => x.id === id); return (s && s.color) || '#2f8cff'; };
  const grad = (g) => `linear-gradient(155deg, ${sysColor(g.system)}5c, rgba(2,24,63,0) 66%), linear-gradient(25deg, ${sysColor(g.system)}3d, rgba(2,24,63,0) 58%)`;
  // Box art from the cover sources is small (~512 px), so a known-small cover is drawn at
  // its real height over the same gradient instead of being stretched blurry fullscreen.
  // The natural size is measured once per cover (measureHero); until then art fills as before.
  const blurCache = new Map(); // cover path -> tiny pre-blurred data URL (no live filter)
  const heroFitCache = new Map(); // cover path -> 'fill' | 'natural'
  const bgArt = (g) => {
    // 1. the game's own screenshot (libretro snap, downloaded with the cover) when there is one;
    if (g.snap && GH.fileUrl) return `background-image:url('${GH.fileUrl(g.snap)}'), ${grad(g)};background-size:cover, cover;background-position:center, center;background-repeat:no-repeat, no-repeat;background-color:var(--ds-bg)`;
    if (!g.cover) return `background-image:${grad(g)};background-color:var(--ds-bg)`;
    const a = art(g); // "background-image:url('...')"
    if (heroFitCache.get(g.cover) !== 'natural') return a; // big cover: fills the screen as it is
    // 2. small cover: the same art enlarged to fill, lightly blurred (the 40x53 pre-blur keeps colours true), light navy tint.
    const bl = blurCache.get(g.cover);
    if (bl) return `background-image:linear-gradient(rgba(2,24,63,.3), rgba(2,24,63,.3)), url('${bl}'), ${grad(g)};background-size:cover, cover, cover;background-position:center, center 30%, center;background-repeat:no-repeat, no-repeat, no-repeat;background-color:var(--ds-bg)`;
    return `background-image:${grad(g)};background-color:var(--ds-bg)`;
  };
  function measureHero(g, bg) {
    if (!g || !g.cover || heroFitCache.has(g.cover) || !bg || typeof Image === 'undefined') return;
    const cover = g.cover;
    const url = GH.covers.coverUrl(g);
    if (!url) { heroFitCache.set(cover, 'fill'); return; }
    const im = new Image();
    im.onload = () => {
      heroFitCache.set(cover, GH.covers.heroFit(im.naturalWidth));
      try { const c = document.createElement('canvas'); c.width = 40; c.height = 53; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, 40, 53); blurCache.set(cover, c.toDataURL('image/jpeg', 0.8)); } catch (e) { /* keep the gradient backdrop */ }
      const cur = list[idx];
      if (bg.isConnected && cur && cur.cover === cover) bg.style.cssText = bgArt(cur);
    };
    im.onerror = () => heroFitCache.set(cover, 'fill');
    im.src = url;
  }
  const initial = (g) => g.cover ? '' : esc(GH.covers.initial(g.title));
  const padIcon = (size) => GH.icon ? GH.icon('gamepad', { size }) : '';
  const playIcon = (size) => GH.icon ? GH.icon('play', { size }) : '';
  let idx = 0, list = [], padOn = false, clockTimer = null, raf = null, query = '', sysFilter = '';
  const norm = (s) => (window.ZGUx && window.ZGUx.normSearch ? window.ZGUx.normSearch(s) : String(s || '').toLowerCase());
  // Games visible under the current search: recents first, then the rest by title.
  function shownGames() {
    let games = GH.state.games.filter(g => !g.hidden);
    if (sysFilter) games = games.filter(g => g.system === sysFilter);
    const qn = norm(query).trim();
    const shown = qn ? games.filter(g => norm(g.title).includes(qn)) : games;
    const recent = shown.filter(g => g.last).sort((a, b) => b.last - a.last);
    const rest = shown.filter(g => !g.last).sort((a, b) => a.title.localeCompare(b.title));
    return { games, shown, recent, rest };
  }
  const rtl = () => GH.state.settings.lang === 'ar';
  // لعبة النهارده (src/ui/gameday.js) draws itself into this slot; without the module the home is unchanged.
  const gdSlot = () => (GH.gameDay ? GH.gameDay.html() : '');
  const clock = () => new Date().toLocaleTimeString(rtl() ? 'ar-EG-u-nu-latn' : 'en-GB', { hour: '2-digit', minute: '2-digit' });
  // "لعبتها آخر مرة امبارح" style line. Arabic plurals per VOICE; numbers in the locale's digits.
  const num = (n) => n.toLocaleString(rtl() ? 'ar-EG-u-nu-latn' : 'en-GB');
  function lastLine(g) {
    if (!g.last) return '';
    const mins = Math.max(1, Math.round((Date.now() - g.last) / 60000));
    const ar = rtl();
    let rel;
    if (mins < 60) rel = ar ? (mins === 1 ? 'من دقيقة' : mins === 2 ? 'من دقيقتين' : mins <= 10 ? `من ${num(mins)} دقايق` : `من ${num(mins)} دقيقة`) : `${mins} min ago`;
    else if (mins < 60 * 24) { const h = Math.round(mins / 60); rel = ar ? (h === 1 ? 'من ساعة' : h === 2 ? 'من ساعتين' : h <= 10 ? `من ${num(h)} ساعات` : `من ${num(h)} ساعة`) : `${h} h ago`; }
    else if (mins < 60 * 48) rel = ar ? 'امبارح' : 'yesterday';
    else { const d = Math.round(mins / (60 * 24)); rel = ar ? (d === 2 ? 'من يومين' : d <= 10 ? `من ${num(d)} أيام` : `من ${num(d)} يوم`) : `${d} days ago`; }
    return (ar ? 'لعبتها آخر مرة ' : 'Last played ') + rel;
  }

  function render() {
    const S = GH.state;
    if (!S || !Array.isArray(S.games)) return '<div class="zps"></div>';
    const { games, recent, rest } = shownGames();
    if (!games.length) return `<div class="zps" dir="${rtl() ? 'rtl' : 'ltr'}"><div class="zps-empty"><h2>${t('noGames')}</h2><p>${t('noGamesHint')}</p><button class="btn" data-view="settings">${t('goSettings')}</button></div></div>`;
    list = recent.concat(rest);
    if (idx >= list.length) idx = 0;
    const g = list[idx];
    const tiles = list.map(tileHtml).join('');
    const resume = recent.slice(0, 4).map(x => `<button class="zps-mini" data-id="${esc(x.id)}"><span class="zps-mart" style="${art(x)}"></span><span class="zps-mtitle">${esc(x.title)}</span></button>`).join('');
    return `<div class="zps" dir="${rtl() ? 'rtl' : 'ltr'}">
      <div class="zps-bg" id="zpsBg" style="${bgArt(g)}"></div><div class="zps-scrim"></div>
      <header class="zps-top">
        <nav class="zps-tabs"><button class="on">${t('psGames')}</button><button data-view="library">${t('psLibrary')}</button><button data-view="systems">${t('psSystems')}</button><button data-view="settings">${t('psSettings')}</button></nav>
        <input class="field zps-search" id="zpsSearch" type="search" placeholder="${esc(t('psSearch'))}" value="${esc(query)}" aria-label="${esc(t('psSearch'))}">
        <div class="zps-status"><span class="zps-greet">${esc(GH.greet ? GH.greet() : '')}</span><span class="zps-pad${padOn ? ' on' : ''}" id="zpsPad">${padIcon(16)}<span>${esc(padLabel())}</span></span><b id="zpsClock">${clock()}</b></div>
      </header>
      <main class="zps-main">
        <section class="zps-info" id="zpsInfo">${info(g)}</section>
        <div class="zps-cats" id="zpsCats">${pillsHtml()}</div>
        ${gdSlot()}
        <h2 class="zps-shelf">${t("psLibrary")}</h2><div class="zps-rail" id="zpsRail">${tiles}</div>
      </main>
      ${resume ? `<footer class="zps-resume"><h3>${t('psResume')}</h3><div class="zps-resume-row">${resume}</div></footer>` : ''}
      <div class="zps-hint" id="zpsHint">${hintBar()}</div></div>`;
  }
  // One hint set only, for the device used last (pad glyphs or keyboard keys), never both.
  // The pad status comes from GH.input (getGamepads is stubbed for every other script).
  let padSeen = null;
  const padLabel = () => (GH.input && GH.input.connected ? `${t('psPad')}${GH.input.padName ? ': ' + GH.input.padName : ''}` : t('psNoPad'));
  function syncPad() {
    const on = !!(GH.input && GH.input.connected); const key = on + '|' + (GH.input && GH.input.padName);
    if (key === padSeen) return; padSeen = key; padOn = on;
    const el = document.getElementById('zpsPad'); if (el) { el.classList.toggle('on', on); el.innerHTML = `${padIcon(16)}<span>${esc(padLabel())}</span>`; }
  }
  const hintBar = () => (GH.input && GH.input.hintsHtml ? GH.input.hintsHtml(['confirm', 'fav', ['prev', 'f4a_prev'], ['next', 'f4a_next']]) : esc(t('psHint')));
  if (GH.input && GH.input.onChange) GH.input.onChange(() => { syncPad(); const h = document.getElementById('zpsHint'); if (h) h.innerHTML = hintBar(); });
  const tileHtml = (x, i) => `<button class="zps-tile${i === idx ? ' on' : ''}" data-i="${i}" aria-label="${esc(x.title)}">
      <span class="zps-art${x.cover ? '' : ' nocover'}" style="${x.cover ? art(x) : `background-image:${grad(x)};background-color:var(--ds-surface)`}">${x.cover ? '' : `<span class="zps-ph">${bidi(x.title)}</span>`}<span class="zps-badge">${esc(GH.sysName(x.system))}</span></span><span class="zps-tt">${bidi(x.title)}</span></button>`;
  const info = (g) => `<div class="zps-hero">
    <div class="zps-herometa"><span class="zps-herobadge">${esc(GH.sysName(g.system))}</span>${g.plays ? `<span class="zps-heroplays">${esc(t('psPlays')(num(g.plays)))}</span>` : ''}</div>
    <h1>${bidi(g.title)}</h1>
    ${g.last ? `<div class="zps-last">${esc(lastLine(g))}</div>` : ''}
    <div class="zps-act"><button class="btn zps-play" data-play="${esc(g.id)}">${playIcon(16)} ${t('hmPlayNow')}</button><button class="btn ghost" data-open="${esc(g.id)}">${t('hmDetails')}</button><button class="btn ghost" data-fav="${esc(g.id)}">${g.fav ? t('psFavOn') : t('psFav')}</button></div>
  </div>`;
  // System pills: an all-games pill plus one pill per system present in the library.
  function pillsHtml() {
    const present = [...new Set(GH.state.games.filter(g => !g.hidden).map(g => g.system))];
    const pill = (id, label) => `<button class="zps-pill${sysFilter === id ? ' on' : ''}" data-sys="${esc(id)}">${esc(label)}</button>`;
    return pill('', t('psAll')) + present.map(id => pill(id, GH.sysName(id))).join('');
  }

  const TABS = ['home', 'library', 'systems', 'settings'];
  function tabStep(d) { const cur = TABS.indexOf((GH.currentView && GH.currentView()) || 'home'); const n = TABS[(cur + d + TABS.length) % TABS.length]; if (n !== 'home') GH.go(n); }
  async function fav(id) { await GH.invoke('game:patch', id, { fav: !((list.find(x => x.id === id) || {}).fav) }); await GH.refresh(); }

  async function play(id) {
    if (GH.preflight) { const pf = await GH.invoke('g2:preflight', id); if (pf && !pf.ok) { GH.preflight.show(id, pf.problems || []); return; } }
    const r = await GH.launchGame(id);
    if (r && r.declined) return;
    if (!r || !r.ok) { GH.toast(t('errSpawn')); return; }
    const g = list.find(x => x.id === id); GH.toast(`${t('started')}: ${g ? g.title : ''}`); await GH.refresh();
  }

  function focus(root, i, smooth) {
    if (i < 0 || i >= list.length) return;
    idx = i; const g = list[i];
    root.querySelectorAll('.zps-tile').forEach((el, k) => el.classList.toggle('on', k === i));
    const el = root.querySelector(`.zps-tile[data-i="${i}"]`);
    if (el) el.scrollIntoView({ inline: 'center', block: 'nearest', behavior: smooth ? 'smooth' : 'auto' });
    const old = root.querySelector('#zpsBg');
    if (old) { // cross-fade: the new backdrop fades in over the old one, which is removed once covered
      const nb = document.createElement('div'); nb.className = 'zps-bg in'; nb.id = 'zpsBg'; nb.style.cssText = bgArt(g);
      old.removeAttribute('id'); old.after(nb);
      const layers = root.querySelectorAll('.zps-bg'); for (let k = 0; k < layers.length - 2; k++) layers[k].remove();
      setTimeout(() => { if (old.isConnected) old.remove(); }, 420);
      measureHero(g, nb);
    }
    const inf = root.querySelector('#zpsInfo'); if (inf) { inf.innerHTML = info(g); wireInfo(root); }
  }
  // Rebuild the rail after a search edit: same ordering as render, focus back on the first match.
  function rebuildRail(root) {
    const { recent, rest } = shownGames();
    list = recent.concat(rest);
    idx = 0;
    const rail = root.querySelector('#zpsRail');
    const inf = root.querySelector('#zpsInfo');
    if (!list.length) { rail.innerHTML = `<div class="zps-noresults">${esc(t('psNoResults'))}</div>`; if (inf) inf.innerHTML = ''; const bg = root.querySelector('#zpsBg'); if (bg) bg.style.cssText = ''; return; }
    rail.innerHTML = list.map(tileHtml).join('');
    rail.querySelectorAll('.zps-tile').forEach(b => { b.onclick = () => (Number(b.dataset.i) === idx ? play(list[idx].id) : focus(root, Number(b.dataset.i), true)); });
    focus(root, 0, false);
  }
  function wireInfo(root) {
    root.querySelectorAll('[data-play]').forEach(b => { b.onclick = () => play(b.dataset.play); });
    root.querySelectorAll('[data-open]').forEach(b => { b.onclick = () => GH.openModal(b.dataset.open); });
    root.querySelectorAll('[data-fav]').forEach(b => { b.onclick = () => fav(b.dataset.fav); });
  }
  function wirePills(root) {
    root.querySelectorAll('.zps-pill').forEach(b => { b.onclick = () => { sysFilter = b.dataset.sys; root.querySelectorAll('.zps-pill').forEach(x => x.classList.toggle('on', x === b)); rebuildRail(root); }; });
  }
  function bind(root) {
    const r = root.querySelector('.zps'); if (!r) return;
    wireInfo(root); wirePills(root);
    if (GH.gameDay) GH.gameDay.bind(root);
    if (GH.modes) GH.modes.bind(root);
    root.querySelectorAll('.zps-tile').forEach(b => { b.onclick = () => (Number(b.dataset.i) === idx ? play(list[idx].id) : focus(root, Number(b.dataset.i), true)); });
    root.querySelectorAll('.zps-mini').forEach(b => { b.onclick = () => play(b.dataset.id); });
    const si = root.querySelector('#zpsSearch');
    if (si) si.oninput = () => { query = si.value; rebuildRail(root); };
    focus(root, idx, false);
    clearInterval(clockTimer); clockTimer = setInterval(() => { const c = document.getElementById('zpsClock'); if (c) c.textContent = clock(); else clearInterval(clockTimer); }, 20000);
    r.tabIndex = 0;
    document.onkeydown = (e) => {
      if (!document.getElementById('zpsRail') || document.querySelector('.modal-backdrop,#modal .dlg,.f3-dlg,.ds-layer')) return;
      if (/INPUT|TEXTAREA/.test(e.target.tagName)) return; // typing in the search box is not tile navigation
      const fwd = rtl() ? 'ArrowLeft' : 'ArrowRight'; // first tile is on the right in RTL
      if (e.key === fwd) { focus(root, Math.min(idx + 1, list.length - 1), true); e.preventDefault(); }
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { focus(root, Math.max(idx - 1, 0), true); e.preventDefault(); }
      else if (e.key === 'Enter' && !/BUTTON|INPUT/.test(e.target.tagName)) { play(list[idx].id); }
      else if (e.key.toLowerCase() === 'y') GH.openModal(list[idx].id);
      else if (e.key.toLowerCase() === 'f') fav(list[idx].id);
      else if (e.key.toLowerCase() === 'q') tabStep(-1);
      else if (e.key.toLowerCase() === 'e') tabStep(1);
    };
    // Gamepad actions arrive through the f4 input layer: own them here so one d-pad press moves
    // exactly one tile instead of wandering over pills/minis as plain DOM focus.
    GH.screenNav = (action) => {
      if (!document.getElementById('zpsRail') || document.querySelector('.modal-backdrop,#modal .dlg,.f3-dlg,.ds-layer')) return false;
      const fwdA = rtl() ? 'left' : 'right';
      if (action === fwdA) { focus(root, Math.min(idx + 1, list.length - 1), true); return true; }
      if (action === 'left' || action === 'right') { focus(root, Math.max(idx - 1, 0), true); return true; }
      if ((action === 'confirm' || action === 'play') && list[idx]) { play(list[idx].id); return true; }
      if (action === 'fav' && list[idx]) { fav(list[idx].id); return true; }
      return false; // up/down: free positional movement (pills, resume minis)
    };
    // gamepad: d-pad / left stick, A = play, Y = details
    cancelAnimationFrame(raf); let last = 0, held = {};
    const poll = (ts) => {
      if (!document.getElementById('zpsRail')) return;
      const p = (navigator.getGamepads && [...navigator.getGamepads()].find(Boolean)) || null;
      syncPad();
      if (p && ts - last > 160) {
        const b = (n) => p.buttons[n] && p.buttons[n].pressed, ax = p.axes[0] || 0;
        const padFwd = rtl() ? (b(14) || ax < -.6) : (b(15) || ax > .6);
        const padBack = rtl() ? (b(15) || ax > .6) : (b(14) || ax < -.6);
        if (padBack) { focus(root, Math.max(idx - 1, 0), true); last = ts; }
        else if (padFwd) { focus(root, Math.min(idx + 1, list.length - 1), true); last = ts; }
        if (b(0) && !held.a) play(list[idx].id); held.a = b(0);
        if (b(3) && !held.y) GH.openModal(list[idx].id); held.y = b(3);
        if (b(2) && !held.x) fav(list[idx].id); held.x = b(2);
        if (b(4) && !held.lb) tabStep(-1); held.lb = b(4);
        if (b(5) && !held.rb) tabStep(1); held.rb = b(5);
      }
      raf = requestAnimationFrame(poll);
    };
    raf = requestAnimationFrame(poll);
  }
  GH.homeFilter = (id) => { sysFilter = id || ''; idx = 0; query = ''; };
  GH.views = GH.views.filter(v => v.id !== 'home');
  // Home is the PS5 rail in rail/tv modes. In grid/list modes the mode switch must not be a
  // dead control: the home screen hands over to the library view, which renders those modes.
  const ps5 = () => !GH.modes || ['rail', 'tv'].includes(GH.modes.current());
  const lib = () => GH.views.find(v => v.id === 'library');
  GH.registerView({
    id: 'home', icon: 'home', label: (tt) => tt('home'),
    render: () => (ps5() ? render() : (lib() ? lib().render() : render())),
    bind: (root) => { if (ps5() || !lib()) { bind(root); return; } if (lib().bind) lib().bind(root); },
  });
})();
