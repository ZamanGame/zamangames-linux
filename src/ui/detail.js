// F2: Game detail extras (tags, notes, play history, launch failures, cover tools)
// and the opt-in cover-download UI. Renderer-only module; talks to backend packages
// B2 (covers:download / covers:cancel / covers:progress) and B4 (sessions:list,
// launcher:log, game:failed, optional launcher:emuSettings) through IPC.
// Pure helpers are exported for `node --test` (tests/f2-detail.test.js).
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api.pure;
  if (typeof window !== 'undefined' && window.GH) api.init(window);
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  /* ---------------- pure helpers (no DOM, unit-tested) ---------------- */

  // "tag1, tag2، tag3" -> unique trimmed tags
  function parseTags(str) {
    const seen = new Set(); const out = [];
    for (let p of String(str || '').split(/[،,;]/)) {
      p = p.trim().replace(/\s+/g, ' ');
      const key = p.toLowerCase();
      if (p && !seen.has(key)) { seen.add(key); out.push(p.slice(0, 30)); }
      if (out.length >= 20) break;
    }
    return out;
  }

  // Normalize any sessions:list response shape into a flat session array.
  function normalizeSessions(res, gameId) {
    let arr = [];
    if (Array.isArray(res)) arr = res;
    else if (res && Array.isArray(res.sessions)) arr = res.sessions;
    else if (res && res.byGame && typeof res.byGame === 'object') arr = res.byGame[gameId] || [];
    else if (res && typeof res === 'object') arr = Object.values(res).find(v => Array.isArray(v)) || [];
    const gid = (s) => s.gameId ?? s.game ?? (('start' in s || 'end' in s || 'started' in s) ? s.id : undefined);
    return arr.filter(s => s && typeof s === 'object')
      .filter(s => gid(s) === undefined || gid(s) === gameId)
      .map(s => ({ start: +s.start || +s.started || 0, end: +s.end || +s.ended || 0,
        secs: +s.secs || Math.max(0, ((+s.end || 0) - (+s.start || 0)) / 1000) || 0,
        exitCode: s.exitCode ?? s.exit ?? null }));
  }

  // Last `days` calendar buckets (local time) with total seconds per day.
  function bucketSessions(sessions, days, now) {
    days = days || 14; now = now || Date.now();
    const d0 = new Date(now); d0.setHours(0, 0, 0, 0);
    const buckets = [];
    for (let i = days - 1; i >= 0; i--) buckets.push({ t: d0.getTime() - i * 86400000, secs: 0 });
    const idx = (ms) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return Math.round((d.getTime() - buckets[0].t) / 86400000); };
    for (const s of sessions) { const i = idx(s.start); if (i >= 0 && i < days) buckets[i].secs += s.secs || Math.max(0, (s.end - s.start) / 1000) || 0; }
    return buckets;
  }

  // Small SVG bar chart string. Labels via fmtDay(ts) / fmtMins(secs).
  function chartSvg(buckets, o) {
    o = o || {};
    const W = o.w || 460, H = o.h || 110, padB = 16, padT = 6;
    const max = Math.max(60, ...buckets.map(b => b.secs));
    const n = buckets.length, bw = Math.max(4, Math.floor((W - 8) / n) - 4);
    const total = buckets.reduce((a, b) => a + b.secs, 0);
    let bars = '', labels = '';
    buckets.forEach((b, i) => {
      const x = 4 + i * ((W - 8) / n);
      const h = Math.round(((H - padB - padT) * b.secs) / max);
      bars += `<rect x="${x.toFixed(1)}" y="${H - padB - h}" width="${bw}" height="${Math.max(h, b.secs ? 2 : 0)}" rx="2" class="${b.secs ? 'f2-bar' : 'f2-bar0'}"><title>${o.fmtDay ? o.fmtDay(b.t) : ''}: ${o.fmtMins ? o.fmtMins(b.secs) : Math.round(b.secs / 60)}</title></rect>`;
      if (i % Math.ceil(n / 7) === 0) labels += `<text x="${(x + bw / 2).toFixed(1)}" y="${H - 4}" class="f2-axis">${o.fmtDay ? o.fmtDay(b.t) : ''}</text>`;
    });
    return { svg: `<svg viewBox="0 0 ${W} ${H}" dir="ltr" class="f2-chart" role="img">${bars}${labels}</svg>`, total, max };
  }

  // Reducer for covers:progress events -> display state (unit-tested).
  function reduceProgress(st, evt) {
    st = st || { active: false, done: 0, total: 0, results: [] };
    evt = evt || {};
    const next = { active: st.active, done: st.done, total: st.total, results: st.results.slice() };
    if (evt.type === 'start' || (evt.total != null && evt.done == null && !evt.status)) {
      next.active = true; next.total = +evt.total || 0; next.done = 0; next.results = [];
      return next;
    }
    if (evt.type === 'done' || evt.finished || evt.status === 'done-all') { next.active = false; return next; }
    if (evt.type === 'cancel' || evt.cancelled) { next.active = false; return next; }
    if (evt.total != null) next.total = +evt.total;
    if (evt.done != null) next.done = +evt.done;
    const res = evt.result && typeof evt.result === 'object' ? evt.result : null;
    const rstatus = res ? res.status : evt.status;
    if (rstatus && rstatus !== 'start') {
      next.done = evt.done != null ? +evt.done : next.done + 1;
      next.results.push({ id: (res && res.id) || evt.gameId || evt.id || '', title: (res && res.title) || evt.title || evt.game || evt.gameId || '',
        status: rstatus === 'found' || evt.ok === true ? 'found' : rstatus === 'error' || evt.error ? 'error' : 'missing',
        error: (res && (res.reason || res.error)) || evt.error || evt.reason || '' });
      if (next.results.length > 300) next.results = next.results.slice(-300);
    }
    if (next.total && next.done >= next.total) next.active = false;
    return next;
  }

  // Map a launch-failure payload to {reason, detail} reason codes.
  function failureInfo(payload) {
    payload = payload || {};
    // The launcher sends { code: <exit number>, reason: <text>, tail, lastLine } on a crash
    // and { code: null, reason } when the process never started; the numeric code must land
    // in exitCode, never in the string code - otherwise every crash fell through to
    // "unknown" and the panel showed "مش عارف ليه" (reason unknown) for plain exit codes.
    const exitCode = payload.exitCode ?? (typeof payload.code === 'number' ? payload.code : null);
    const code = payload.error && typeof payload.error === 'string' && !exitCode && payload.error in { emulator_missing: 1, core_missing: 1, game_not_found: 1, spawn_failed: 1 }
      ? payload.error
      : (exitCode != null && exitCode !== 0 ? 'exit_code'
        : (typeof payload.code === 'string' ? payload.code
          : (payload.error || /^Could not start/.test(String(payload.reason || '')) ? 'spawn_failed' : 'unknown')));
    const lastLine = typeof payload.lastLine === 'string' ? payload.lastLine
      : (typeof payload.reason === 'string' && payload.reason.includes(': ') ? payload.reason.split(': ').slice(1).join(': ') : '');
    return { code, exitCode, lastLine: lastLine.slice(0, 200), at: payload.at || Date.now(), id: payload.id || payload.gameId || payload.game || '' };
  }

  function discWarn(game) {
    if (!game || !game.system) return null;
    const ev = game.discEvidence;
    if (typeof ev === 'string' && ev && ev !== game.system) return { system: ev };
    return null;
  }

  const pure = { parseTags, normalizeSessions, bucketSessions, chartSvg, reduceProgress, failureInfo, discWarn };

  /* ---------------- renderer module ---------------- */

  function init(win) {
    const doc = win.document;
    const GH = win.GH;
    const t = (k, ...a) => { const v = GH.t(k); return typeof v === 'function' ? v(...a) : v; };
    const esc = GH.esc;
    const inv = (ch, ...a) => (GH.invoke ? GH.invoke : win.api.invoke)(ch, ...a);
    const tryInv = async (ch, ...a) => { try { return await inv(ch, ...a); } catch { return undefined; } };

    Object.assign(I18N.ar, {
      f2Tags: 'الكلمات المميزة', f2TagsPh: 'اكتب كلمة ودوس Enter', f2Add: 'ضيف الكلمة',
      f2Notes: 'ملاحظاتي', f2NotesPh: 'اكتب ملاحظاتك عن اللعبة...', f2Saved: 'اتحفظ',
      f2History: 'تاريخ اللعب', f2HistoryEmpty: 'لسه ماتلعبتش. العبها وأنا هسجّل كل مرة هنا.',
      f2Last14: 'آخر 14 يوم', f2RecentSessions: 'آخر مرات اللعب', f2ExitOk: 'خلصت عادي', f2ExitBad: c => `قفلت بخطأ (${c})`,
      f2FailTitle: 'آخر مرة ماقدرتش أشغّلها', f2FailAt: 'وقت المحاولة', f2ShowLog: 'شوف تفاصيل المشكلة', f2HideLog: 'اخفي التفاصيل', f2CopyLog: 'انسخ التفاصيل', f2Copied: 'نسختها. ابعتها لنا لو محتاج مساعدة', f2Retry: 'جرّب تاني',
      f2Hle: 'وضع بدون BIOS (HLE)', f2HleDefault: 'حسب إعداد الجهاز', f2HleOn: 'شغّال للعبة دي', f2HleOff: 'مطفي للعبة دي',
      f2HleHint: 'لو اللعبة دي بالذات بتعلّق في الوضع العادي أو وضع HLE، ظبطها من هنا من غير ما تغيّر باقي المكتبة.',
      f2Discs: 'الأسطوانات', f2DiscN: n => `أسطوانة ${n}`,
      f2DiscHint: 'لعبة متعددة الأسطوانات: التشغيل العادي بيبدأ من الأولى والمشغّل نفسه يقدر يبدّل بينهم وأنت جوه اللعبة. أو ابدأ من أسطوانة معينة على طول:',
      f2FailExit: c => `المشغّل قفل بخطأ (${c}) بعد ثواني من التشغيل`, f2FailUnknown: 'مش عارف ليه ماشتغلتش', f2NoLog: '(مفيش تفاصيل متاحة)',
      f2Covers: 'تنزيل الأغلفة', f2CoversEnable: 'شغّل تنزيل الأغلفة من النت',
      f2CoversWhat: 'بدوّر على غلاف كل لعبة باسمها في موقع libretro العام وأحفظه عندك أوتوماتيك. تقدر توقّفه من الإعدادات. وأغلفة سويتش مش موجودة على الموقع ده.',
      f2DownloadMissing: 'نزّل الأغلفة الناقصة', f2Cancel: 'إلغاء', f2FetchCover: 'نزّل الغلاف من النت',
      f2CoversOff: 'شغّل تنزيل الأغلفة من الإعدادات الأول', f2Unsupported: 'تنزيل الأغلفة مش متاح للجهاز ده (سويتش)',
      f2Busy: 'الأغلفة لسه بتتحمّل، استنى لما تخلص',
      f2Progress: (d, tot) => `${d} / ${tot}`, f2Found: 'لقيت الغلاف', f2NotFound: 'مالقيتهوش', f2Error: 'حصلت مشكلة', f2Results: 'النتيجة',
      f2BarHide: 'مش محتاج أغلفة', f2MissingN: n => `${n} لعبة من غير غلاف`, f2AllCovered: 'كل الألعاب ليها أغلفة',
      f2WhyNoMatch: 'ماعرفتش ألاقي غلاف بنفس الاسم. دوس «اختار الغلاف بنفسك» وأنا أدوّرلك، أو حط صورة من جهازك',
      f2PickCover: 'اختار الغلاف بنفسك', f2PickTitle: 'اختار غلاف للعبة', f2PickSearch: 'دوّر باسم اللعبة', f2PickNone: 'مفيش نتايج. جرّب كلمة تانية أو اختار صورة من جهازك',
      f2PickFile: 'اختار صورة من جهازك', f2PickDone: 'الغلاف اتحط', f2PickFail: 'ماقدرتش أنزّل الغلاف ده، جرّب غيره', f2PickWait: 'بدوّر…', f2RetryUnmatched: 'جرّب تاني اللي مالقتوش',
      f2ZoomCrop: 'اضبط حجم الغلاف', f2Apply: 'تمام', f2Reset: 'رجّعه زي ما كان', f2Close: 'قفل',
      f2DropSet: 'الغلاف اتغيّر', f2DropBadType: 'الملف ده مش صورة أقدر أستخدمها (png أو jpg أو webp)', f2DropBig: 'الصورة أكبر من 3 ميجا',
      f2DropClear: 'شيل الغلاف ده', f2CoverActions: 'الغلاف',
      f2EmuSettings: 'إعدادات برنامج التشغيل ({name})', f2EmuRevealed: 'فتحتلك مكان المشغّل. شغّله بإيدك وافتح إعداداته.', f2EmuMissing: 'قولي المشغّل فين من الإعدادات الأول',
      f2PadHint: 'بالدراع: A العب · Y مفضلة · B اقفل · بالكيبورد: Enter العب و Esc اقفل',
      f2PadBy: 'بالدراع', f2PadKb: 'بالكيبورد',
      f2DiscWarnTitle: 'الملف شكله بتاع جهاز تاني',
      f2DiscWarn: (a, b) => 'المحتوى جوّه الملف بيقول إنه ' + a + '، بس الملف محطوط في فولدر ' + b + '. الأفضل تنقله لمكانه الصح أو تتأكد منه قبل ما تشغّله.',
    });
    Object.assign(I18N.en, {
      f2Tags: 'Tags', f2TagsPh: 'Add a tag and press Enter', f2Add: 'Add',
      f2Notes: 'My notes', f2NotesPh: 'Write your notes about this game...', f2Saved: 'Saved',
      f2History: 'Play history', f2HistoryEmpty: 'No recorded sessions yet. Play the game and they will show up here.',
      f2Last14: 'Last 14 days', f2RecentSessions: 'Recent sessions', f2ExitOk: 'Exited normally', f2ExitBad: c => `Exited with code ${c}`,
      f2FailTitle: 'Last launch failed', f2FailAt: 'Attempted', f2ShowLog: 'Show launch log', f2HideLog: 'Hide log', f2CopyLog: 'Copy log', f2Copied: 'Copied. Send it to us if you need help', f2Retry: 'Try again',
      f2Hle: 'No-BIOS mode (HLE)', f2HleDefault: 'System default', f2HleOn: 'On for this game', f2HleOff: 'Off for this game',
      f2HleHint: 'If this game alone glitches in the normal mode or in HLE mode, set it here without changing the rest of the library.',
      f2Discs: 'Discs', f2DiscN: n => `Disc ${n}`,
      f2DiscHint: 'Multi-disc game: a normal launch starts at disc 1 and the emulator can swap discs while playing. Or boot a specific disc directly:',
      f2FailExit: c => `The emulator exited with code ${c} seconds after launch`, f2FailUnknown: 'Launch failed for an unknown reason', f2NoLog: '(no log available)',
      f2Covers: 'Cover downloads', f2CoversEnable: 'Enable cover downloads from the internet',
      f2CoversWhat: 'When enabled, clicking the download button looks up box art for each game by name on the public libretro thumbnails server and saves it on your PC. Nothing is downloaded until you enable this and click. Switch covers are not available on this server.',
      f2DownloadMissing: 'Download missing covers', f2Cancel: 'Cancel', f2FetchCover: 'Fetch cover online',
      f2CoversOff: 'Enable cover downloads in Settings first', f2Unsupported: 'Cover downloads are not available for this system (Switch)',
      f2Busy: 'Covers are still downloading, wait for them to finish',
      f2Progress: (d, tot) => `${d} / ${tot}`, f2Found: 'Found', f2NotFound: 'Not found', f2Error: 'Error', f2Results: 'Results',
      f2BarHide: 'No covers needed', f2MissingN: n => `${n} games without a cover`, f2AllCovered: 'All games have covers',
      f2WhyNoMatch: 'No cover found under that name. Tap "Pick the cover yourself" to search by name, or use an image from your device',
      f2PickCover: 'Pick the cover yourself', f2PickTitle: 'Pick a cover for this game', f2PickSearch: 'Search by game name', f2PickNone: 'No results. Try another word or choose an image from your device',
      f2PickFile: 'Choose an image from your device', f2PickDone: 'Cover set', f2PickFail: 'Could not download that cover, try another', f2PickWait: 'Searching…', f2RetryUnmatched: 'Retry the ones not found',
      f2ZoomCrop: 'Zoom / crop cover', f2Apply: 'Apply crop', f2Reset: 'Reset', f2Close: 'Close',
      f2DropSet: 'Cover set', f2DropBadType: 'Not a supported image (png / jpg / webp)', f2DropBig: 'Image is larger than 3 MB',
      f2DropClear: 'Remove custom cover', f2CoverActions: 'Cover',
      f2EmuSettings: '{name} settings', f2EmuRevealed: 'Revealed the emulator file. Run it manually to open its settings.', f2EmuMissing: 'Set the emulator path in Settings first',
      f2PadHint: 'Gamepad: A play · Y favorite · B close · Keyboard: Enter play, Esc close',
      f2PadBy: 'Gamepad', f2PadKb: 'Keyboard',
      f2DiscWarnTitle: 'This file looks like another system',
      f2DiscWarn: (a, b) => 'The content inside says ' + a + ', but the file sits in the ' + b + ' folder. Move it to the right folder, or check it before playing.',
    });

    const f2get = () => ({ ...(GH.state.settings.f2 || {}) });
    const f2save = (f2) => GH.patchSettings({ f2 });
    const coversOn = () => !!(GH.state.settings.library || {}).coversEnabled; // owned by backend B2 (covers:setEnabled)
    const dropped = (id) => (GH.state.settings.f2 || {}).droppedCovers?.[id] || null;
    const cropOf = (id) => (GH.state.settings.f2 || {}).crop?.[id] || null;
    const notesOf = (id) => (GH.state.settings.f2 || {}).notes?.[id] || '';
    const tagsOf = (g) => Array.isArray(g.tags) ? g.tags : ((GH.state.settings.f2 || {}).tags?.[g.id] || []);
    const fmtDay = (ms) => new Date(ms).toLocaleDateString(GH.state.settings.lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'numeric' });
    const fmtWhen = (ms) => new Date(ms).toLocaleString(GH.state.settings.lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' });
    const fmtSecs = (s) => window.ZGUx.fmtDuration(s, GH.state.settings.lang, t('hours'), t('minutes'));

    /* ---- covers download state (driven by covers:progress) ---- */
    let dl = reduceProgress(null, { type: 'start', total: 0 }); dl.active = false;
    let paintTimer = null;
    const handleProgress = (evt) => {
      dl = reduceProgress(dl, evt);
      // Repaint at most ~4x/second: a few hundred results must not rebuild the DOM per cover.
      if (!paintTimer) paintTimer = setTimeout(() => { paintTimer = null; paintDl(); paintCoverBar(); }, 250);
      if (evt && evt.result && evt.result.status) {
        const r = evt.result;
        coverMsg(r.status === 'found' ? t('f2Found') : r.status === 'notfound' ? t('f2NotFound') : r.status === 'error' ? t('f2Error') : '');
      }
      if (!dl.active && (evt.type === 'done' || evt.finished || evt.cancelled || (dl.total && dl.done >= dl.total))) refreshLibrary();
    };
    if (win.api && win.api.on) win.api.on('covers:progress', handleProgress);
    const refreshLibrary = () => { try { GH.patchSettings({}); } catch {} }; // empty patch re-scans and re-renders
    const coverMsg = (txt) => doc.querySelectorAll('[data-f2-covermsg]').forEach(el => { el.textContent = txt || ''; });

    async function startDownload(idsOrMissing) {
      if (!coversOn()) { GH.toast(t('f2CoversOff')); return; }
      if (dl.active) { GH.toast(t('f2Busy')); return; }
      const expected = Array.isArray(idsOrMissing) ? idsOrMissing.length
        : (GH.state.games || []).filter(g => !g.cover && !dropped(g.id)).length;
      dl = reduceProgress(null, { type: 'start', total: expected }); paintDl(); paintCoverBar();
      const r = await tryInv('covers:download', idsOrMissing);
      if (r === undefined || (r && r.ok === false)) {
        dl = reduceProgress(dl, { type: 'done' }); paintDl(); paintCoverBar();
        const msg = r && r.reason === 'disabled' ? t('f2CoversOff') : r && r.reason === 'busy' ? t('f2Busy') : (r && r.error ? String(r.error) : t('f2Error'));
        coverMsg(msg);
        GH.toast(msg);
        return;
      }
      if (r && r.ok && Array.isArray(r.results) && !r.results.length) {
        // Nothing to fetch: every game already has a cover. Close the run so the next tap works.
        dl = reduceProgress(dl, { type: 'done' }); paintDl(); paintCoverBar();
        coverMsg(t('f2AllCovered'));
      }
    }
    const cancelDownload = () => tryInv('covers:cancel');

    /* ---- tags / notes persistence (backend channel first, settings fallback) ---- */
    async function saveTags(g, tags) {
      const viaLib = await tryInv('library:setTags', g.id, tags);
      if (viaLib !== undefined) { await refreshLibrary(); return; }
      if ('tags' in g) { const r = await tryInv('game:patch', g.id, { tags }); if (r) return; }
      const f2 = f2get(); f2.tags = { ...(f2.tags || {}), [g.id]: tags }; await f2save(f2);
    }
    async function saveNotes(g, notes) {
      const f2 = f2get(); f2.notes = { ...(f2.notes || {}), [g.id]: notes }; await f2save(f2);
    }

    /* ---- sessions ---- */
    async function loadSessions(id) {
      let res = await tryInv('sessions:list', id);
      let list = normalizeSessions(res, id);
      if (!list.length && res === undefined) {
        const alt = await tryInv('sessions:list');
        list = normalizeSessions(alt, id);
      }
      if (!list.length && Array.isArray(GH.state.sessions)) list = normalizeSessions(GH.state.sessions, id);
      return list.sort((a, b) => b.start - a.start);
    }

    /* ---- launch failures ---- */
    const failures = {}; // gameId -> {code, exitCode, at}
    const handleFailed = (payload) => {
      const f = failureInfo(payload); if (!f.id) return;
      failures[f.id] = f;
      const g = GH.state.games.find(x => x.id === f.id);
      GH.toast(t('f2FailTitle') + (g ? `: ${g.title}` : ''));
    };
    if (win.api && win.api.on) win.api.on('game:failed', handleFailed);

    /* ---- modal sections ---- */

    // Pad-type hints: which buttons do what inside the game detail window.
    GH.registerModalSection(() => ({
      html: `<div class="f2-sec f2-padhint"><span class="f2-padlead">${esc(t('f2PadBy'))}</span>${['A:' + t('play'), 'Y:' + t('favorites'), 'B:' + t('close')].map(x => { const [k, l] = x.split(':'); return `<span class="f4-hint"><kbd>${esc(k)}</kbd> ${esc(l)}</span>`; }).join('')}<span class="f2-padlead">${esc(t('f2PadKb'))}</span>${['Enter:' + t('play'), 'Esc:' + t('close')].map(x => { const [k, l] = x.split(':'); return `<span class="f4-hint"><kbd>${esc(k)}</kbd> ${esc(l)}</span>`; }).join('')}</div>`,
    }));

    GH.registerModalSection((g) => ({
      html: `<div class="f2-sec">
        <div class="f2-lbl">${esc(t('f2Notes'))}</div>
        <textarea class="field f2-notes" data-f2-notes rows="3" placeholder="${esc(t('f2NotesPh'))}">${esc(notesOf(g.id))}</textarea>
        <div class="row" style="margin:0.375rem 0 0"><button class="btn ghost sm" data-f2-notessave>${esc(t('save'))}</button></div>
      </div>`,
      bind(root) {
        const ta = root.querySelector('[data-f2-notes]');
        ta.onkeydown = (e) => e.stopPropagation();
        root.querySelector('[data-f2-notessave]').onclick = async () => { await saveNotes(g, ta.value); GH.toast(t('f2Saved')); };
        applyCovers(); // modal just opened: re-apply dropped cover + crop to its art
      },
    }));

    GH.registerModalSection((g) => ({
      html: `<div class="f2-sec" data-f2-history><div class="f2-lbl">${esc(t('f2History'))} · ${esc(t('f2Last14'))}</div><div class="hint">${esc(t('f2HistoryEmpty'))}</div></div>`,
      async bind(root) {
        const box = root.querySelector('[data-f2-history]');
        const sessions = await loadSessions(g.id);
        if (!sessions.length) return;
        const buckets = bucketSessions(sessions, 14);
        const { svg, total } = chartSvg(buckets, { fmtDay, fmtMins: fmtSecs });
        const recent = sessions.slice(0, 5).map(s => `<div class="f2-sess">
          <span>${esc(fmtWhen(s.start))}</span><span>${esc(fmtSecs(s.secs))}</span>
          <span class="pill ${!s.exitCode ? 'ok' : 'bad'}">${s.exitCode ? esc(t('f2ExitBad', s.exitCode)) : esc(t('f2ExitOk'))}</span></div>`).join('');
        box.innerHTML = `<div class="f2-lbl">${esc(t('f2History'))} · ${esc(t('f2Last14'))} · ${esc(fmtSecs(total))}</div>${svg}
          <div class="f2-lbl" style="margin-top:0.5rem">${esc(t('f2RecentSessions'))}</div>${recent}`;
      },
    }));

    GH.registerModalSection((g) => {
      const f = failures[g.id]; if (!f) return null;
      const reason = { emulator_missing: t('errEmu'), core_missing: t('errCore'), game_not_found: t('errFile'),
        spawn_failed: t('errSpawn'), exit_code: t('f2FailExit', f.exitCode) }[f.code] || t('f2FailUnknown');
      const detail = f.lastLine ? `<div class="hint" dir="ltr" style="text-align:left">${esc(f.lastLine)}</div>` : '';
      return {
        pinned: true, // answers "why didn't it run" - stays above the collapsed settings
        html: `<div class="f2-sec f2-fail">
          <div class="f2-lbl">${esc(t('f2FailTitle'))}</div>
          <div class="f2-failmsg">${esc(reason)}</div>${detail}
          <div class="hint">${esc(t('f2FailAt'))}: ${esc(fmtWhen(f.at))}</div>
          <div class="row" style="margin:0.375rem 0 0"><button class="btn ghost sm" data-f2-log>${esc(t('f2ShowLog'))}</button> <button class="btn ghost sm" data-f2-copy>${esc(t('f2CopyLog'))}</button> <button class="btn sm" data-f2-retry>${esc(t('f2Retry'))}</button></div>
          <pre class="f2-log hidden" dir="ltr" data-f2-logbox></pre>
        </div>`,
        bind(root) {
          root.querySelector('[data-f2-copy]').onclick = async () => {
            const r = await tryInv('launcher:log', g.id);
            const txt = (r && (r.log || r.tail || r.output)) || (typeof r === 'string' ? r : '') || t('f2NoLog');
            try { await navigator.clipboard.writeText(`${g.title} (${g.system})\n${reason}\n\n${txt}`); GH.toast(t('f2Copied')); } catch { GH.toast(t('f2NoLog')); }
          };
          root.querySelector('[data-f2-retry]').onclick = async () => {
            if (GH.preflight) { const pf = await GH.invoke('g2:preflight', g.id); if (pf && !pf.ok) { GH.preflight.show(g.id, pf.problems || []); return; } }
            const r = await GH.launchGame(g.id); if (!(r && r.declined)) GH.toast(t(r && r.ok ? 'started' : 'errSpawn')); if (r && r.ok && GH.dialog) GH.dialog.closeAll();
          };
          root.querySelector('[data-f2-log]').onclick = async (e) => {
            const box = root.querySelector('[data-f2-logbox]');
            if (!box.classList.contains('hidden')) { box.classList.add('hidden'); e.target.textContent = t('f2ShowLog'); return; }
            const r = await tryInv('launcher:log', g.id);
            box.textContent = (r && (r.log || r.tail || r.output)) || (typeof r === 'string' ? r : '') || t('f2NoLog');
            box.classList.remove('hidden'); e.target.textContent = t('f2HideLog');
          };
        },
      };
    });

    GH.registerModalSection((g) => {
      if (g.system !== 'ps1') return null;
      const cur = typeof g.hleMode === 'boolean' ? g.hleMode : null;
      const opt = (v, lbl) => `<button class="btn ghost sm${cur === v ? ' on' : ''}" data-f2-hle="${v === null ? 'd' : v ? '1' : '0'}">${esc(lbl)}</button>`;
      return {
        html: `<div class="f2-sec">
          <div class="f2-lbl">${esc(t('f2Hle'))}</div>
          <div class="hint">${esc(t('f2HleHint'))}</div>
          <div class="row" style="margin:0.375rem 0 0">${opt(null, t('f2HleDefault'))} ${opt(true, t('f2HleOn'))} ${opt(false, t('f2HleOff'))}</div>
        </div>`,
        bind(root) {
          root.querySelectorAll('[data-f2-hle]').forEach(btn => btn.onclick = async () => {
            const v = btn.getAttribute('data-f2-hle');
            await GH.invoke('game:patch', g.id, { hleMode: v === 'd' ? null : v === '1' });
            if (GH.refresh) await GH.refresh();
          });
        },
      };
    });

    GH.registerModalSection((g) => {
      const w = pure.discWarn(g);
      if (!w) return null;
      return {
        html: `<div class="f2-sec">
          <div class="f2-lbl">${esc(t('f2DiscWarnTitle'))}</div>
          <div class="hint">${esc(t('f2DiscWarn', t('sys')[w.system] || w.system, t('sys')[g.system] || g.system))}</div>
        </div>`,
        bind() {},
      };
    });

    GH.registerModalSection((g) => {
      if (!Array.isArray(g.discs) || g.discs.length < 2) return null;
      return {
        html: `<div class="f2-sec">
          <div class="f2-lbl">${esc(t('f2Discs'))}</div>
          <div class="hint">${esc(t('f2DiscHint'))}</div>
          <div class="row" style="margin:0.375rem 0 0">${g.discs.map((d, i) => `<button class="btn ghost sm" data-f2-disc="${i}">${esc(t('f2DiscN', i + 1))}</button>`).join(' ')}</div>
        </div>`,
        bind(root) {
          root.querySelectorAll('[data-f2-disc]').forEach(btn => btn.onclick = async () => {
            const d = g.discs[Number(btn.getAttribute('data-f2-disc'))];
            if (GH.preflight) { const pf = await GH.invoke('g2:preflight', g.id); if (pf && !pf.ok) { GH.preflight.show(g.id, pf.problems || []); return; } }
            const r = await GH.launchGame(g.id, { boot: d });
            if (!(r && r.declined)) GH.toast(t(r && r.ok ? 'started' : 'errSpawn'));
            if (r && r.ok && GH.dialog) GH.dialog.closeAll();
          });
        },
      };
    });

    GH.registerModalSection((g) => {
      const hasCover = !!(g.cover || dropped(g.id));
      const sysFor = GH.state.systems.find(s => s.id === g.system) || {};
      const emuName = { retroarch: 'RetroArch' }[sysFor.emulator] || sysFor.emulator || '';
      return {
        html: `<div class="f2-sec">
          <div class="f2-lbl">${esc(t('f2CoverActions'))}</div>
          <div class="row" style="margin:0">
            <button class="btn ghost sm" data-f2-fetch>${esc(t('f2FetchCover'))}</button>
            ${hasCover ? `<button class="btn ghost sm" data-f2-zoom>${esc(t('f2ZoomCrop'))}</button>` : ''}
            ${dropped(g.id) ? `<button class="btn ghost sm" data-f2-dropclear>${esc(t('f2DropClear'))}</button>` : ''}
            <button class="btn ghost sm" data-f2-emuset>${esc(t('f2EmuSettings').split('{name}').join(emuName))}</button>
          </div>
          <div class="hint" data-f2-covermsg style="margin:0.125rem 0 0"></div>
        </div>`,
        bind(root) {
          root.querySelector('[data-f2-fetch]').onclick = async () => {
            if (g.system === 'switch') { GH.toast(t('f2Unsupported')); return; }
            if (!coversOn()) {
              // One tap should be enough: run the notice + enable flow right here instead of sending him to Settings.
              let on = false;
              try { if (GH.coversAuto && (await GH.coversAuto.ensureEnabled())) { await GH.invoke('covers:setEnabled', true); await GH.refresh(); on = coversOn(); } } catch { on = false; }
              if (!on) { coverMsg(t('f2CoversOff')); GH.toast(t('f2CoversOff')); return; }
            }
            coverMsg(t('f2Progress', 0, 1));
            await startDownload([g.id]);
          };
          const z = root.querySelector('[data-f2-zoom]');
          if (z) z.onclick = () => openZoom(g);
          const dc = root.querySelector('[data-f2-dropclear]');
          if (dc) dc.onclick = async () => {
            const f2 = f2get(); f2.droppedCovers = { ...(f2.droppedCovers || {}) }; delete f2.droppedCovers[g.id];
            await f2save(f2); applyCovers(); GH.toast(t('f2Saved'));
          };
          root.querySelector('[data-f2-emuset]').onclick = async () => {
            const sys = GH.state.systems.find(s => s.id === g.system);
            const exe = g.exe || (GH.state.emuStatus || {})[sys.emulator] || (GH.state.settings.emulators[sys.emulator] || {}).path;
            const r = await tryInv('launcher:emuSettings', g.id);
            if (r && r.ok) return;
            if (exe) { await tryInv('open', exe); GH.toast(t('f2EmuRevealed')); }
            else GH.toast(t('f2EmuMissing'));
          };
        },
      };
    });

    /* ---- settings section: cover downloads ---- */

    GH.registerSettingsSection('library', () => ({
      html: `<h3>${esc(t('f2Covers'))}</h3>
        <label class="toggle"><input type="checkbox" data-f2-covon ${coversOn() ? 'checked' : ''}> ${esc(t('f2CoversEnable'))}</label>
        <p class="hint">${esc(t('f2CoversWhat'))}</p>
        <div class="row" style="margin:0 0 0.5rem">
          <button class="btn sm" data-f2-dlmissing ${coversOn() ? '' : 'disabled'}>${esc(t('f2DownloadMissing'))}</button>
          <button class="btn ghost sm hidden" data-f2-dlcancel>${esc(t('f2Cancel'))}</button>
        </div>
        <div class="f2-dlstatus hint" data-f2-dlstatus></div>
        <div class="f2-dlbar hidden" data-f2-dlbar><div class="f2-dlfill" data-f2-dlfill></div></div>
        <div class="f2-results" data-f2-results></div>`,
      bind(root) {
        root.querySelector('[data-f2-covon]').onchange = async (e) => {
          const covOn = e.target.checked === true;
          if (covOn && GH.coversAuto && !(await GH.coversAuto.ensureEnabled())) { e.target.checked = false; return; }
          await GH.invoke('covers:setEnabled', covOn); await GH.refresh();
        };
        root.querySelector('[data-f2-dlmissing]').onclick = () => startDownload('missing');
        root.querySelector('[data-f2-dlcancel]').onclick = cancelDownload;
        paintDl();
      },
    }));

    function paintDl() {
      doc.querySelectorAll('[data-f2-dlstatus]').forEach(el => {
        el.textContent = dl.total || dl.done ? t('f2Progress', dl.done, dl.total) : '';
      });
      doc.querySelectorAll('[data-f2-dlbar]').forEach(el => {
        el.classList.toggle('hidden', !dl.active && !dl.total);
        const fill = el.querySelector('[data-f2-dlfill]');
        if (fill) fill.style.width = (dl.total ? Math.round((dl.done / dl.total) * 100) : 0) + '%';
      });
      doc.querySelectorAll('[data-f2-dlcancel]').forEach(el => el.classList.toggle('hidden', !dl.active));
      doc.querySelectorAll('[data-f2-dlmissing]').forEach(el => { el.disabled = !coversOn() || dl.active; });
      doc.querySelectorAll('[data-f2-results]').forEach(el => {
        if (!dl.results.length) { el.innerHTML = ''; return; }
        el.innerHTML = `<div class="f2-lbl">${esc(t('f2Results'))}</div>` + dl.results.slice(-30).map(r =>
          `<div class="f2-resrow"><span class="pill ${r.status === 'found' ? 'ok' : r.status === 'error' ? 'bad' : 'neutral'}">${esc(r.status === 'found' ? t('f2Found') : r.status === 'error' ? t('f2Error') : t('f2NotFound'))}</span>
           <span class="f2-restitle">${esc(r.title)}</span>${r.error ? `<span class="hint">${esc(r.error === 'no-match' ? t('f2WhyNoMatch') : r.error === 'unsupported-system' ? t('f2Unsupported') : String(r.error))}</span>` : ''}${r.status === 'notfound' && r.id ? `<button type="button" class="btn ghost sm" data-f2-pick="${esc(r.id)}">${esc(t('f2PickCover'))}</button>` : ''}</div>`).join('') + (dl.results.some(r => r.status === 'notfound') && !dl.active ? `<button type="button" class="btn sm" data-f2-retry>${esc(t('f2RetryUnmatched'))}</button>` : '');
        el.querySelectorAll('[data-f2-pick]').forEach(b => { b.onclick = () => openPick(b.dataset.f2Pick); });
        el.querySelectorAll('[data-f2-retry]').forEach(b => { b.onclick = () => startDownload('missing'); });
      });
    }

    /* ---- system-view cover bar (injected via onRender) ---- */

    function paintCoverBar() {
      const active = doc.querySelector('#nav .navbtn.active');
      const viewId = active && active.dataset.view;
      doc.querySelectorAll('.f2-coverbar').forEach(el => el.remove());
      if (!viewId || !GH.state.systems.some(s => s.id === viewId)) return;
      const games = GH.state.games.filter(g => g.system === viewId);
      if (!games.length) return;
      const missing = games.filter(g => !g.cover && !dropped(g.id)).length;
      const dkey = 'zg.covbar.hide.' + viewId; let hiddenAt = 0; try { hiddenAt = Number(localStorage.getItem(dkey)) || 0; } catch { hiddenAt = 0; }
      if (hiddenAt && missing && missing <= hiddenAt && !dl.active) return; // dismissed at this many missing; shows again when more games lack a cover
      const bar = doc.createElement('div');
      bar.className = 'f2-coverbar';
      bar.innerHTML = `<span>${missing ? esc(t('f2MissingN', missing)) : esc(t('f2AllCovered'))}</span>
        <button class="btn sm" data-f2-bardl ${coversOn() && missing && !dl.active && viewId !== 'switch' ? '' : 'disabled'}>${esc(t('f2DownloadMissing'))}</button>
        <button class="btn ghost sm hidden" data-f2-barcancel>${esc(t('f2Cancel'))}</button>
        ${missing ? `<button class="btn ghost sm" data-f2-barhide>${esc(t('f2BarHide'))}</button>` : ''}
        <span class="hint" data-f2-barstatus>${dl.total || dl.done ? esc(t('f2Progress', dl.done, dl.total)) : ''}</span>
        <div class="f2-dlbar ${dl.active || dl.total ? '' : 'hidden'}" data-f2-bardlbar><div class="f2-dlfill" style="width:${dl.total ? Math.round((dl.done / dl.total) * 100) : 0}%"></div></div>`;
      const content = doc.querySelector('#content');
      content.insertBefore(bar, content.firstChild);
      bar.querySelector('[data-f2-bardl]').onclick = () => startDownload(games.filter(g => !g.cover && !dropped(g.id)).map(g => g.id));
      const hb = bar.querySelector('[data-f2-barhide]'); if (hb) hb.onclick = () => { try { localStorage.setItem(dkey, String(missing)); } catch { /* storage may be blocked */ } bar.remove(); };
      bar.querySelector('[data-f2-barcancel]').onclick = cancelDownload;
      bar.querySelector('[data-f2-barcancel]').classList.toggle('hidden', !dl.active);
    }

    /* ---- dropped covers + crop overlays ---- */

    function applyCovers() {
      const f2 = GH.state.settings.f2 || {};
      doc.querySelectorAll('.card[data-id] .art').forEach(art => {
        const id = art.closest('.card').dataset.id;
        const d = f2.droppedCovers?.[id], c = f2.crop?.[id];
        if (d) { art.style.backgroundImage = `url("${d}")`; art.style.fontSize = '0'; } // fontSize 0 hides initials; badge keeps its own
        if (c && (d || (GH.state.games.find(g => g.id === id) || {}).cover)) {
          art.style.backgroundSize = `${c.z * 100}%`; art.style.backgroundPosition = `${c.x}% ${c.y}%`;
        }
      });
      const dlgArt = doc.querySelector('.zdet .art');
      if (dlgArt) {
        const titleEl = doc.querySelector('.zdet-dlg .ds-title');
        const g = GH.state.games.find(x => titleEl && x.title === titleEl.textContent);
        if (g) {
          const d = f2.droppedCovers?.[g.id], c = f2.crop?.[g.id];
          if (d) { dlgArt.style.backgroundImage = `url("${d}")`; dlgArt.style.fontSize = '0'; }
          if (c && (d || g.cover)) { dlgArt.style.backgroundSize = `${c.z * 100}%`; dlgArt.style.backgroundPosition = `${c.x}% ${c.y}%`; }
        }
      }
    }

    GH.onRender(() => { paintCoverBar(); applyCovers(); });

    /* ---- drag & drop a cover image onto a card or the modal art ---- */

    const okType = (f) => /^image\/(png|jpe?g|webp)$/.test(f.type) || /\.(png|jpe?g|webp)$/i.test(f.name);
    function wireDrop() {
      let dragEl = null;
      doc.addEventListener('dragover', (e) => {
        const card = e.target.closest && (e.target.closest('.card[data-id]') || e.target.closest('.zdet .art'));
        if (!card) return;
        e.preventDefault();
        if (dragEl !== card) { if (dragEl) dragEl.classList.remove('f2-drag'); dragEl = card; card.classList.add('f2-drag'); }
      });
      doc.addEventListener('dragleave', (e) => { if (dragEl && (!e.relatedTarget || !dragEl.contains(e.relatedTarget))) { dragEl.classList.remove('f2-drag'); dragEl = null; } });
      doc.addEventListener('drop', async (e) => {
        const card = e.target.closest && (e.target.closest('.card[data-id]') || e.target.closest('.zdet .art'));
        if (dragEl) { dragEl.classList.remove('f2-drag'); dragEl = null; }
        if (!card) return;
        e.preventDefault();
        const id = card.dataset.id || (() => { const h = doc.querySelector('.zdet-dlg .ds-title'); const g = GH.state.games.find(x => h && x.title === h.textContent); return g && g.id; })();
        const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (!id || !file) return;
        if (!okType(file)) { GH.toast(t('f2DropBadType')); return; }
        if (file.size > 3 * 1024 * 1024) { GH.toast(t('f2DropBig')); return; }
        await setOwnCover(id, file);
      });
    }
    async function setOwnCover(id, file) {
      if (!okType(file)) { GH.toast(t('f2DropBadType')); return false; }
      if (file.size > 3 * 1024 * 1024) { GH.toast(t('f2DropBig')); return false; }
      const dataUrl = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
      // keep the file cover too: backend channel wins when present (B2 covers:setFromData), else store inline
      const viaBackend = await tryInv('covers:setFromData', id, dataUrl);
      if (viaBackend === undefined || (viaBackend && viaBackend.ok === false)) {
        const f2 = f2get(); f2.droppedCovers = { ...(f2.droppedCovers || {}), [id]: dataUrl };
        await f2save(f2);
      } else await refreshLibrary();
      applyCovers(); GH.toast(t('f2DropSet'));
      return true;
    }
    // Manual fallback for a name mismatch: search the cover index by name, or use a local image.
    function openPick(id) {
      const g = (GH.state.games || []).find(x => x.id === id);
      if (!g || !GH.dialog) return;
      const body = doc.createElement('div');
      body.className = 'f2-pick';
      body.innerHTML = `<input type="search" class="f2-picksearch" value="${esc(g.title || '')}" placeholder="${esc(t('f2PickSearch'))}" aria-label="${esc(t('f2PickSearch'))}">
        <div class="f2-picklist" role="listbox"></div>
        <div class="f2-pickfile"><label class="btn ghost sm">${esc(t('f2PickFile'))}<input type="file" accept="image/png,image/jpeg,image/webp" hidden></label></div>`;
      const d = GH.dialog.open({ title: t('f2PickTitle') + ' - ' + (g.title || ''), body, size: 'md', actions: [{ id: 'close', label: t('f2Close') }] });
      const input = body.querySelector('.f2-picksearch'), list = body.querySelector('.f2-picklist');
      let seq = 0, timer = null;
      const run = async () => {
        const my = ++seq;
        list.textContent = t('f2PickWait');
        const r = await tryInv('covers:suggest', id, input.value);
        if (my !== seq) return;
        const names = r && r.ok && Array.isArray(r.names) ? r.names : [];
        if (!names.length) { list.textContent = t('f2PickNone'); return; }
        list.innerHTML = names.map(n => `<button type="button" class="btn ghost sm f2-pickitem" role="option" data-name="${esc(n)}">${esc(n)}</button>`).join('');
        list.querySelectorAll('[data-name]').forEach(b => { b.onclick = async () => {
          list.querySelectorAll('button').forEach(x => { x.disabled = true; });
          const pr = await tryInv('covers:pick', id, b.dataset.name);
          if (pr && pr.ok) { await refreshLibrary(); applyCovers(); GH.toast(t('f2PickDone')); try { d.close(null); } catch {} }
          else { GH.toast(t('f2PickFail')); list.querySelectorAll('button').forEach(x => { x.disabled = false; }); }
        }; });
      };
      input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 350); });
      body.querySelector('input[type=file]').addEventListener('change', async (e) => {
        const f = e.target.files && e.target.files[0];
        if (f && await setOwnCover(id, f)) { try { d.close(null); } catch {} }
      });
      run();
    }
    wireDrop();

    /* ---- zoom / crop overlay: shared GH.dialog (integrator component) ---- */

    function openZoom(g) {
      const src = dropped(g.id) || (g.cover ? GH.fileUrl(g.cover) : null);
      if (!src) return;
      const cur = cropOf(g.id) || { z: 1, x: 50, y: 50 };
      let z = cur.z, x = cur.x, y = cur.y;
      const body = doc.createElement('div');
      body.className = 'f2-zoombody';
      body.innerHTML = `<div class="f2-viewport"><img class="f2-zoomimg" src="${src}" draggable="false" alt=""></div>
        <input type="range" class="f2-zoomrange" min="1" max="4" step="0.05" value="${z}" aria-label="${esc(t('f2ZoomCrop'))}">`;
      const img = body.querySelector('.f2-zoomimg');
      const range = body.querySelector('.f2-zoomrange');
      const paint = () => { img.style.transform = `translate(calc(${(50 - x).toFixed(2)}%), calc(${(50 - y).toFixed(2)}%)) scale(${z})`; };
      const clamp = () => { const m = 50 * (1 - 1 / z) || 0; x = Math.min(50 + m, Math.max(50 - m, x)); y = Math.min(50 + m, Math.max(50 - m, y)); };
      const d = GH.dialog.open({
        title: `${t('f2ZoomCrop')} · ${g.title}`,
        body, size: 'lg',
        actions: [
          { id: 'apply', label: t('f2Apply'), primary: true, onClick: async () => {
            const f2 = f2get(); f2.crop = { ...(f2.crop || {}), [g.id]: { z, x, y } };
            await f2save(f2); applyCovers(); GH.toast(t('f2Saved'));
          } },
          { id: 'reset', label: t('f2Reset'), variant: 'ghost', onClick: () => { z = 1; x = 50; y = 50; range.value = 1; paint(); return false; } },
          { id: 'close', label: t('f2Close'), variant: 'ghost' },
        ],
      });
      paint();
      range.oninput = () => { z = +range.value; clamp(); paint(); };
      range.onkeydown = (e) => e.stopPropagation();
      body.querySelector('.f2-viewport').addEventListener('wheel', (e) => {
        e.preventDefault(); z = Math.min(4, Math.max(1, z - Math.sign(e.deltaY) * 0.15)); range.value = z; clamp(); paint();
      }, { passive: false });
      let drag = null;
      body.querySelector('.f2-viewport').addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, bx: x, by: y }; e.target.setPointerCapture(e.pointerId); });
      body.querySelector('.f2-viewport').addEventListener('pointermove', (e) => {
        if (!drag) return;
        const vp = body.querySelector('.f2-viewport').getBoundingClientRect();
        x = drag.bx - ((e.clientX - drag.x) / vp.width) * 100 / z;
        y = drag.by - ((e.clientY - drag.y) / vp.height) * 100 / z;
        clamp(); paint();
      });
      body.querySelector('.f2-viewport').addEventListener('pointerup', () => { drag = null; });
    }


    // hooks for the E2E screenshot harness (mocked invoke + synthetic progress)
    GH.f2 = {
      _progress: handleProgress, _failed: handleFailed, _openZoom: openZoom,
      _dl: () => dl, _tagsOf: tagsOf, _saveTags: saveTags, _startDownload: startDownload,
    };
  }

  return { pure, init };
});
