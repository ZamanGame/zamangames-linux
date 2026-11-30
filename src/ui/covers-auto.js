// Scope H wiring (integrator): automatic covers in the renderer.
// ON by default (the cover-art risk was accepted project-wide); the user can turn it off in Settings.
(() => {
  const esc = GH.esc;
  Object.assign(I18N.ar, {
    caTitle: 'الأغلفة', caHint: 'الأغلفة الناقصة بتتجاب من الإنترنت لوحدها. تقدر توقّف ده في أي وقت، والأغلفة اللي من ملفاتك إنت ليها الأولوية.',
    caModeOwn: 'من ملفاتك بس', caModeAuto: 'التلقائي شغّال', caEnable: 'شغّل التلقائي', caDisable: 'وقّف التلقائي',
    caWipe: 'امسح الأغلفة المنزّلة', caWiped: 'اتمسحت', caCached: (n) => `عندك ${n} غلاف منزّل`,
    caOn: 'التلقائي اتشغّل', caOff: 'التلقائي اتوقّف', caFail: 'ماتمّش',
  });
  Object.assign(I18N.en, {
    caTitle: 'Covers', caHint: 'Missing covers are fetched from the internet automatically. You can turn that off any time; your own cover files always win.',
    caModeOwn: 'Own files only', caModeAuto: 'Automatic is on', caEnable: 'Turn on automatic', caDisable: 'Turn off automatic',
    caWipe: 'Delete downloaded covers', caWiped: 'Deleted', caCached: (n) => `${n} downloaded cover(s)`,
    caOn: 'Automatic covers on', caOff: 'Automatic covers off', caFail: 'Did not work',
  });
  const t = (k) => GH.t(k);

  let st = null; // cached backend state
  async function state(force) {
    if (!st || force) { try { st = await GH.invoke('coversAuto:state'); } catch { st = { enabled: false, acceptedAt: null, cache: { count: 0, bytes: 0 } }; } }
    return st;
  }

  // Enable directly (default state; no notice gate). Kept as a function so the settings
  // row and the detail toggle share one path.
  async function askEnable() {
    const res = await GH.invoke('coversAuto:enable');
    await state(true);
    if (res && res.ok) { GH.toast(t('caOn')); queueMissing(); }
    return !!(res && res.ok);
  }
  // Used by the detail dialog toggle: turning bulk download on requires the notice first.
  async function ensureEnabled() { const s = await state(); return s.enabled ? true : askEnable(); }
  async function disable(removeCache) {
    const r = await GH.invoke('coversAuto:disable', { removeCache: removeCache === true });
    await state(true); GH.toast(t('caOff'));
    return !!(r && r.ok);
  }
  async function wipe() {
    const n = (await GH.invoke('coversAuto:notice')) || {};
    const ok = await GH.dialog.confirm({ title: t('caWipe'), message: n.remove || t('caWipe'), ok: t('caWipe'), danger: true });
    if (!ok) return false;
    await GH.invoke('coversAuto:wipe'); await state(true); GH.toast(t('caWiped')); GH.refresh();
    return true;
  }

  // ---- lazy fetch: games without any cover get one request each, once per session.
  // A small worker pool (4) pulls from the queue, visible cards first. Covers are patched into the
  // card in place; the full grid refresh is debounced and runs once per batch, never per cover.
  Object.assign(I18N.ar, { caProg: (d, n) => `بجيب الأغلفة ${d} / ${n}`, caStop: 'وقّف', caResume: 'كمّل', caPaused: (d, n) => `الأغلفة واقفة ${d} / ${n}` });
  Object.assign(I18N.en, { caProg: (d, n) => `Fetching covers ${d} / ${n}`, caStop: 'Stop', caResume: 'Resume', caPaused: (d, n) => `Covers paused ${d} / ${n}` });
  const WORKERS = 4, BATCH_EVERY = 30, FLUSH_MS = 4000;
  const tried = new Set(); let q = []; let active = 0, total = 0, done = 0, paused = false, sinceFlush = 0, flushTimer = null, bar = null;
  const inView = (id) => { const el = document.querySelector('.card[data-id="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]'); if (!el) return false; const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < (window.innerHeight || 900); };
  function paintBar() {
    if (!total || (done >= total && !paused)) { if (bar) { bar.remove(); bar = null; } return; }
    if (!bar) { bar = document.createElement('div'); bar.className = 'ca-prog'; bar.setAttribute('role', 'status'); document.body.appendChild(bar); }
    bar.innerHTML = `<span>${esc(paused ? t('caPaused')(done, total) : t('caProg')(done, total))}</span><button type="button" class="btn ghost sm">${esc(paused ? t('caResume') : t('caStop'))}</button>`;
    bar.querySelector('button').onclick = () => { if (paused) { paused = false; pump(); } else { paused = true; } paintBar(); };
  }
  function patchCard(id, file) {
    const g = ((GH.state && GH.state.games) || []).find((x) => x.id === id);
    if (!g) return;
    g.cover = file;
    const url = GH.covers && GH.covers.coverUrl ? GH.covers.coverUrl(g) : null;
    if (!url) return;
    document.querySelectorAll('.card[data-id="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"] .art').forEach((el) => { el.style.backgroundImage = "url('" + url + "')"; const i = el.querySelector('.zcov-init'); if (i) i.textContent = ''; });
  }
  async function flush() {
    clearTimeout(flushTimer); flushTimer = null;
    if (!sinceFlush) return;
    sinceFlush = 0;
    try { await GH.invoke('coversAuto:flush'); await GH.refresh(); } catch { /* next batch retries */ }
  }
  async function worker() {
    while (q.length && !paused) {
      const id = q.shift();
      try {
        const r = await GH.invoke('coversAuto:fetch', { id });
        if (r && r.status === 'found') { patchCard(id, r.file); sinceFlush++; if (sinceFlush >= BATCH_EVERY) await flush(); else if (!flushTimer) flushTimer = setTimeout(flush, FLUSH_MS); }
      } catch { /* offline etc.: skip quietly */ }
      done++; paintBar();
    }
  }
  async function pump() {
    if (active) return;
    const ws = Array.from({ length: WORKERS }, async () => { active++; try { await worker(); } finally { active--; } });
    await Promise.all(ws);
    if (!paused && !q.length) { await flush(); total = 0; done = 0; paintBar(); }
  }
  function queueMissing() {
    if (!st || !st.enabled) return;
    const games = (GH.state && GH.state.games) || [];
    const add = [];
    for (const g of games) { if (g && !g.cover && !tried.has(g.id)) { tried.add(g.id); add.push(g.id); } }
    if (!add.length) return;
    add.sort((a, b) => (inView(b) ? 1 : 0) - (inView(a) ? 1 : 0)); // what the user can see goes first
    q = q.concat(add); total += add.length; paintBar();
    if (!paused) pump();
  }
  GH.onRender(() => { if (st && st.enabled) queueMissing(); });
  state().then(() => queueMissing());

  // ---- Settings section body
  async function paintSettings(box) {
    const s = await state(true);
    box.innerHTML = `<div class="frow"><span class="pill ${s.enabled ? 'ok' : 'neutral'}">${esc(s.enabled ? t('caModeAuto') : t('caModeOwn'))}</span>
      ${s.enabled
        ? `<button class="btn ghost sm" data-ca-off>${esc(t('caDisable'))}</button>`
        : `<button class="btn sm" data-ca-on>${esc(t('caEnable'))}</button>`}
      ${s.cache && s.cache.count ? `<button class="btn ghost sm" data-ca-wipe>${esc(t('caWipe'))}</button><span class="f3-muted">${esc(t('caCached')(s.cache.count))}</span>` : ''}</div>`;
    const on = box.querySelector('[data-ca-on]'); if (on) on.onclick = async () => { await askEnable(); paintSettings(box); };
    const off = box.querySelector('[data-ca-off]'); if (off) off.onclick = async () => { await disable(false); paintSettings(box); };
    const wp = box.querySelector('[data-ca-wipe]'); if (wp) wp.onclick = async () => { await wipe(); paintSettings(box); };
  }

  GH.coversAuto = { state, askEnable, ensureEnabled, disable, wipe, queueMissing, paintSettings };
})();
