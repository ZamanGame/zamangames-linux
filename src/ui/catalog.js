// Library catalog tab: games per console, a paste-a-link box, and live downloads.
// Bundled links are free open-source games only, hash-checked. Other links come from the user.
(() => {
  const esc = GH.esc;
  Object.assign(I18N.ar, {
    catNav: 'المكتبة', catTitle: 'المكتبة', catMine: (n) => `${n} عندك`, catAllMine: (n) => `كل ألعابك (${n})`, catMineH: 'ألعابك', catGetH: 'ألعاب للتحميل',
    catBoxH: 'حمّل من رابط', catBoxHint: 'الصق رابط تحميل مباشر والبرنامج هيحطه في فولدر الجهاز بتاعه.',
    catUrl: 'الصق الرابط هنا', catSys: 'الجهاز', catAuto: 'اختار لوحده', catGo: 'حمّل',
    catJobsH: 'التحميلات', catNone: 'مفيش تحميلات دلوقتي.',
    catNoUrl: 'مفيش رابط لسه', catEmptyH: 'ألعابك هنا', catEmpty: 'لسه مفيش ألعاب في الكتالوج. ضيفها في ملف الكتالوج وحط الرابط بتاعك.',
    catOpenFile: 'افتح ملف الكتالوج', catRefresh: 'حدّث', catAll: 'الكل', catBack: 'كل الأجهزة', catPick: 'اختار الجهاز', catN: (n) => `${n} لعبة`, catGenre: { act: 'أكشن', fight: 'قتال', race: 'سباقات', sport: 'رياضة', rpg: 'RPG', plat: 'منصات', puzzle: 'ألغاز', shoot: 'تصويب', adv: 'مغامرات', strat: 'استراتيجي', arcade: 'أركيد' }, catLic: 'الرخصة', catSrc: 'المصدر',
    catWatchH: 'مراقبة فولدر التحميلات', catWatchHint: 'أي لعبة تتنزّل في فولدر التحميلات بتتنقل لفولدر جهازها لوحدها.', catWatchOn: 'شغّال', catWatchOff: 'مقفول',
    catAsk: 'ده لأنهي جهاز؟', catCancel: 'وقّف', catRetry: 'جرّب تاني',
    catAdded: 'اتضافت للمكتبة', catBad: 'الرابط مش صح. لازم يبدأ بـ http أو https.',
    catSt: { running: 'بينزّل', done: 'خلص', error: 'مانزلش', cancelled: 'اتوقّف', ask: 'محتاج اختيار', queued: 'في الانتظار' },
    catErr: { sha: 'الملف مش مطابق للأصلي فاتمسح', 'http-404': 'الرابط مش موجود', 'http-403': 'الرابط مرفوض', network: 'النت اتقطع', timeout: 'السيرفر مردّش', disk: 'مشكلة في الكتابة على الهارد', 'bad-url': 'الرابط مش صح', downgrade: 'الرابط بيحوّل لعنوان غير آمن' },
  });
  Object.assign(I18N.en, {
    catNav: 'Library', catTitle: 'Library', catMine: (n) => `${n} yours`, catAllMine: (n) => `All your games (${n})`, catMineH: 'Your games', catGetH: 'Games to download',
    catBoxH: 'Download from a link', catBoxHint: 'Paste a direct download link and the app puts the file in that console folder.',
    catUrl: 'Paste the link here', catSys: 'Console', catAuto: 'Pick automatically', catGo: 'Download',
    catJobsH: 'Downloads', catNone: 'No downloads right now.',
    catNoUrl: 'No link yet', catEmptyH: 'Your games', catEmpty: 'The catalog is empty. Add games to the catalog file with your own link.',
    catOpenFile: 'Open catalog file', catRefresh: 'Refresh', catAll: 'All', catBack: 'All consoles', catPick: 'Pick a console', catN: (n) => `${n} games`, catGenre: { act: 'Action', fight: 'Fighting', race: 'Racing', sport: 'Sports', rpg: 'RPG', plat: 'Platform', puzzle: 'Puzzle', shoot: 'Shooter', adv: 'Adventure', strat: 'Strategy', arcade: 'Arcade' }, catLic: 'Licence', catSrc: 'Source',
    catWatchH: 'Watch the Downloads folder', catWatchHint: 'Games that land in your Downloads folder move to their console folder by themselves.', catWatchOn: 'On', catWatchOff: 'Off',
    catAsk: 'Which console is this for?', catCancel: 'Stop', catRetry: 'Try again',
    catAdded: 'Added to the library', catBad: 'The link is not valid. It must start with http or https.',
    catSt: { running: 'Downloading', done: 'Done', error: 'Failed', cancelled: 'Stopped', ask: 'Needs a choice', queued: 'Queued' },
    catErr: { sha: 'The file does not match the original and was deleted', 'http-404': 'Link not found', 'http-403': 'Link refused', network: 'Connection lost', timeout: 'Server did not answer', disk: 'Could not write to disk', 'bad-url': 'The link is not valid', downgrade: 'The link redirects to an insecure address' },
  });
  const t = (k) => GH.t(k);
  const L = () => I18N[GH.state.settings.lang === 'en' ? 'en' : 'ar'];
  const jobs = new Map();
  let filter = '', gfilter = '', data = { consoles: [] }, watching = false, wired = false, rootEl = null;

  const pct = (j) => (j.total ? Math.min(100, Math.floor((j.received / j.total) * 100)) : 0);
  const mb = (n) => (n / 1048576).toFixed(1);
  const sysOptions = () => (window.SYSTEMS_IDS || Object.keys(I18N.ar.sys)).filter((id) => I18N.ar.sys[id]);

  function jobHtml(j) {
    const st = L().catSt[j.state] || j.state;
    const err = j.state === 'error' ? (L().catErr[j.error] || L().catErr.network) : '';
    const bar = j.state === 'running' || j.state === 'queued' ? `<div class="cat-bar"><i style="width:${pct(j)}%"></i></div><div class="cat-msg">${j.total ? pct(j) + '% · ' + mb(j.received) + ' / ' + mb(j.total) + ' MB' : mb(j.received) + ' MB'}</div>` : '';
    const ask = j.state === 'ask' ? `<div class="cat-msg">${esc(t('catAsk'))}</div><div class="cat-row">${(j.ask || sysOptions()).map((id) => `<button class="btn ghost sm" data-cat-place="${esc(j.id)}:${esc(id)}">${esc(GH.sysName(id) || id)}</button>`).join('')}</div>` : '';
    const act = j.state === 'running' ? `<button class="btn ghost sm" data-cat-cancel="${esc(j.id)}">${esc(t('catCancel'))}</button>`
      : (j.state === 'error' || j.state === 'cancelled') ? `<button class="btn ghost sm" data-cat-retry="${esc(j.id)}">${esc(t('catRetry'))}</button>` : '';
    return `<div class="cat-job"><div class="nm">${esc(j.title || j.name || '...')}</div><div class="cat-msg ${err ? 'bad' : ''}">${esc(st)}${err ? ' · ' + esc(err) : ''}${j.system ? ' · ' + esc(GH.sysName(j.system) || j.system) : ''}</div>${bar}${ask}${act ? `<div class="cat-row">${act}</div>` : ''}</div>`;
  }
  const jobsHtml = () => (jobs.size ? [...jobs.values()].reverse().map(jobHtml).join('') : `<div class="cat-msg">${esc(t('catNone'))}</div>`);

  const mine = (id) => (GH.state.games || []).filter((g) => !g.hidden && g.system === id);
  const ORDER = ['ps1', 'ps2', 'psp', 'ps3', 'xbox360', 'nes', 'snes', 'n64', 'gamecube', 'wii', 'gb', 'gbc', 'gba', 'ds', '3ds', 'switch', 'mastersystem', 'genesis', 'saturn', 'dc', 'atari'];
  const EN = { ps1: 'PlayStation 1', ps2: 'PlayStation 2', ps3: 'PlayStation 3', psp: 'PSP', nes: 'NES', snes: 'Super Nintendo', n64: 'Nintendo 64', gb: 'Game Boy', gbc: 'Game Boy Color', gba: 'Game Boy Advance', ds: 'Nintendo DS', '3ds': 'Nintendo 3DS', switch: 'Nintendo Switch', mastersystem: 'Master System', genesis: 'Sega Genesis', dc: 'Dreamcast', xbox360: 'Xbox 360', gamecube: 'GameCube', wii: 'Wii', saturn: 'Sega Saturn', atari: 'Atari 2600' };
  const enLine = (id) => { const ar = GH.sysName(id) || id; const en = EN[id]; return en && en !== ar ? `<span class="zsg-en" dir="ltr">${esc(en)}</span>` : ''; };
  const FAMILIES = [
    { ar: 'سوني', en: 'Sony', logo: 'sony', ids: ['ps1', 'ps2', 'psp', 'ps3'] },
    { ar: 'نينتندو', en: 'Nintendo', logo: 'nintendo', ids: ['nes', 'snes', 'n64', 'gb', 'gbc', 'gba', 'ds', '3ds', 'switch'] },
    { ar: 'سيجا', en: 'Sega', logo: 'sega', ids: ['mastersystem', 'genesis', 'dc'] },
    { ar: 'إكسبوكس', en: 'Xbox', logo: 'xbox', ids: ['xbox360'] },
    { ar: 'أتاري', en: 'Atari', ids: ['atari'] },
  ];
  const sysList = () => {
    const have = new Map((GH.state.systems || []).map((s) => [s.id, s]));
    (data.consoles || []).forEach((c) => { if (!have.has(c.id)) have.set(c.id, { id: c.id }); });
    const rank = (id) => (ORDER.indexOf(id) < 0 ? 99 : ORDER.indexOf(id));
    return [...have.values()].sort((x, y) => rank(x.id) - rank(y.id));
  };
  const jobsBox = () => `<div class="cat-box"><h3>${esc(t('catJobsH'))}</h3><div id="catJobs">${jobsHtml()}</div></div>`;
  const toolsHtml = () => `<div class="cat-box"><h3>${esc(t('catBoxH'))}</h3><p class="hint">${esc(t('catBoxHint'))}</p>
        <div class="cat-row"><input class="field cat-url" id="catUrl" type="url" dir="ltr" placeholder="${esc(t('catUrl'))}" aria-label="${esc(t('catUrl'))}">
        <select class="field" id="catSys" aria-label="${esc(t('catSys'))}"><option value="">${esc(t('catAuto'))}</option>${sysOptions().map((id) => `<option value="${esc(id)}">${esc(GH.sysName(id) || id)}</option>`).join('')}</select>
        <button class="btn" id="catGo">${esc(t('catGo'))}</button></div><div class="cat-msg bad" id="catErr" hidden>${esc(t('catBad'))}</div></div>
      ${jobsBox()}
      <div class="cat-box"><div class="cat-row"><button class="btn ghost" id="catFile">${esc(t('catOpenFile'))}</button><button class="btn ghost" id="catRefresh">${esc(t('catRefresh'))}</button></div></div>
      <div class="cat-box"><h3>${esc(t('catWatchH'))}</h3><p class="hint">${esc(t('catWatchHint'))}</p><div class="cat-row"><button class="btn ghost" id="catWatch" aria-pressed="${watching}">${esc(watching ? t('catWatchOn') : t('catWatchOff'))}</button></div></div>`;
  const cardsOf = (c) => c.games.map((g) => `<div class="cat-card"><div class="art${g.art ? '' : ' none'}" data-art="${g.art ? esc(c.id) + '|' + esc(g.id) : ''}"><span>${esc(GH.sysName(c.id) || c.id)}</span></div><b>${esc(g.title)}</b>${g.genre ? `<span class="tag">${esc(L().catGenre[g.genre] || g.genre)}</span>` : ''}${g.info ? `<p class="hint">${esc(g.info)}</p>` : ''}${g.license ? `<p class="hint">${esc(t('catLic'))}: <span dir="ltr">${esc(g.license)}</span></p>` : ''}${g.source ? `<p class="hint">${esc(t('catSrc'))}: <span dir="ltr">${esc(g.source)}</span></p>` : ''}${g.url ? `<button class="btn" data-cat-dl="${esc(c.id)}|${esc(g.id)}">${esc(t('catGo'))}</button>` : `<p class="hint">${esc(t('catNoUrl'))}</p>`}</div>`).join('');

  function render() {
    if (!filter) {
      const tileOf = (s) => {
        const c = (data.consoles || []).find((x) => x.id === s.id); const n = c ? c.games.length : 0; const m = mine(s.id).length;
        return `<button class="zsg-card" data-cat-f="${esc(s.id)}" aria-label="${esc(GH.sysName(s.id) || s.id)}"><span class="zsg-art"><img src="assets/systems/${esc(s.id)}.webp" alt="" onerror="this.style.display='none'"></span><span class="zsg-name">${esc(GH.sysName(s.id) || s.id)}</span>${enLine(s.id)}<span class="zsg-count">${esc(L().catMine(m))} · ${esc(L().catN(n))}</span></button>`;
      };
      const list = sysList();
      const tiles = FAMILIES.map((f) => { const items = list.filter((s) => f.ids.includes(s.id)); return items.length ? `<h3 class="cat-fam">${f.logo ? `<img class="cat-logo" src="assets/brands/${f.logo}.svg" alt="" onerror="this.style.display='none'">` : ''}${esc(f.ar)} <span dir="ltr">${esc(f.en)}</span></h3><div class="zsg-grid cat-tiles">${items.map(tileOf).join('')}</div>` : ''; }).join('');
      return `<div class="cat"><h2>${esc(t('catTitle'))}</h2><div class="cat-row"><button class="btn ghost" data-view="library">${esc(L().catAllMine(GH.state.games.filter((g) => !g.hidden).length))}</button></div>${tiles}${toolsHtml()}</div>`;
    }
    const c = (data.consoles || []).find((x) => x.id === filter) || { id: filter, games: [] };
    const gens = [...new Set(c.games.map((g) => g.genre).filter(Boolean))];
    const games = gfilter ? { ...c, games: c.games.filter((g) => g.genre === gfilter) } : c;
    const gchips = gens.length ? `<div class="cat-chips"><button class="chip${gfilter ? '' : ' on'}" data-cat-g="">${esc(t('catAll'))}</button>${gens.map((k) => `<button class="chip${gfilter === k ? ' on' : ''}" data-cat-g="${esc(k)}">${esc(L().catGenre[k] || k)}</button>`).join('')}</div>` : '';
    const own = mine(filter);
    const ownBox = own.length && GH.cardHtml ? `<div class="cat-box"><h3>${esc(L().catMineH)}</h3><div class="grid">${own.map(GH.cardHtml).join('')}</div></div>` : '';
    const dlBox = games.games.length ? `<div class="cat-box"><h3>${esc(L().catGetH)}</h3>${gchips}<div class="cat-grid">${cardsOf(games)}</div></div>` : '';
    return `<div class="cat"><div class="cat-row"><button class="btn ghost" data-cat-f="">${esc(t('catBack'))}</button></div><h2>${esc(GH.sysName(filter) || filter)}</h2>${ownBox}${dlBox}${jobsBox()}</div>`;
  }

  let artObs = null;
  function watchArt(root) {
    if (artObs) artObs.disconnect();
    if (!('IntersectionObserver' in window)) return;
    artObs = new IntersectionObserver((list) => {
      list.forEach(async (en) => {
        if (!en.isIntersecting) return;
        const el = en.target; artObs.unobserve(el);
        const [cid, gid] = (el.dataset.art || '').split('|'); if (!gid) return;
        try {
          const key = cid + '|' + gid;
          let url = artMemo.get(key);
          if (!url) { const r = await GH.invoke('catalog:art', cid, gid); url = r && r.url; if (url) artMemo.set(key, url); }
          if (url && el.isConnected) { el.style.backgroundImage = `url("${url}")`; el.classList.add('has'); }
        } catch { /* placeholder stays */ }
      });
    }, { rootMargin: '200px' });
    root.querySelectorAll('.cat-card .art[data-art]:not([data-art=""])').forEach((el) => artObs.observe(el));
  }
  const artMemo = new Map();
  let dataLoaded = false;
  const redraw = () => { const el = document.getElementById('catJobs'); if (el) el.innerHTML = jobsHtml(); };
  function wire() {
    if (wired) return; wired = true;
    window.api.on('dl:update', (j) => { jobs.set(j.id, j); redraw(); });
    window.api.on('dl:added', async () => { GH.toast(t('catAdded')); try { await GH.invoke('scan'); await GH.refresh(); } catch { /* next scan finds it */ } });
  }

  async function start(url, system, title) {
    const r = await GH.invoke('dl:start', typeof url === 'object' ? url : { url, system, title });
    if (r && r.ok && !jobs.has(r.id)) jobs.set(r.id, { id: r.id, state: 'queued', received: 0, total: 0, title });
    redraw();
    return r;
  }

  const bind = async (root) => {
    rootEl = root; wire();
    // The catalog file does not change while the app runs (refresh resets the flag), so it is read once.
    const first = !dataLoaded;
    if (first) { try { data = await GH.invoke('catalog:get'); dataLoaded = true; } catch { /* keep defaults */ } }
    try { const [w, list] = await Promise.all([GH.invoke('dl:watchState'), GH.invoke('dl:list')]); watching = !!w.watching; list.forEach((j) => jobs.set(j.id, j)); } catch { /* keep defaults */ }
    const host = root.querySelector('.cat'); if (host) { host.outerHTML = render(); }
    watchArt(root);
    const q = (s) => root.querySelector(s);
    q('#catGo').onclick = async () => {
      const url = q('#catUrl').value.trim(); const err = q('#catErr');
      const r = await start(url, q('#catSys').value, '');
      err.hidden = !!(r && r.ok); if (r && r.ok) q('#catUrl').value = '';
    };
    q('#catUrl').onkeydown = (e) => { if (e.key === 'Enter') q('#catGo').click(); };
    q('#catFile').onclick = () => GH.invoke('catalog:openFile');
    q('#catRefresh').onclick = async () => { const r = await GH.invoke('catalog:refresh'); data = { ...data, consoles: r.consoles }; dataLoaded = true; GH.go('catalog'); };
    q('#catWatch').onclick = async () => { const r = await GH.invoke('dl:watch', !watching); watching = !!(r && r.watching); GH.go('catalog'); };
    root.onclick = async (e) => {
      const f = e.target.closest('[data-cat-f]'); if (f) { filter = f.dataset.catF; gfilter = ''; GH.go('catalog'); return; }
      const gf = e.target.closest('[data-cat-g]'); if (gf) { gfilter = gf.dataset.catG; GH.go('catalog'); return; }
      const b = e.target.closest('[data-cat-dl],[data-cat-cancel],[data-cat-retry],[data-cat-place]'); if (!b) return;
      if (b.dataset.catDl) { const [cid, gid] = b.dataset.catDl.split('|'); const c = data.consoles.find((x) => x.id === cid); const g = c && c.games.find((x) => x.id === gid); if (g && g.url) start({ catalog: { console: cid, id: gid } }, cid, g.title); }
      else if (b.dataset.catCancel) GH.invoke('dl:cancel', b.dataset.catCancel);
      else if (b.dataset.catRetry) GH.invoke('dl:retry', b.dataset.catRetry);
      else if (b.dataset.catPlace) { const [id, sys] = b.dataset.catPlace.split(':'); GH.invoke('dl:place', id, sys); }
    };
  };

  GH.registerView({ id: 'catalog', icon: 'folder', label: (tt) => tt('catNav'), render: () => '<div class="cat"></div>', bind });
})();
