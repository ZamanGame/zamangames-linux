// F1 Library views: filter bar, collections & tags, list view, chunked rendering, alphabet jump bar.
// Owner: frontend package F1. Loaded after app.js; talks to the core only through window.GH.
// Pure helpers are exported for node --test (tests/library.test.js); the UI boots only in a browser.

const F1 = (() => {
  const CHUNK = 120; // cards appended per batch (keeps DOM small for 5,000+ games)
  const LS_KEY = 'gh.library.v1';

  // First letter bucket for the alphabet jump bar. Arabic and Latin letters map to
  // themselves (Latin upper-cased); digits and anything else map to '#'.
  function letterOf(title) {
    const m = String(title || '').match(/[\p{L}\p{N}]/u);
    if (!m) return '#';
    const c = m[0];
    if (/\p{N}/u.test(c)) return '#';
    return c.toUpperCase();
  }

  const cmpFor = (sort) => ({
    title: (a, b) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' }),
    recent: (a, b) => (b.last || 0) - (a.last || 0),
    plays: (a, b) => (b.plays || 0) - (a.plays || 0),
    size: (a, b) => (b.size || 0) - (a.size || 0),
  }[sort] || ((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' })));

  // filters: { system, fav, played ('all'|'played'|'unplayed'), tag, collection }
  function applyFilters(games, filters, data) {
    const f = filters || {};
    let list = games.filter(g => !g.hidden);
    if (f.system && f.system !== 'all') list = list.filter(g => g.system === f.system);
    if (f.fav) list = list.filter(g => g.fav);
    if (f.played === 'played') list = list.filter(g => (g.plays || 0) > 0 || (g.seconds || 0) > 0);
    else if (f.played === 'unplayed') list = list.filter(g => !g.plays && !g.seconds);
    if (f.tag) list = list.filter(g => ((data.tags || {})[g.id] || []).includes(f.tag));
    if (f.collection) list = list.filter(g => (((data.collections || {})[f.collection]) || []).includes(g.id));
    return list;
  }

  // Distinct letters of a sorted list, in order of first appearance (jump bar order).
  function lettersOf(sortedList) {
    const seen = new Map();
    for (let i = 0; i < sortedList.length; i++) {
      const L = letterOf(sortedList[i].title);
      if (!seen.has(L)) seen.set(L, i);
    }
    return seen; // letter -> first index
  }

  const defaultData = () => ({
    viewMode: 'list', sort: 'title',
    filters: { system: 'all', fav: false, played: 'all', tag: '', collection: '' },
    tags: {}, collections: {},
  });

  function loadData(storageLike) {
    try {
      const raw = storageLike.getItem(LS_KEY);
      if (!raw) return defaultData();
      const d = JSON.parse(raw);
      const base = defaultData();
      return {
        viewMode: d.viewMode === 'grid' ? 'grid' : 'list',
        sort: ['title', 'recent', 'plays', 'size'].includes(d.sort) ? d.sort : 'title',
        filters: { ...base.filters, ...(d.filters || {}) },
        tags: d.tags && typeof d.tags === 'object' ? d.tags : {},
        collections: d.collections && typeof d.collections === 'object' ? d.collections : {},
      };
    } catch { return defaultData(); }
  }

  return { CHUNK, LS_KEY, letterOf, cmpFor, applyFilters, lettersOf, defaultData, loadData };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = F1;

if (typeof window !== 'undefined' && window.GH) (() => {
  const GH = window.GH;
  const esc = GH.esc;

  Object.assign(I18N.ar, {
    f1Library: 'المكتبة', f1AllSystems: 'كل الأجهزة', f1FavsOnly: 'المفضلة بس',
    f1PlayedAll: 'الكل', f1Played: 'اتلعبت', f1Unplayed: 'ماتلعبتش',
    f1Tag: 'كلمة مميزة', f1AllTags: 'كل الكلمات', f1Collection: 'مجموعة', f1AllCollections: 'كل المجموعات',
    f1Grid: 'شبكة', f1List: 'قائمة', f1Jump: 'روح للحرف', f1CoverSize: 'حجم الغلاف',
    f1Tags: 'الكلمات المميزة', f1AddTag: 'ضيف كلمة', f1Add: 'ضيف',
    f1Collections: 'المجموعات', f1NewCollection: 'مجموعة جديدة...', f1NoCollections: 'لسه مفيش مجموعات. اعمل واحدة تحت.',
    f1Count: n => (n === 1 ? 'لعبة واحدة' : n === 2 ? 'لعبتين' : n >= 3 && n <= 10 ? `${n} ألعاب` : `${n} لعبة`), f1NoMatch: 'مالقيتش ألعاب بالاختيارات دي', f1ClearFilters: 'امسح الاختيارات',
    f1TagAdded: 'الكلمات اتحفظت', f1ColAdded: 'المجموعات اتحفظت',
    f1PadHint: 'بالكيبورد: الأسهم تتحرك و Enter يفتح اللعبة · بالدراع: الأسهم أو العصا تتحرك، A يلعب، Y التفاصيل، B يرجع',
  });
  Object.assign(I18N.en, {
    f1Library: 'Library', f1AllSystems: 'All systems', f1FavsOnly: 'Favorites only',
    f1PlayedAll: 'All', f1Played: 'Played', f1Unplayed: 'Unplayed',
    f1Tag: 'Tag', f1AllTags: 'All tags', f1Collection: 'Collection', f1AllCollections: 'All collections',
    f1Grid: 'Grid', f1List: 'List', f1Jump: 'Jump by letter', f1CoverSize: 'Cover size',
    f1Tags: 'Tags', f1AddTag: 'Add a tag', f1Add: 'Add',
    f1Collections: 'Collections', f1NewCollection: 'New collection...', f1NoCollections: 'No collections yet. Create one below.',
    f1Count: n => `${n} games`, f1NoMatch: 'No games match these filters', f1ClearFilters: 'Clear filters',
    f1TagAdded: 'Tags saved', f1ColAdded: 'Collections saved',
    f1PadHint: 'Keyboard: arrows move, Enter opens the game · Gamepad: d-pad or stick moves, A plays, Y details, B back',
  });

  let data = F1.loadData(window.localStorage);
  if (typeof data.coverSize !== 'number') data.coverSize = 10; // card width in rem
  const save = () => { try { window.localStorage.setItem(F1.LS_KEY, JSON.stringify(data)); } catch {} };

  const t = (k) => GH.t(k);
  const bidi = (s) => /\p{Script=Arabic}/u.test(String(s)) ? `<bdi>${esc(s)}</bdi>` : `<bdi dir="ltr">${esc(s)}</bdi>`;
  const artStyle = (g) => GH.covers.artStyle(g);
  const initial = (g) => g.cover ? '' : esc(GH.covers.initial(g.title));
  function fmtTime(sec) {
    return window.ZGUx.fmtDuration(sec, GH.state.settings.lang, t('hours'), t('minutes'));
  }
  const allTags = () => [...new Set(Object.values(data.tags).flat())].sort((a, b) => a.localeCompare(b));
  const colNames = () => Object.keys(data.collections).sort((a, b) => a.localeCompare(b));
  // Effective layout: the shared display-mode switch wins; tv renders as grid
  // underneath the big-picture overlay.
  const mode = () => (GH.modes ? GH.modes.current() : (data.viewMode === 'grid' ? 'grid' : 'list'));

  // ---- rendering -----------------------------------------------------------
  let shown = 0;        // how many cards are currently in the DOM
  let current = [];     // filtered + sorted list for this render
  let observer = null;

  function cardHtml(g, idx) {
    return `<div class="card" tabindex="0" data-id="${g.id}" data-f1-idx="${idx}" role="button">
      <button class="star ${g.fav ? 'on' : ''}" data-fav="${g.id}" tabindex="-1" aria-label="fav">${GH.icon ? GH.icon('star', { size: 14, fill: g.fav }) : ''}</button>
      <div class="art" style="${artStyle(g)}"><span class="zcov-init">${initial(g)}</span><span class="badge">${GH.sysIcon ? GH.sysIcon(g.system, {size:14}) : ''}${esc(GH.sysName(g.system))}</span></div>
      <div class="meta"><div class="t" title="${esc(g.title)}">${bidi(g.title)}</div>
      <div class="s">${g.seconds ? esc(fmtTime(g.seconds)) : (g.plays ? esc(t('plays')) + ' ' + g.plays : t('never'))}${(data.tags[g.id] || []).length ? ' · ' + data.tags[g.id].map(x => '#' + esc(x)).join(' ') : ''}</div></div></div>`;
  }
  function rowHtml(g, idx) {
    return `<div class="card f1row" tabindex="0" data-id="${g.id}" data-f1-idx="${idx}" role="button">
      <div class="f1thumb" style="${artStyle(g)}"><span class="zcov-init">${initial(g)}</span></div>
      <div class="f1rowmain"><div class="t" title="${esc(g.title)}">${bidi(g.title)}</div>
        <div class="s">${esc(GH.sysName(g.system))}${g.seconds ? ' · ' + fmtTime(g.seconds) : (g.plays ? ' · ' + esc(t('plays')) + ' ' + g.plays : '')}${(data.tags[g.id] || []).map(x => ' · #' + esc(x)).join('')}</div></div>
      <button class="star f1rowstar ${g.fav ? 'on' : ''}" data-fav="${g.id}" tabindex="-1" aria-label="fav">${GH.icon ? GH.icon('star', { size: 14, fill: g.fav }) : ''}</button></div>`;
  }
  const itemHtml = (g, idx) => mode() === 'list' ? rowHtml(g, idx) : cardHtml(g, idx);

  function appendChunk(root) {
    const box = root.querySelector('#f1Items');
    const more = root.querySelector('#f1More');
    if (!box || !more) return;
    const slice = current.slice(shown, shown + F1.CHUNK);
    const frag = document.createElement('template');
    frag.innerHTML = slice.map((g, i) => itemHtml(g, shown + i)).join('');
    box.insertBefore(frag.content, more);
    shown += slice.length;
    if (shown >= current.length) more.remove();
  }

  function filterBarHtml() {
    const f = data.filters;
    const opt = (v, label, sel) => `<option value="${esc(v)}" ${v === sel ? 'selected' : ''}>${esc(label)}</option>`;
    const slider = mode() !== 'list' && mode() !== 'rail' ? `<label class="f1size"><span class="f1size-lbl">${esc(t('f1CoverSize'))}</span>
      <input type="range" class="f1range" data-f1-size min="7" max="14" step="0.5" value="${data.coverSize}"></label>` : '';
    return `<div class="f1bar">
      <select class="f1ctl" data-f1="system" aria-label="${esc(t('systems'))}">
        ${opt('all', t('f1AllSystems'), f.system)}${shownSystems().map(s => opt(s.id, GH.sysName(s.id), f.system)).join('')}</select>
      <button class="btn ghost sm f1fav ${f.fav ? 'f1on' : ''}" data-f1="fav" aria-pressed="${f.fav}">${GH.icon ? GH.icon('star', { size: 12 }) + ' ' : ''}${esc(t('f1FavsOnly'))}</button>
      <select class="f1ctl" data-f1="played" aria-label="${esc(t('playTime'))}">
        ${opt('all', t('f1PlayedAll'), f.played)}${opt('played', t('f1Played'), f.played)}${opt('unplayed', t('f1Unplayed'), f.played)}</select>
      ${allTags().length ? `<select class="f1ctl" data-f1="tag" aria-label="${esc(t('f1Tag'))}">
        ${opt('', t('f1AllTags'), f.tag)}${allTags().map(x => opt(x, '#' + x, f.tag)).join('')}</select>` : ''}
      ${colNames().length ? `<select class="f1ctl" data-f1="collection" aria-label="${esc(t('f1Collection'))}">
        ${opt('', t('f1AllCollections'), f.collection)}${colNames().map(x => opt(x, x, f.collection)).join('')}</select>` : ''}
      <select class="f1ctl" data-f1="sort" aria-label="${esc(t('sortTitle'))}">
        ${['title', 'recent', 'plays', 'size'].map(s => opt(s, t({ title: 'sortTitle', recent: 'sortRecent', plays: 'sortPlays', size: 'sortSize' }[s]), data.sort)).join('')}</select>
      <span class="f1spacer"></span>
      ${slider}
      <span class="f1count">${esc(I18N[GH.state.settings.lang].f1Count(current.length))}</span>
      </div>`;
  }

  function jumpBarHtml(letters) {
    if (letters.size < 5) return ''; // a one-letter index is noise
    return `<div class="f1jump" role="navigation" aria-label="${esc(t('f1Jump'))}">${[...letters.keys()].map(L => `<button class="f1j" data-f1-jump="${esc(L)}">${esc(L)}</button>`).join('')}</div>`;
  }

  // Rail mode: one horizontal shelf per system (Playnite/ES-DE system rows),
  // current filters still applied, current sort kept inside each shelf.
  // Same list the sidebar shows: systems with games or picked in the wizard.
  function shownSystems() {
    const S = GH.state, c = {};
    (S.games || []).filter((g) => !g.hidden).forEach((g) => { c[g.system] = (c[g.system] || 0) + 1; });
    return window.ZGUx ? window.ZGUx.navSystems(S.systems || [], c, (S.settings.f3 || {}).devices) : (S.systems || []);
  }
  function railHtml() {
    const bySys = GH.state.systems
      .map(s => ({ s, list: current.filter(g => g.system === s.id) }))
      .filter(x => x.list.length);
    if (!bySys.length) return '';
    return bySys.map(({ s, list }) => `<section class="f1shelf">
      <h3 class="f1shelf-h">${GH.sysIcon ? GH.sysIcon(s.id, { size: 16 }) : ''}${esc(GH.sysName(s.id))} <small class="f1shelf-c">${list.length}</small></h3>
      <div class="f1shelf-row">${list.slice(0, 30).map((g) => cardHtml(g, current.indexOf(g))).join('')}</div>
    </section>`).join('');
  }

  function render() {
    const games = GH.state.games || [];
    current = F1.applyFilters(games, data.filters, data).sort(F1.cmpFor(data.sort));
    shown = 0;
    const m = mode();
    let body;
    if (!current.length) {
      body = !games.length
        ? `<div class="empty"><h3>${esc(t('noGames'))}</h3><p>${esc(t('noGamesHint'))}</p><button class="btn" data-view="settings">${esc(t('goSettings'))}</button> <button class="btn ghost" data-view="help">${esc(t('noGamesHelp'))}</button></div>`
        : `<div class="empty"><h3>${esc(t('f1NoMatch'))}</h3><button class="btn" data-f1="clear">${esc(t('f1ClearFilters'))}</button></div>`;
    } else if (m === 'rail') {
      body = `<div id="f1Items" class="f1rail">${railHtml()}</div>`;
    } else {
      const letters = F1.lettersOf(current);
      const cls = m === 'list' ? 'f1list' : 'grid';
      body = `<div id="f1Items" class="${cls}" style="--f1-cw:${data.coverSize}rem"><div id="f1More" class="f1more"></div></div>${jumpBarHtml(letters)}`;
    }
    return `<div class="f1lib"><h2 class="f1title">${esc(t('f1Library'))}</h2>${filterBarHtml()}<div class="f1wrap">${body}</div><div class="f1padhint">${esc(t('f1PadHint'))}</div></div>`;
  }

  function jumpTo(root, letter) {
    const idx = F1.lettersOf(current).get(letter);
    if (idx == null) return;
    while (shown <= idx && root.querySelector('#f1More')) appendChunk(root); // render far enough
    const el = root.querySelector(`[data-f1-idx="${idx}"]`);
    if (el) { el.scrollIntoView({ block: 'start' }); el.focus({ preventScroll: true }); }
  }

  function bind(root) {
    if (observer) { observer.disconnect(); observer = null; }
    appendChunk(root); // first batch (no-op in rail mode: #f1More absent)
    const more = root.querySelector('#f1More');
    if (more) {
      observer = new IntersectionObserver((es) => {
        if (es.some(e => e.isIntersecting)) appendChunk(root);
      }, { root: root.closest('#content') || null,
        // rootMargin takes px or % only: derive px from the live root size so the prefetch
        // distance scales with the UI scale like the rest of the layout (37.5rem).
        rootMargin: Math.round(37.5 * parseFloat(getComputedStyle(document.documentElement).fontSize)) + 'px' });
      observer.observe(more);
    }
    if (GH.modes) GH.modes.bind(root);
    // Property assignment (not addEventListener): bind() runs again on the same
    // #content element after every render, so listeners would stack.
    root.querySelectorAll('select[data-f1]').forEach(sel => sel.onchange = () => {
      const k = sel.dataset.f1;
      if (k === 'sort') data.sort = sel.value;
      else data.filters[k] = sel.value;
      save(); GH.render();
    });
    const range = root.querySelector('[data-f1-size]');
    if (range) {
      range.oninput = () => { const box = root.querySelector('#f1Items'); if (box) box.style.setProperty('--f1-cw', range.value + 'rem'); };
      range.onchange = () => { data.coverSize = +range.value; save(); };
      range.onkeydown = (e) => e.stopPropagation();
    }
    root.querySelectorAll('button[data-f1]').forEach(b => b.onclick = () => {
      const k = b.dataset.f1;
      if (k === 'fav') data.filters.fav = !data.filters.fav;
      else if (k === 'clear') data.filters = F1.defaultData().filters;
      else return;
      save(); GH.render();
    });
    root.querySelectorAll('[data-f1-jump]').forEach(j => j.onclick = () => jumpTo(root, j.dataset.f1Jump));
  }

  GH.registerView({ id: 'library', icon: 'folder', label: (tt) => tt('f1Library'), render, bind });

  // ---- game detail: tags + collections section -----------------------------
  GH.registerModalSection((g) => ({
    html: `<div class="f1modal">
      <div class="f1msec"><div class="lbl">${esc(t('f1Tags'))}</div>
        <div class="f1chips">${(data.tags[g.id] || []).map(x => `<span class="f1chip">#${esc(x)}<button class="f1x" data-f1-untag="${esc(x)}" aria-label="x">×</button></span>`).join('')}</div>
        <div class="f1tagadd"><input class="field" id="f1TagIn" placeholder="${esc(t('f1AddTag'))}"><button class="btn ghost sm" id="f1TagAdd">${esc(t('f1Add'))}</button></div></div>
      <div class="f1msec"><div class="lbl">${esc(t('f1Collections'))}</div>
        <div class="f1cols">${colNames().length ? colNames().map(c => `<label class="f1col"><input type="checkbox" data-f1-col="${esc(c)}" ${(data.collections[c] || []).includes(g.id) ? 'checked' : ''}> ${esc(c)}</label>`).join('') : `<span class="hint">${esc(t('f1NoCollections'))}</span>`}</div>
        <div class="f1tagadd"><input class="field" id="f1ColIn" placeholder="${esc(t('f1NewCollection'))}"><button class="btn ghost sm" id="f1ColAdd">${esc(t('f1Add'))}</button></div></div></div>`,
    bind(root) {
      const rerender = () => { save(); GH.render(); GH.openModal(g.id); };
      root.querySelector('#f1TagAdd').onclick = () => {
        const v = root.querySelector('#f1TagIn').value.trim().replace(/^#+/, '');
        if (!v) return;
        const arr = data.tags[g.id] || (data.tags[g.id] = []);
        if (!arr.includes(v)) arr.push(v);
        GH.toast(t('f1TagAdded')); rerender();
      };
      root.querySelectorAll('[data-f1-untag]').forEach(b => b.onclick = () => {
        data.tags[g.id] = (data.tags[g.id] || []).filter(x => x !== b.dataset.f1Untag);
        if (!data.tags[g.id].length) delete data.tags[g.id];
        rerender();
      });
      root.querySelector('#f1ColAdd').onclick = () => {
        const v = root.querySelector('#f1ColIn').value.trim();
        if (!v) return;
        (data.collections[v] || (data.collections[v] = []));
        if (!data.collections[v].includes(g.id)) data.collections[v].push(g.id);
        GH.toast(t('f1ColAdded')); rerender();
      };
      root.querySelectorAll('[data-f1-col]').forEach(c => c.onchange = () => {
        const arr = data.collections[c.dataset.f1Col] || (data.collections[c.dataset.f1Col] = []);
        const i = arr.indexOf(g.id);
        if (c.checked && i < 0) arr.push(g.id);
        if (!c.checked && i >= 0) arr.splice(i, 1);
        save(); GH.toast(t('f1ColAdded'));
      });
    },
  }));

  // Exposed for the E2E hook and tests-in-browser.
  GH.libraryF1 = { data: () => data, save, reset: () => { data = F1.defaultData(); data.coverSize = 10; save(); GH.render(); } };
})();
