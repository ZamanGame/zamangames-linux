(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // Extension API for feature modules in src/ui/*.js (see docs/EXTENDING.md).
  const GH = window.GH = { views: [], modalSections: [], settingsSections: [], renderHooks: [],
    registerView(v) { GH.views.push(v); }, registerModalSection(fn) { GH.modalSections.push(fn); },
    registerSettingsSection(group, fn) { if (typeof group === 'function') { fn = group; group = 'advanced'; } GH.settingsSections.push({ group, fn }); }, onRender(fn) { GH.renderHooks.push(fn); } };
  // Renderer errors and broken promises land in the main-process hang log (main/applog.js),
  // so "the app froze" comes with evidence.
  window.addEventListener('error', (e) => { try { window.api.invoke('app:log', 'error', { msg: e.message, src: (e.filename || '') + ':' + (e.lineno || 0) }); } catch { /* never break */ } });
  window.addEventListener('unhandledrejection', (e) => { try { window.api.invoke('app:log', 'rejection', { msg: String((e.reason && (e.reason.stack || e.reason.message)) || e.reason || '') }); } catch { /* never break */ } });
  let S = null;           // state from main
  let view = 'home';      // home | all | fav | settings | <systemId>
  let settingsTab = 'general'; // active settings tab, remembered across re-renders
  let query = '', sort = 'title';
  const t = (k) => I18N[S.settings.lang][k];
  const sysName = (id) => I18N[S.settings.lang].sys[id];
  const parseArgs = (str) => { const out = []; const re = /"([^"]*)"|(\S+)/g; let m; while ((m = re.exec(str))) out.push(m[1] ?? m[2]); return out; };
  const fmtArgs = (arr) => arr.map(a => /\s/.test(a) ? `"${a}"` : a).join(' ');
  const hue = (s) => { let h = 0; for (const c of s) h = (h * 31 + c.codePointAt(0)) % 360; return h; };
  function artStyle(g, sys) {
    return GH.covers ? GH.covers.artStyle(g, sys)
      : (g.cover ? `background-image:url('${fileUrl(g.cover)}')` : 'background-color:#0b2a52');
  }
  const sysOf = (id) => S.systems.find(s => s.id === id);

  function fmtTime(sec) {
    return window.ZGUx.fmtDuration(sec, S.settings.lang, t('hours'), t('minutes'));
  }
  function fmtDate(ms) {
    if (!ms) return t('never');
    return new Date(ms).toLocaleString(S.settings.lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' });
  }
  function toast(msg, sticky, ms) {
    const el = $('#toast'); el.textContent = msg; el.classList.remove('hidden');
    clearTimeout(toast.t); if (!sticky || ms) toast.t = setTimeout(() => el.classList.add('hidden'), ms || 3200);
  }
  // Toast with one action button (undo); stays a little longer so it can be reached.
  function toastAction(msg, label, fn) {
    const el = $('#toast'); el.textContent = msg + ' '; el.classList.remove('hidden');
    const b = document.createElement('button'); b.className = 'btn ghost sm'; b.textContent = label;
    b.onclick = async () => { el.classList.add('hidden'); clearTimeout(toast.t); try { await fn(); } catch { /* none */ } };
    el.appendChild(b); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.add('hidden'), 8000);
  }
  const fileUrl = (p) => 'file:///' + p.replace(/\\/g, '/').split('/').map((x, i) => i === 0 && /^[A-Za-z]:$/.test(x) ? x : encodeURIComponent(x).replace(/['()]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())).join('/').replace(/^\/+/, '');

  function applyLang() {
    const l = S.settings.lang;
    document.documentElement.lang = l; document.documentElement.dir = l === 'ar' ? 'rtl' : 'ltr';
    $('#brandName').textContent = t('brand'); document.title = t('brand');
    $('#search').placeholder = t('search');
    $('#btnScan').textContent = t('scan');
    $('#btnSettings').innerHTML = t('settings');
    $('#btnBp').innerHTML = t('bigPicture');
    $('#sort').innerHTML = [['title', 'sortTitle'], ['recent', 'sortRecent'], ['plays', 'sortPlays'], ['size', 'sortSize']]
      .map(([v, k]) => `<option value="${v}" ${sort === v ? 'selected' : ''}>${t(k)}</option>`).join('');
  }

  function renderNav() {
    const counts = {}; S.games.forEach(g => counts[g.system] = (counts[g.system] || 0) + 1);
    // Views pass an icon-pack name; tolerate ready-made markup or a plain character too.
    const navIcon = (ic) => {
      if (!ic) return '';
      if (/[<&]/.test(ic)) return ic;
      return (window.GH && GH.icon ? GH.icon(ic, { size: 16 }) : '') || (/[^\w-]/.test(ic) ? esc(ic) : '');
    };
    const sysIdsNav = (S.systems || []).map(x => x.id);
    const navOn = (id) => { const handed = view === 'home' && GH.modes && !['rail', 'tv'].includes(GH.modes.current()); if (id === 'catalog') return handed || ['catalog', 'library', 'systems'].includes(view) || sysIdsNav.includes(view); return !handed && view === id; };
    const item = (id, icon, label, cnt, color) => `<button class="navbtn ${navOn(id) ? 'active' : ''}" data-view="${id}">
      ${color ? `<span class="dot" style="background:${color}"></span>` : `<span>${navIcon(icon)}</span>`}<span>${esc(label)}</span>${cnt != null ? `<span class="cnt">${window.ZGUx.numAr(cnt, S.settings.lang)}</span>` : ''}</button>`;
    // Grouped sidebar: play items first, then systems, then tools (collapsible groups; state remembered).
    const PLAYVIEWS = ['catalog'];
    const navViews = GH.views.filter(v => v.id !== 'home' && v.id !== 'all' && v.id !== 'fav'); // home/all/fav are hardcoded above; a registered 'home' view replaces the renderer, not the nav entry
    const playViews = navViews.filter(v => PLAYVIEWS.includes(v.id));
    const tvNavOn = !!(GH.modes && GH.modes.current() === 'tv') || document.body.classList.contains('bp');
    const toolViews = navViews.filter(v => !PLAYVIEWS.includes(v.id) && !['library', 'systems'].includes(v.id)).sort((a, b) => (a.id === 'help') - (b.id === 'help'));
    let grp = {}; try { grp = JSON.parse(localStorage.getItem('zg.navgrp') || '{}'); } catch (e) { grp = {}; }
    const sysIds = S.systems.map(s => s.id);
    const grpOpen = (k, ids, defOpen) => grp[k] != null ? grp[k] : (ids.includes(view) ? true : defOpen);
    const sysOpen = grpOpen('sys', sysIds, true);
    // TV mode: the devices entry opens the systems page directly, no sub-list.
    const tvNav = !!(GH.modes && GH.modes.current() === 'tv') || document.body.classList.contains('bp');
    const grpHtml = (key, label, inner, isOpen, hasActive) => `<details class="navgrp" data-navgrp="${key}"${isOpen ? ' open' : ''}><summary class="navgrp-sum${hasActive ? ' active' : ''}">${esc(label)}</summary>${inner}</details>`;
    $('#nav').innerHTML = item('home', 'home', t('home'))
      + playViews.map(v => item(v.id, v.icon || 'grid', v.label(t))).join('')
      + toolViews.map(v => item(v.id, v.icon || 'grid', v.label(t))).join(''); // tools render as plain buttons (no group) since only Help remains
    // Accordion: one open group at a time so the sidebar never overflows at 800px height.
    $('#nav').querySelectorAll('details.navgrp').forEach(d => d.addEventListener('toggle', () => {
      let g = {}; try { g = JSON.parse(localStorage.getItem('zg.navgrp') || '{}'); } catch (e) { g = {}; }
      g[d.dataset.navgrp] = d.open; try { localStorage.setItem('zg.navgrp', JSON.stringify(g)); } catch (e) { /* best effort */ }
      if (d.open) $('#nav').querySelectorAll('details.navgrp').forEach(o => { if (o !== d) o.open = false; });
    }));
    $('#btnSettings').classList.toggle('active', view === 'settings');
    document.querySelector('#nav .navbtn.active')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }

  GH.cardHtml = (g) => cardHtml(g);
  function cardHtml(g) {
    const sys = sysOf(g.system);
    const bg = artStyle(g, sys);
    const initials = g.cover ? '' : esc([...g.title.replace(/[^\p{L}\p{N} ]/gu, '').trim()].slice(0, 2).join('').toUpperCase());
    return `<div class="card" tabindex="0" data-id="${g.id}" role="button">
      <button class="star ${g.fav ? 'on' : ''}" data-fav="${g.id}" tabindex="-1" aria-label="fav">${GH.icon ? GH.icon('star', { size: 14, fill: g.fav }) : ''}</button>
      <div class="art" style="${bg}">${initials}<span class="badge">${esc(sysName(g.system))}</span></div>
      <div class="meta"><div class="t" title="${esc(g.title)}">${esc(g.title)}</div>
      <div class="s">${g.seconds ? (GH.icon ? GH.icon('clock', { size: 12 }) + '&nbsp;' : '') + fmtTime(g.seconds) : t('never')}</div></div></div>`;
  }
  const empty = (icon, h, p, btn) => `<div class="empty"><div class="big">${icon}</div><h3>${h}</h3><p>${p}</p>${btn || ''}</div>`;

  function filtered() {
    let list = S.games.slice();
    if (view === 'fav') list = list.filter(g => g.fav);
    else if (S.systems.some(s => s.id === view)) list = list.filter(g => g.system === view);
    const norm = (window.ZGUx && window.ZGUx.normSearch) || ((s) => String(s || '').toLowerCase());
    const q = norm(query).trim();
    if (q) list = list.filter(g => norm(g.title).includes(q));
    const cmp = { title: (a, b) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' }),
      recent: (a, b) => b.last - a.last, plays: (a, b) => b.plays - a.plays, size: (a, b) => b.size - a.size }[sort];
    return list.sort(cmp);
  }

  function renderGrid() {
    const list = filtered();
    const isSys = S.systems.some(s2 => s2.id === view);
    const head = isSys ? `<div class="sysbar"><button class="btn ghost sm" data-view="catalog">${t('backSystems')}</button><h2>${esc(sysName(view))}</h2></div>` : '';
    if (!list.length && query.trim() && (S.games || []).length) return head + empty(GH.icon ? GH.icon('search', { size: 56, color: 'var(--accent)' }) : '', t('noResults'), t('noResultsHint'), `<button class="btn" data-clear-search>${t('clearSearch')}</button>`);
    if (!list.length) return head + empty(GH.icon ? GH.icon('gamepad', { size: 56, color: 'var(--accent)' }) : '', t('noGames'), t('noGamesHint'), `<button class="btn" data-view="settings">${t('goSettings')}</button> <button class="btn ghost" data-view="help">${t('noGamesHelp')}</button>`);
    const title = view === 'fav' ? t('favorites') : view === 'all' ? t('all') : sysName(view);
    return (isSys ? `<div class="sysbar"><button class="btn ghost sm" data-view="catalog">${t('backSystems')}</button></div>` : '') + `<h2>${esc(title)} <small style="color:var(--mute);font-weight:400;margin-inline-start:0.625rem">${I18N[S.settings.lang].nGames(list.length)}</small></h2><div class="grid">${list.map(cardHtml).join('')}</div>`;
  }

  function pill(ok, yes, no) { return `<span class="pill ${ok ? 'ok' : 'bad'}">${ok ? yes : no}</span>`; }
  let secBinds = [];
  function renderSettings() {
    secBinds = [];
    const st = S.settings;
    // Registered sections land in named groups so the page is a few clear panels, not a wall.
    const secs = { general: [], library: [], graphics: [], controls: [], backup: [], advanced: [] };
    GH.settingsSections.forEach(({ group, fn }) => { const r = fn(); if (r) (secs[group] || secs.advanced).push(r); });
    const sub = (list) => list.map((r) => { const i = secBinds.length; secBinds.push(r.bind || null); return `<div class="subsec" data-sec="${i}">${r.html}</div>`; }).join('');
    const emus = S.emulators.map(e => {
      const p = S.emuStatus[e.id];
      return `<div class="frow"><div class="lbl">${esc(e.name)}</div>
        <input class="field" data-emu="${e.id}" value="${esc(st.emulators[e.id]?.path || p || '')}" placeholder="C:\\...\\${esc(e.name)}.exe">
        <button class="btn ghost sm" data-pick-emu="${e.id}">${t('browse')}</button>
        <button class="btn ghost sm" data-detect="${e.id}">${t('detect')}</button></div>
        <div style="margin:-0.25rem 0 0.25rem ${0}px">${pill(!!p, t('found'), t('missing'))}</div>`;
    }).join('');
    const systems = S.systems.map(s => {
      const c = st.systems[s.id] || {}; const b = S.bios[s.id];
      return `<details class="sysblock sysacc"><summary><span class="dot" style="display:inline-block;width:0.625rem;height:0.625rem;border-radius:50%;background:${s.color};margin-inline-end:0.5rem"></span>${esc(sysName(s.id))}</summary>
        <div class="frow"><div>${t('romsDir')}</div><input class="field" data-sys="${s.id}" data-key="romsDir" value="${esc(c.romsDir || '')}"><button class="btn ghost sm" data-pick-sys="${s.id}:romsDir">${t('browse')}</button></div>
        ${GH.padLayoutHtml ? GH.padLayoutHtml(s.id) : ''}
        ${b ? `<details class="adv"><summary>${t('advOpts')}</summary>
        <div class="frow"><div>${t('biosDir')}</div><input class="field" data-sys="${s.id}" data-key="biosDir" value="${esc(c.biosDir || '')}"><button class="btn ghost sm" data-pick-sys="${s.id}:biosDir">${t('browse')}</button></div>
        <div style="margin-bottom:0.25rem">${pill(b.found > 0, `${b.found} ${t('biosOk')}`, c.biosDir ? t('biosMissing') : t('notSet'))}</div></details>` : ''}</details>`;
    }).join('');
    // Settings tabs: one short screen per topic instead of one long page. Backup stays
    // next to the everyday choices (data protection in sight); everything heavy
    // (folders, graphics, pads, emulator paths, the converter) gets its own tab.
    const panels = {
      general: () => `<div class="panel"><h3>${t('general')}</h3><div class="toggle"><label>${t('language')}</label>
        <select id="setLang"><option value="ar" ${st.lang === 'ar' ? 'selected' : ''}>العربية</option><option value="en" ${st.lang === 'en' ? 'selected' : ''}>English</option></select></div>
        <label class="toggle"><input type="checkbox" id="setFs" ${st.fullscreen ? 'checked' : ''}> ${t('fullscreen')}</label>
        <p class="hint">${t('fullscreenHint')}</p>
        <label class="toggle"><input type="checkbox" id="setTv" ${st.tvOnLaunch !== false ? 'checked' : ''}> ${t('tvOnLaunch')}</label>
        <p class="hint">${t('tvOnLaunchHint')}</p>
        ${sub(secs.general)}</div>
      ${secs.backup.length ? `<div class="panel"><h3>${t('setGrpBak')}</h3>${sub(secs.backup)}</div>` : ''}
      <div class="panel" id="about"><h3>${t('about')}</h3>
        <div style="font-size:1.25rem;font-weight:700;margin:0.375rem 0">${esc(BRAND.name[S.settings.lang])}</div>
        <div class="hint" style="margin:0">${esc(BRAND.slogan)}</div>
        <div class="hint" style="margin:0">${t('version')} ${esc(S.version)}</div>
        ${S.logFile ? `<div class="hint" style="margin:0.25rem 0 0">${t('logHint')} <a href="#" id="logOpen" dir="ltr">${esc(S.logFile)}</a></div>` : ''}
        <div style="margin-top:0.625rem">${esc(BRAND.copyright)}</div>
        <div style="display:flex;justify-content:center;align-items:center;gap:0.5rem;margin:0.625rem 0;font-weight:700"><svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" fill="#E53935"><path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 2.9 5 6.2 5c2 0 3.3 1 3.8 2 .5-1 1.8-2 3.8-2 3.3 0 5.3 3.4 3.8 6.8C19.5 16.4 12 21 12 21z"/></svg><span>${esc(BRAND.dedicationNames[0])}</span><svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" fill="#E53935"><path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 2.9 5 6.2 5c2 0 3.3 1 3.8 2 .5-1 1.8-2 3.8-2 3.3 0 5.3 3.4 3.8 6.8C19.5 16.4 12 21 12 21z"/></svg><span>${esc(BRAND.dedicationNames[1])}</span><svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" fill="#E53935"><path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 2.9 5 6.2 5c2 0 3.3 1 3.8 2 .5-1 1.8-2 3.8-2 3.3 0 5.3 3.4 3.8 6.8C19.5 16.4 12 21 12 21z"/></svg></div>
        <details class="adv"><summary>${t('setLic')}</summary>
        <div class="hint" style="margin:0.125rem 0 0.125rem">${esc(BRAND.country[S.settings.lang])} · ${t('rights')}</div>
        <div class="hint" style="margin:0 0 0.5rem">${t('noticeOnly')}${BRAND.contactEmail ? ` · ${t('contact')}: <span dir="ltr">${esc(BRAND.contactEmail)}</span>` : ''}</div>
        <div class="hint" style="margin:0">${t('noContent')}</div>
        <div class="hint" style="margin:0.5rem 0 0" dir="ltr">Emulator definitions: Playnite, Copyright (c) 2020 Josef Nemec (MIT) · BIOS file names and hashes: RetroBIOS metadata, Copyright (c) 2020 Abdess (MIT)</details></div></div>`,
      library: () => `<div class="panel"><h3>${t('setGrpLib')}</h3><p class="hint">${t('libHint')}</p>
        <details class="adv"><summary>${t('sysFolders')}</summary><p class="hint">${t('biosNote')}</p>${systems}</details>${sub(secs.library)}</div>`,
      graphics: () => `<div class="panel"><h3>${t('setGrpGfx')}</h3>${sub(secs.graphics)}</div>`,
      controls: () => `<div class="panel"><h3>${t('setGrpCtrl')}</h3>${sub(secs.controls)}</div>`,
      advanced: () => `<div class="panel">${sub(secs.advanced)}
        <details class="adv"><summary>${t('emulators')}</summary><p class="hint">${t('emulatorsHint')}</p>${emus}</details></div>`,
    };
    const tabs = [['general', t('general')], ['library', t('setGrpLib')]];
    if (secs.graphics.length) tabs.push(['graphics', t('setGrpGfx')]);
    if (secs.controls.length) tabs.push(['controls', t('setGrpCtrl')]);
    tabs.push(['advanced', t('setGrpAdv')]);
    if (!tabs.some(([id]) => id === settingsTab)) settingsTab = 'general';
    return `<h2>${t('settings')}</h2>
      <div class="set-tabs" role="tablist">${tabs.map(([id, lbl]) => `<button type="button" role="tab" class="set-tab${id === settingsTab ? ' active' : ''}" data-set-tab="${id}" aria-selected="${id === settingsTab}">${esc(lbl)}</button>`).join('')}</div>
      ${panels[settingsTab]()}`;
  }

  function render() {
    // Re-rendering replaces #content wholesale: remember the focused card so an async refresh
    // (scan done, cover downloaded, fav toggled) never drops the user back to the first game.
    const focusCard = document.activeElement && document.activeElement.closest ? document.activeElement.closest('.card') : null;
    const focusId = focusCard && focusCard.dataset ? focusCard.dataset.id : null;
    applyLang(); renderNav();
    $('#top').style.display = view === 'settings' || view === 'home' || bp || GH.views.some(v => v.id === view) ? 'none' : 'flex';
    const rv = GH.views.find(v => v.id === view);
    $('#content').innerHTML = rv ? rv.render() : view === 'settings' ? renderSettings() : renderGrid();
    if (rv && rv.bind) rv.bind($('#content'));
    if (view === 'settings') secBinds.forEach((b, i) => { if (!b) return; const d = $('#content').querySelector(`[data-sec="${i}"]`); if (d) b(d); });
    GH.renderHooks.forEach(fn => fn());
    if (focusId) { const el = document.querySelector(`#content .card[data-id="${CSS.escape(focusId)}"]`); if (el) el.focus({ preventScroll: true }); }
  }

  let detDlg = null;
  // Calm detail page: cover, title, big Play + favorite (dialog actions), and the two
  // facts that matter (play time, last played). Everything else - rename, file path,
  // per-game emulator overrides, cover tools, launch history, HLE, remove-from-library -
  // lives behind one collapsed "إعدادات اللعبة" section. The launch-failure panel stays
  // visible (pinned): it is the answer to "why didn't it run", not settings.
  function detailBody(g, bg) {
    return `<div class="zdet"><div class="art" style="${bg}">${g.cover ? '' : esc([...g.title].slice(0, 2).join('').toUpperCase())}<span class="badge">${esc(sysName(g.system))}</span></div>
      <div class="zdet-info">
      <dl class="kv"><dt>${t('playTime')}</dt><dd>${g.seconds ? fmtTime(g.seconds) : t('never')}</dd>
      <dt>${t('lastPlayed')}</dt><dd>${fmtDate(g.last)}</dd></dl>
      <div class="zdet-pinned"></div>
      <details class="pg zdet-adv"><summary>${t('gameSettings')}</summary>
        <div class="row"><input class="field" id="mName" value="${esc(g.title)}" style="flex:1;direction:inherit;text-align:start" aria-label="${t('rename')}">
          <button class="btn ghost sm" id="mRename">${t('save')}</button></div>
        <dl class="kv"><dt>${t('plays')}</dt><dd>${window.ZGUx.numAr(g.plays, S.settings.lang)}</dd>
        <dt>${t('file')}</dt><dd dir="ltr" style="text-align:start">${esc(window.ZGUx.splitPath(g.path).dir)}<bdi dir="ltr">${esc(window.ZGUx.splitPath(g.path).base)}</bdi></dd></dl>
        <details class="pg"><summary>${t('perGame')}</summary>
          <div class="frow" style="grid-template-columns:1fr auto"><input class="field" id="mExe" value="${esc(g.exe)}" placeholder="${t('gameExe')}"><button class="btn ghost sm" id="mExeBrowse">${t('browse')}</button></div>
          <div class="frow" style="grid-template-columns:1fr auto"><input class="field" id="mArgs" value="${esc(g.args ? fmtArgs(g.args) : '')}" placeholder="${t('gameArgs')}"><button class="btn ghost sm" id="mArgsSave">${t('save')}</button></div></details>
        <div class="row"><button class="btn ghost sm" id="mCover">${t('setCover')}</button>${g.customCover ? `<button class="btn ghost sm" id="mNoCover">${t('removeCover')}</button>` : ''}<button class="btn ghost sm" id="mShow">${t('showFolder')}</button></div>
        <div class="zdet-extra"></div>
        <div class="row"><button class="btn danger sm" id="mHide">${t('remove')}</button></div>
      </details></div></div>`;
  }
  function openModal(id) {
    const g = S.games.find(x => x.id === id); if (!g) return;
    const sys = sysOf(g.system);
    const bg = artStyle(g, sys);
    const actions = [
      { id: 'play', label: t('play'), primary: true, onClick: () => { play(id); return false; } },
      { id: 'fav', label: t(g.fav ? 'favDel' : 'favAdd'), variant: 'ghost', onClick: async () => { S = await api.invoke('game:patch', id, { fav: !g.fav }); render(); openModal(id); return false; } },
      { id: 'close', label: t('close'), variant: 'ghost' },
    ];
    if (detDlg && detDlg.el.isConnected) { detDlg.setTitle(g.title); detDlg.setBody(detailBody(g, bg)); detDlg.setActions(actions); }
    else { detDlg = GH.dialog.open({ title: g.title, size: 'lg', cls: 'zdet-dlg', body: detailBody(g, bg), actions, onClose: () => { detDlg = null; } }); }
    const root = detDlg.el; root.querySelectorAll('[data-ds-act]').forEach((b, i) => { b.id = ['mPlay', 'mFav', 'mClose'][i]; });
    const extra = root.querySelector('.zdet-extra');
    const pinned = root.querySelector('.zdet-pinned');
    GH.modalSections.forEach(fn => { const r = fn(g); if (!r) return; const d = document.createElement('div'); d.innerHTML = r.html; (r.pinned ? pinned : extra).appendChild(d); if (r.bind) r.bind(d); });
    const q = (sel) => root.querySelector(sel);
    q('#mRename').onclick = async () => { S = await api.invoke('game:patch', id, { title: q('#mName').value.trim() }); render(); openModal(id); };
    q('#mCover').onclick = async () => {
      const r = await api.invoke('game:cover', id);
      if (r && r.coverCanceled) return;
      if (r && r.coverError) { toast(coverErrText(r.coverError)); return; }
      S = r; render(); openModal(id); toast(t('coverSet'));
    };
    q('#mExeBrowse').onclick = async () => { const p = await api.invoke('pick', 'file'); if (p) { S = await api.invoke('game:patch', id, { exe: p }); render(); openModal(id); } };
    q('#mExe').onchange = async (e) => { S = await api.invoke('game:patch', id, { exe: e.target.value.trim() }); render(); };
    q('#mArgsSave').onclick = async () => { S = await api.invoke('game:patch', id, { args: parseArgs(q('#mArgs').value) }); render(); openModal(id); toast(t('save')); };
    if (q('#mNoCover')) q('#mNoCover').onclick = async () => { S = await api.invoke('game:cover:clear', id); render(); openModal(id); };
    q('#mHide').onclick = async () => { S = await api.invoke('game:patch', id, { hidden: true }); render(); toastAction(t('removedToast'), t('undo'), async () => { S = await api.invoke('game:patch', id, { hidden: false }); render(); }); };
    q('#mShow').onclick = () => api.invoke('open', g.path);
  }
  function showText(title, body) {
    GH.dialog.open({ title, size: 'md', body: `<pre class="zdet-pre" dir="ltr">${esc(body)}</pre>`, actions: [{ id: 'close', label: t('close'), primary: true }] });
  }
  function closeModal() { if (detDlg) detDlg.close(null); else GH.dialog.closeAll(); }
  const modalOpen = () => GH.dialog.count() > 0;

  async function play(id) {
    const g = S.games.find(x => x.id === id);
    if (GH.preflight) { const pf = await api.invoke('g2:preflight', id); if (pf && !pf.ok) { GH.preflight.show(id, pf.problems || []); return; } }
    const r = await GH.launchGame(id);
    if (r && r.declined) return;
    if (!r.ok) {
      const msg = { emulator_missing: t('errEmu'), core_missing: t('errCore'), game_not_found: t('errFile') }[r.error] || t('errSpawn');
      toast(msg); return;
    }
    closeModal(); toast(`${t('started')}: ${g.title}`);
    S = await api.invoke('state'); render();
  }
  api.on('game:ended', async (d) => {
    S = await api.invoke('state'); render();
    // A failed start must never read as "the game finished": say it failed, why, and where to look.
    if (d && d.failed && !d.stopped) {
      const g = (S.games || []).find((x) => x.id === d.id);
      const why = d.error ? t('failNoStart') : (typeof d.code === 'number' ? t('failExit')(d.code) : t('failUnknown'));
      toast(`${t('failTitle')}${g ? ': ' + g.title : ''}. ${why}. ${t('failHint')}`, false, 9000);
    } else toast(t('ended'));
  });
  // First-launch core download (heavy cores, v1.0.4): keep a sticky progress hint on screen so a
  // multi-minute download on a slow connection never reads as a freeze.
  api.on('core-dl', (d) => {
    if (!d) return;
    if (d.state === 'working') toast(t('corePrep')(d.pct || 0), true);
    else if (d.state === 'done') toast(t('coreReady'));
    else if (d.state === 'error') toast(t('errCore'));
  });
  // Background emulator detection finished: re-read state so found emulators show up.
  api.on('emu-status', async () => { S = await api.invoke('state'); render(); });

  async function patchSettings(p) { S = await api.invoke('settings:patch', p); render(); }
  Object.defineProperty(GH, 'state', { get: () => S });
  Object.assign(GH, { t: (k) => t(k), toast, render, esc, fileUrl, parseArgs, fmtArgs, sysName, patchSettings,
    openModal: (id) => openModal(id), go(v) { view = v; render(); }, currentView: () => view, refresh: async () => { S = await api.invoke('state'); render(); }, invoke: (...a) => api.invoke(...a) });

  document.addEventListener('click', async (e) => {
    const el = e.target.closest('[data-view],[data-fav],.card,[data-pick-emu],[data-detect],[data-pick-sys],[data-pick-cfg],[data-set-tab],#btnBp,#logOpen');
    if (!el) { if (e.target.id === 'modal') closeModal(); return; }
    if (el.id === 'btnBp') { toggleBp(); return; }
    if (el.id === 'logOpen') { e.preventDefault(); if (S.logFile) api.invoke('open', S.logFile); return; }
    if (el.dataset.pickCfg) { const p = await api.invoke('pick', 'folder'); if (p) patchSettings({ [el.dataset.pickCfg]: p }); return; }
    if (el.dataset.setTab) { settingsTab = el.dataset.setTab; render(); return; }
    if (el.dataset.view) { view = el.dataset.view; render(); return; }
    if (el.dataset.fav) { e.stopPropagation(); S = await api.invoke('game:patch', el.dataset.fav, { fav: !S.games.find(g => g.id === el.dataset.fav).fav }); render(); return; }
    if (el.dataset.pickEmu) { const p = await api.invoke('pick', 'file'); if (p) patchSettings({ emulators: { [el.dataset.pickEmu]: { path: p } } }); return; }
    if (el.dataset.detect) { S = await api.invoke('detect', el.dataset.detect); render(); return; }
    if (el.dataset.pickSys) { const [id, key] = el.dataset.pickSys.split(':'); const p = await api.invoke('pick', 'folder'); if (p) patchSettings({ systems: { [id]: { [key]: p } } }); return; }
    if (el.classList.contains('card')) openModal(el.dataset.id);
  });
  document.addEventListener('change', (e) => {
    const el = e.target;
    if (el.id === 'setLang') patchSettings({ lang: el.value });
    else if (el.id === 'setFs') patchSettings({ fullscreen: el.checked });
    else if (el.id === 'setTv') patchSettings({ tvOnLaunch: el.checked });
    else if (el.dataset.cfg) patchSettings({ [el.dataset.cfg]: el.value.trim() });
    else if (el.id === 'sort') { sort = el.value; render(); }
    else if (el.dataset.emu) patchSettings({ emulators: { [el.dataset.emu]: { path: el.value.trim() } } });
    else if (el.dataset.sys) {
      const v = el.value.trim();
      patchSettings({ systems: { [el.dataset.sys]: { [el.dataset.key]: v } } });
    }
  });
  document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('[data-clear-search]')) { query = ''; const s = $('#search'); s.value = ''; render(); s.focus(); } });
  $('#search').addEventListener('input', (e) => { query = e.target.value; const pos = e.target.selectionStart; render(); const s = $('#search'); s.focus(); s.setSelectionRange(pos, pos); });
  $('#btnScan').onclick = async () => { const before = (S.games || []).length; S = await api.invoke('scan'); render(); toast(scanVoice(((S.games || []).length) - before)); };
  function scanVoice(n) {
    const ar = (S.settings || {}).lang !== 'en';
    if (n <= 0) return ar ? 'مفيش جديد. كله زي ما هو.' : 'Nothing new. Everything is as it was.';
    if (!ar) return n === 1 ? 'Found 1 new game for you' : 'Found ' + n + ' new games for you';
    return n === 1 ? 'لاقيت لك لعبة جديدة' : n === 2 ? 'لاقيت لك لعبتين جداد' : n <= 10 ? 'لاقيت لك ' + n + ' ألعاب جداد' : 'لاقيت لك ' + n + ' لعبة جديدة';
  }
  $('#btnSettings').onclick = () => { view = 'settings'; render(); };

  let bp = false;
  async function toggleBp(force) {
    bp = force ?? !bp; document.body.classList.toggle('bp', bp);
    await api.invoke('bigpicture', bp);
    if (bp) { if (view === 'settings') view = 'all'; render(); setTimeout(() => document.querySelector('.card')?.focus(), 80); }
    else render();
  }
  function cycleView(d) {
    const order = ['all', 'fav', ...S.systems.filter(s => S.games.some(g => g.system === s.id)).map(s => s.id)];
    const i = order.indexOf(view); view = order[(i + d + order.length) % order.length]; render();
    setTimeout(() => document.querySelector('.card')?.focus(), 50);
  }
  function coverErrText(reason) {
    const r = String(reason || '');
    if (r.startsWith('too large')) return t('coverErrBig');
    if (r.startsWith('not a PNG')) return t('coverErrType');
    return t('coverErr');
  }
  // Keyboard + gamepad navigation over cards
  function moveFocus(dir) {
    const cards = [...document.querySelectorAll('.card')]; if (!cards.length) return;
    const cur = document.activeElement.closest?.('.card'); let i = cards.indexOf(cur);
    if (i < 0) { cards[0].focus(); return; }
    const r0 = cards[i].getBoundingClientRect(); const rtl = document.dir === 'rtl';
    let best = null, bd = 1e9;
    cards.forEach((c, j) => {
      if (j === i) return; const r = c.getBoundingClientRect();
      const dx = r.left - r0.left, dy = r.top - r0.top;
      const ok = dir === 'up' ? dy < -10 : dir === 'down' ? dy > 10 : dir === 'left' ? (Math.abs(dy) < 10 && dx < -10) : (Math.abs(dy) < 10 && dx > 10);
      if (!ok) return; const d = Math.hypot(dx, dy * 1.5); if (d < bd) { bd = d; best = c; }
    });
    if (best) { best.focus(); best.scrollIntoView({ block: 'nearest' }); }
  }
  document.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    if (e.key === 'F11') { e.preventDefault(); toggleBp(); return; }
    if (bp && !modalOpen() && tag !== 'INPUT' && (e.key === 'PageDown' || e.key === 'PageUp')) { cycleView(e.key === 'PageDown' ? 1 : -1); return; }
    if (e.key === 'Escape' && bp && !modalOpen()) { toggleBp(false); return; }
    if (e.key === 'Escape') { if (modalOpen()) closeModal(); else if (view !== 'home') { view = 'home'; render(); setTimeout(() => (document.querySelector('#content button:not([disabled]), #content [tabindex]:not([tabindex="-1"])') || document.querySelector('#nav .navbtn.active'))?.focus({ preventScroll: true }), 50); } return; }
    if (modalOpen() || tag === 'INPUT' || tag === 'SELECT') return;
    const map = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
    if (map[e.key]) { e.preventDefault(); moveFocus(map[e.key]); }
    else if (e.key === 'Enter' && document.activeElement.classList?.contains('card')) openModal(document.activeElement.dataset.id);
    else if (e.key === '/' ) { e.preventDefault(); $('#search').focus(); }
  });
  let padPrev = {};
  function pollPad() {
    const pad = [...(navigator.getGamepads?.() || [])].find(Boolean);
    if (pad) {
      const b = pad.buttons, ax = pad.axes;
      const st = { up: b[12]?.pressed || ax[1] < -.6, down: b[13]?.pressed || ax[1] > .6, left: b[14]?.pressed || ax[0] < -.6, right: b[15]?.pressed || ax[0] > .6, a: b[0]?.pressed, b: b[1]?.pressed, y: b[3]?.pressed, lb: b[4]?.pressed, rb: b[5]?.pressed, start: b[9]?.pressed };
      for (const k of Object.keys(st)) if (st[k] && !padPrev[k]) {
        if (k === 'a') { if (modalOpen()) $('#mPlay')?.click(); else if (document.activeElement.classList?.contains('card')) openModal(document.activeElement.dataset.id); }
        else if (k === 'b') document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        else if (k === 'start') toggleBp();
        else if ((k === 'lb' || k === 'rb') && !modalOpen()) cycleView(k === 'rb' ? 1 : -1);
        else if (k === 'y' && modalOpen()) $('#mFav')?.click();
        else if (!modalOpen()) moveFocus(k);
      }
      padPrev = st;
    }
    requestAnimationFrame(pollPad);
  }

  // start after all feature modules have registered (DOMContentLoaded fires after every script ran)
  window.addEventListener('DOMContentLoaded', async () => {
    // A throw while starting (in TV mode or not) must never leave a black screen: show the normal
    // window and carry on.
    window.addEventListener('error', (e) => { try { console.error('renderer error', e && e.message); } catch { /* none */ } });
    window.addEventListener('unhandledrejection', (e) => { try { e.preventDefault(); console.error('renderer rejection', e && e.reason); } catch { /* none */ } });
    S = await api.invoke('state'); try { render(); } catch (err) { console.error('first render failed', err); } try { pollPad(); } catch (err) { console.error('pad poll failed', err); }
    // Open full screen on launch when the display mode is TV (the default; Escape/F11 leaves it). Skipped while the
    // first-run wizard is due: that flow needs a keyboard and mouse.
    const wizardPending = !((S.settings.f3 || {}).wizardDone) && !(S.systems || []).some((s2) => ((S.settings.systems || {})[s2.id] || {}).romsDir);
    if (S.settings.tvOnLaunch !== false && !wizardPending && GH.modes && GH.modes.current() === 'tv') {
      try { await toggleBp(true); } catch (err) { console.error('tv start failed', err); try { document.body.classList.remove('bp'); bp = false; await api.invoke('bigpicture', false); render(); } catch { /* stay on the plain window */ } }
    }
  });
})();
