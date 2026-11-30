// F4: Big Picture overlay. One horizontal shelf per system, big focused cover, controller-driven search keyboard.
// Pure helpers are exported for unit tests. Needs src/ui/input.js loaded first.
(function (root) {
  'use strict';
  const norm = (typeof window !== 'undefined' && window.ZGUx && window.ZGUx.normSearch) || (s => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه'));
  // Build shelves: Continue playing, Favorites, then one per system that has games. Search replaces them with one results shelf.
  function buildShelves(games, systems, query, names) {
    const byTitle = (a, b) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' });
    const q = norm(query).trim();
    if (q) return [{ id: 'results', kind: 'results', games: games.filter(g => norm(g.title).includes(q)).sort(byTitle) }];
    const out = [];
    const recent = games.filter(g => g.last).sort((a, b) => b.last - a.last).slice(0, 12);
    if (recent.length) out.push({ id: 'recent', kind: 'recent', games: recent });
    const favs = games.filter(g => g.fav).sort(byTitle);
    if (favs.length) out.push({ id: 'favs', kind: 'favs', games: favs });
    for (const s of systems) { const l = games.filter(g => g.system === s.id).sort(byTitle); if (l.length) out.push({ id: s.id, kind: 'system', system: s, games: l }); }
    return out;
  }
  const OSK = {
    en: ['1234567890'.split(''), 'qwertyuiop'.split(''), 'asdfghjkl'.split(''), 'zxcvbnm'.split('')],
    ar: ['ضصثقفغعهخحج'.split(''), 'شسيبلاتنمكط'.split(''), 'ئءؤرىةوزظد'.split(''), '1234567890'.split('')],
  };
  // Long lists: how many tiles fit in one screen of a row, and where a page jump lands.
  // Screen-right is index+1 in LTR and index-1 in RTL, same rule as stepIndex in input.js.
  function perPage(rowWidth, tileWidth, gap) { const n = Math.floor((rowWidth + gap) / Math.max(1, tileWidth + gap)); return Math.max(1, n - 1); }
  function pageIndex(i, len, dir, per, rtl) {
    if (!len) return -1;
    const delta = (dir === 'right' ? 1 : -1) * (rtl ? -1 : 1) * Math.max(1, per);
    return Math.max(0, Math.min(len - 1, i + delta));
  }
  // Back button inside the shelves: first go back to the first tile, then leave. Returns the next step.
  function backStep(s) {
    if (s.osk) return 'closeKeyboard';
    if (s.query) return 'clearSearch';
    if (s.header) return 'leaveHeader';
    if (s.row > 0 || s.col > 0) return 'toStart';
    return 'exit';
  }
  const HEADER = ['f4Search', 'f4Exit'];
  // Move along the header (search, needs, exit). Screen-right is index+1 in LTR.
  function headerStep(i, dir, rtl) { return Math.max(0, Math.min(HEADER.length - 1, i + (dir === 'right' ? 1 : -1) * (rtl ? -1 : 1))); }
  const api = { norm, buildShelves, OSK, perPage, pageIndex, backStep, headerStep, HEADER };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  if (!root.GH || !root.GH.input) return;

  const GH = root.GH, doc = root.document, T = k => GH.t(k), E = s => GH.esc(s);
  const rtl = () => doc.documentElement.dir === 'rtl';
  const step = (i, len, dir, r) => Math.max(0, Math.min(len - 1, i + (dir === 'right' ? 1 : -1) * (r ? -1 : 1)));
  const reduced = () => doc.documentElement.classList.contains('f4-reduce');
  const hue = (s) => { let h = 0; for (const c of s) h = (h * 31 + c.codePointAt(0)) % 360; return h; };
  const art = (g, sys) => GH.covers ? GH.covers.artStyle(g, sys) : (g.cover ? `background-image:url('${GH.fileUrl(g.cover)}')` : '');
  const initials = g => g.cover ? '' : E(GH.covers ? GH.covers.initial(g.title) : [...g.title.replace(/[^\p{L}\p{N} ]/gu, '').trim()].slice(0, 1).join('').toUpperCase());
  const fmtTime = (sec) => window.ZGUx.fmtDuration(sec, doc.documentElement.lang, T('hours'), T('minutes'));
  const fmtDate = ms => ms ? new Date(ms).toLocaleDateString(doc.documentElement.lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { dateStyle: 'medium' }) : T('never');

  const el = doc.createElement('div');
  el.id = 'f4bp'; el.className = 'f4-hidden'; el.setAttribute('role', 'region');
  doc.body.appendChild(el);

  let shelves = [], row = 0, col = 0, focusId = null, query = '', osk = null, hdr = -1; // osk = {lang, r, c}; hdr = focused header button or -1
  let live = null;

  const sysOf = id => GH.state.systems.find(s => s.id === id);
  const shelfTitle = s => s.kind === 'gameday' ? T('zgdTitle') : s.kind === 'recent' ? T('f4Recent') : s.kind === 'favs' ? T('f4Favs') : s.kind === 'results' ? T('f4Results') : GH.sysName(s.id);
  const cur = () => (shelves[row] && shelves[row].games[col]) || null;
  const active = () => doc.body.classList.contains('bp') && !el.classList.contains('f4-hidden');

  function tileHtml(g, ri, ci) {
    const sys = sysOf(g.system);
    return `<button class="f4-tile" role="listitem" tabindex="-1" data-id="${E(g.id)}" data-r="${ri}" data-c="${ci}" aria-label="${E(g.title)}, ${E(GH.sysName(g.system))}${g.fav ? ', ' + E(T('favorites')) : ''}">
      <span class="f4-art" style="${art(g, sys)}">${initials(g)}</span><span class="f4-name">${E(g.title)}</span>${g.fav ? '<span class="f4-star" aria-hidden="true">' + (GH.icon ? GH.icon('star', { size: 16, fill: true }) : '') + '</span>' : ''}</button>`;
  }
  function oskHtml() {
    if (!osk) return '';
    const rows = OSK[osk.lang].map((r, ri) => `<div class="f4-krow">${r.map((k, ci) => `<button class="f4-key" tabindex="-1" data-kr="${ri}" data-kc="${ci}" data-k="${E(k)}">${E(k)}</button>`).join('')}</div>`);
    const ctl = ['f4Lang', 'f4Space', 'f4Del', 'f4Done'].map((k, ci) => `<button class="f4-key f4-wide" tabindex="-1" data-kr="${OSK[osk.lang].length}" data-kc="${ci}" data-kctl="${k}">${E(T(k))}</button>`);
    return `<div class="f4-osk" role="group" aria-label="${E(T('f4Keyboard'))}" dir="${osk.lang === 'ar' ? 'rtl' : 'ltr'}">${rows.join('')}<div class="f4-krow">${ctl.join('')}</div></div>`;
  }
  function render() {
    const S = GH.state; if (!S) return;
    // keep focus on the same game across re-renders
    shelves = buildShelves(S.games, S.systems, query);
    // لعبة النهارده (src/ui/gameday.js): the first shelf of the day, never inside search results.
    if (!query && GH.gameDay) { const gd = GH.gameDay.game(); if (gd) shelves.unshift({ id: 'gameday', kind: 'gameday', games: [gd] }); }
    if (focusId) { outer: for (let r = 0; r < shelves.length; r++) { const c = shelves[r].games.findIndex(g => g.id === focusId); if (c >= 0) { row = r; col = c; break outer; } } }
    row = Math.max(0, Math.min(row, shelves.length - 1)); col = Math.max(0, Math.min(col, (shelves[row] ? shelves[row].games.length : 1) - 1));
    const l = S.settings.lang;
    el.setAttribute('aria-label', T('bigPicture'));
    el.dir = l === 'ar' ? 'rtl' : 'ltr'; el.lang = l;
    const shelvesHtml = shelves.length ? shelves.map((s, ri) => `<section class="f4-shelf" data-shelf="${ri}" aria-label="${E(shelfTitle(s))}">
        <h2 class="f4-sh">${s.kind === 'recent' ? (GH.icon ? GH.icon('clock', { size: 20 }) : '') : s.kind === 'favs' ? (GH.icon ? GH.icon('star', { size: 20 }) : '') : s.kind === 'results' ? (GH.icon ? GH.icon('search', { size: 20 }) : '') : ''}${s.system ? `<i class="f4-dot" style="background:${E(s.system.color)}"></i>` : ''} ${E(shelfTitle(s))} <small>${s.kind === 'gameday' ? E(T('zgdWhy')) : E(T('f4Items')(s.games.length))}</small>${s.kind === 'gameday' && GH.gameDay && GH.gameDay.shuffle ? `<button class="f4-gd-shuf" data-gd-shuffle tabindex="-1">${E(T('zgdShuffle'))}</button>` : ''}</h2>
        <div class="f4-row" role="list">${s.games.map((g, ci) => tileHtml(g, ri, ci)).join('')}</div></section>`).join('')
      : `<div class="f4-empty" role="status">${query ? E(T('f4NoResults')) : E(T('f4Empty'))}</div>`;
    el.innerHTML = `<div class="f4-bg" aria-hidden="true"></div>
      <header class="f4-top"><div class="f4-brand">${GH.icon ? GH.icon('gamepad', { size: 24 }) : ''}<span>${E(T('brand'))}</span></div>
        <button class="f4-q" id="f4Search" tabindex="-1" aria-label="${E(T('search'))}">${GH.icon ? GH.icon('search', { size: 18 }) : ''}<span>${query ? E(query) : E(T('search'))}</span>${osk ? '<i class="f4-caret"></i>' : ''}</button>
        <div class="f4-clock" id="f4Clock" aria-hidden="true"></div>
        <button class="f4-exit" id="f4Exit" tabindex="-1" aria-label="${E(T('f4Exit'))}">${GH.icon ? GH.icon('close', { size: 18 }) : 'X'}</button></header>
      <div class="f4-hero" id="f4Hero" aria-hidden="true"></div>
      <div class="f4-shelves" id="f4Shelves">${shelvesHtml}</div>
      ${oskHtml()}
      <footer class="f4-foot" id="f4Foot"></footer><div class="f4-live" aria-live="polite" id="f4Live"></div>`;
    live = el.querySelector('#f4Live');
    el.querySelector('#f4Exit').onclick = () => exit();
    el.querySelector('#f4Search').onclick = () => { hdr = -1; osk = osk ? null : { lang: l === 'ar' ? 'ar' : 'en', r: 0, c: 0 }; render(); focusNow(); };
    el.querySelectorAll('.f4-tile').forEach(b => b.onclick = () => { row = +b.dataset.r; col = +b.dataset.c; osk = null; focusNow(); GH.openModal(b.dataset.id); });
    el.querySelectorAll('.f4-key').forEach(b => b.onclick = () => pressKey(b));
    // لعبة النهارده: "غيّرها" swaps today's pick and redraws the shelf in place.
    el.querySelectorAll('[data-gd-shuffle]').forEach(b => b.onclick = (ev) => { if (ev) ev.stopPropagation(); if (GH.gameDay) GH.gameDay.shuffle(); render(); focusNow(true); });
    hints(); clock(); focusNow(true);
  }
  function hints() {
    const f = el.querySelector('#f4Foot'); if (!f) return;
    f.innerHTML = osk ? GH.input.hintsHtml(['confirm', 'back', 'search']) : hdr >= 0 ? GH.input.hintsHtml(['confirm', 'back', { pad: 'D-Pad', key: null, label: 'f4a_move' }]) : GH.input.hintsHtml(['confirm', 'play', 'fav', 'prev', 'next', { pad: 'RS', key: null, label: 'f4a_shelf' }, 'search', 'back']);
  }
  function clock() { const c = el.querySelector('#f4Clock'); if (c) c.textContent = new Date().toLocaleTimeString(doc.documentElement.lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { hour: '2-digit', minute: '2-digit' }); }
  setInterval(() => { if (active()) clock(); }, 20000);

  function hero(g) {
    const h = el.querySelector('#f4Hero'); if (!h) return;
    if (!g) { h.innerHTML = ''; return; }
    const sys = sysOf(g.system);
    el.style.setProperty('--f4-accent', sys ? sys.color : '#7c5cff');
    h.innerHTML = `<div class="f4-cover" style="${art(g, sys)}">${initials(g)}</div>
      <div class="f4-info"><span class="f4-sys" style="--f4sysc:${E(sys ? sys.color : '#555')}">${E(GH.sysName(g.system))}</span>
        <h1>${E(g.title)}</h1>
        <p>${E(T('f4Played'))}: <b>${E(g.seconds ? fmtTime(g.seconds) : T('never'))}</b> &nbsp;·&nbsp; ${E(T('f4Last'))}: <b>${E(fmtDate(g.last))}</b>${g.fav ? ' &nbsp;·&nbsp; ' + (GH.icon ? GH.icon('star', { size: 14, fill: true }) : '') : ''}</p></div>`;
  }
  function focusNow(initial) {
    const modalUp = !!(GH.dialog && GH.dialog.count() > 0);
    if (osk) { hero(cur()); const k = el.querySelector(`.f4-key[data-kr="${osk.r}"][data-kc="${osk.c}"]`); el.querySelectorAll('.f4-key').forEach(x => x.tabIndex = -1); if (k) { k.tabIndex = 0; if (!modalUp) k.focus({ preventScroll: true }); } return; }
    if (hdr >= 0) { hero(cur()); el.querySelectorAll('.f4-tile.f4-on').forEach(x => { x.classList.remove('f4-on'); x.tabIndex = -1; }); const h = el.querySelector('#' + HEADER[hdr]); if (h && !modalUp) h.focus({ preventScroll: true }); hints(); return; }
    const g = cur(); hero(g);
    el.querySelectorAll('.f4-tile.f4-on').forEach(x => { x.classList.remove('f4-on'); x.tabIndex = -1; });
    if (!g) { el.querySelector('#f4Search')?.focus(); return; }
    focusId = g.id;
    const t = el.querySelector(`.f4-tile[data-r="${row}"][data-c="${col}"]`); if (!t) return;
    t.classList.add('f4-on'); t.tabIndex = 0; if (!modalUp) t.focus({ preventScroll: true });
    const beh = reduced() || initial ? 'auto' : 'smooth';
    t.scrollIntoView({ inline: 'center', block: 'nearest', behavior: beh });
    const sec = t.closest('.f4-shelf'), box = el.querySelector('#f4Shelves');
    if (sec && box) box.scrollTo({ top: sec.offsetTop - 4, behavior: beh });
  }
  function pressKey(b) {
    if (b.dataset.kctl) {
      const k = b.dataset.kctl;
      if (k === 'f4Lang') { osk.lang = osk.lang === 'ar' ? 'en' : 'ar'; osk.r = 0; osk.c = 0; render(); return; }
      if (k === 'f4Space') type(' '); else if (k === 'f4Del') type('\b'); else if (k === 'f4Done') { osk = null; render(); }
      return;
    }
    type(b.dataset.k);
  }
  function type(ch) {
    query = ch === '\b' ? query.slice(0, -1) : (query + ch).slice(0, 40); row = 0; col = 0; focusId = null;
    const keep = osk ? { ...osk } : null; render(); if (keep) { osk = keep; focusNow(); }
  }
  function oskMove(dir) {
    const rows = OSK[osk.lang].length + 1; const len = r => r === OSK[osk.lang].length ? 4 : OSK[osk.lang][r].length;
    if (dir === 'up') { osk.r = Math.max(0, osk.r - 1); osk.c = Math.min(osk.c, len(osk.r) - 1); }
    else if (dir === 'down') { if (osk.r < rows - 1) { osk.r++; osk.c = Math.min(osk.c, len(osk.r) - 1); } else { osk = null; render(); return; } }
    else osk.c = step(osk.c, len(osk.r), dir, osk.lang === 'ar');
    focusNow();
  }
  function move(dir) {
    if (!shelves.length) return;
    if (dir === 'left' || dir === 'right') { col = step(col, shelves[row].games.length, dir, rtl()); }
    else { const nr = Math.max(0, Math.min(shelves.length - 1, row + (dir === 'down' ? 1 : -1))); if (nr === row && dir === 'up') { hdr = 0; focusNow(); return; } row = nr; col = Math.min(col, shelves[row].games.length - 1); }
    focusNow();
  }
  function act(a, e) {
    if (osk) {
      if (['up', 'down', 'left', 'right'].includes(a)) return oskMove(a);
      if (a === 'confirm') { el.querySelector(`.f4-key[data-kr="${osk.r}"][data-kc="${osk.c}"]`)?.click(); return; }
      if (a === 'back' || a === 'search' || a === 'menu') { if (a === 'back' && e && e.key === 'Backspace') return type('\b'); osk = null; render(); return; }
      return;
    }
    if (hdr >= 0) { // header buttons: search, exit
      if (a === 'left' || a === 'right') { hdr = headerStep(hdr, a, rtl()); return focusNow(); }
      if (a === 'down') { hdr = -1; return focusNow(); }
      if (a === 'confirm') { el.querySelector('#' + HEADER[hdr])?.click(); return; }
      if (a === 'back') { hdr = -1; return focusNow(); }
      if (a === 'menu') return exit();
      return;
    }
    const g = cur();
    switch (a) {
      case 'up': case 'down': case 'left': case 'right': return move(a);
      case 'confirm': if (g) GH.openModal(g.id); return;
      case 'play': if (g) { GH.openModal(g.id); doc.getElementById('mPlay')?.click(); } return;
      case 'fav': if (g) GH.invoke('game:patch', g.id, { fav: !g.fav }).then(() => GH.refresh()); return;
      case 'prev': case 'next': case 'scrollLeft': case 'scrollRight': { // page inside the shelf
        if (!shelves[row]) return; const dirn = (a === 'next' || a === 'scrollRight') ? 'right' : 'left';
        col = pageIndex(col, shelves[row].games.length, dirn, pageSize(), rtl()); focusNow(); return; }
      case 'scrollUp': case 'scrollDown': { if (!shelves.length) return; row = Math.max(0, Math.min(shelves.length - 1, row + (a === 'scrollDown' ? 1 : -1))); col = Math.min(col, shelves[row].games.length - 1); focusNow(); return; }
      case 'search': hdr = -1; osk = { lang: rtl() ? 'ar' : 'en', r: 0, c: 0 }; render(); return;
      case 'back': {
        const st = backStep({ osk, query, header: hdr >= 0, row, col });
        if (st === 'clearSearch') { query = ''; focusId = null; row = 0; col = 0; render(); }
        else if (st === 'toStart') { row = 0; col = 0; focusId = null; focusNow(); }
        else exit();
        return; }
      case 'menu': exit(); return;
    }
  }
  function pageSize() { const t = el.querySelector('.f4-tile'), r = el.querySelector('.f4-row'); if (!t || !r) return 4; const gap = parseFloat(root.getComputedStyle(r).columnGap) || 0; return perPage(r.clientWidth - 2 * parseFloat(root.getComputedStyle(r).paddingInlineStart || 0), t.offsetWidth, gap); }
  function exit() { if (doc.body.classList.contains('bp')) doc.getElementById('btnBp')?.click(); }
  function show(on) {
    const app = doc.getElementById('app');
    if (on) { el.classList.remove('f4-hidden'); app.setAttribute('inert', ''); app.setAttribute('aria-hidden', 'true'); render(); }
    else { el.classList.add('f4-hidden'); app.removeAttribute('inert'); app.removeAttribute('aria-hidden'); osk = null; query = ''; hdr = -1; setTimeout(() => doc.querySelector('.card')?.focus(), 80); }
  }
  let rz; root.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (active()) focusNow(true); }, 120); });
  GH.input.setTarget({ active, act, typing: () => !!osk, type });
  GH.input.onChange(() => { if (active()) hints(); });
  new MutationObserver(() => { const on = doc.body.classList.contains('bp'); if (on !== !el.classList.contains('f4-hidden')) show(on); }).observe(doc.body, { attributes: true, attributeFilter: ['class'] });
  // dialogs above the overlay: keep the overlay out of the tab order and screen reader tree while one is open
  new MutationObserver(() => { const open = !!(GH.dialog && GH.dialog.count() > 0); if (open) el.setAttribute('inert', ''); else el.removeAttribute('inert'); })
    .observe(doc.body, { childList: true, subtree: true });
  // GH hook the core toggle may call; the body.bp observer above makes it optional.
  GH.bigPicture = { pageSize, isActive: active, render: () => { if (active()) render(); }, enter: () => { if (!doc.body.classList.contains('bp')) doc.getElementById('btnBp')?.click(); }, exit };
  GH.onRender(() => { if (active() && !osk) { const keepOsk = osk; render(); } else if (active()) { /* keep typing state */ } });
})(typeof window !== 'undefined' ? window : globalThis);
