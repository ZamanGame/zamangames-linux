// OWNER: G1. Settings card for per-emulator graphics profiles (G1 feature).
// Uses only window.GH and window.ZGGraphics (src/graphics.js, loaded before this file).
// Strings live here in both languages, same pattern as ui/example.js and ui/settings-extra.js.
(() => {
  const G = window.ZGGraphics;

  Object.assign(I18N.ar, {
    gfxTitle: 'جودة الصورة', gfxHint: 'البرنامج بيفحص جهازك وبيختار المستوى المناسب لوحده. غيّره من هنا لو عايز.', gfxPerEmu: 'ضبط لكل مشغّل (متقدم)', gfxPerEmuHint: 'بيكتب الإعدادات في ملف كل مشغّل. تغيير وضوح الصورة فوق بيرجّعهم تاني زي المستوى.',
    gfxFilter: 'فلتر الشكل', gfxFilterHint: 'بيشتغل على ألعاب RetroArch. حادة هي الافتراضية. لسه ما اتجرّبش على جهازك.', gfxFilterSharp: 'حادة', gfxFilterSmooth: 'ناعمة', gfxFilterCrt: 'CRT (شاشة قديمة)',
    gfxClarity: 'وضوح الصورة', gfxClarityHint: 'بيظبط ألعاب سوني ونينتندو وسيجا مرة واحدة. الأنظمة القديمة 2D بتفضل زي ما هي.',
    gfxClarityHd: 'عالي (HD)', gfxClarityBal: 'متوسط', gfxClaritySd: 'خفيف', gfxClarityFit: ' (مناسب لجهازك)',
    gfxClarityHeavy: 'المستوى ده أعلى من اللي يناسب جهازك، وممكن يبقى تقيل.',
    gfxProfile: 'المستوى', gfxMult: 'تكبير الصورة (3x = أوضح 3 أضعاف)', gfxPerf: 'خفيف', gfxBal: 'متوسط', gfxQual: 'عالي',
    gfxNoScale: 'المشغّل ده مفيهوش تكبير للصورة', gfxSaved: 'حفظت إعدادات الصورة',
    gfxTv: 'شكل الشاشة', gfxTvHint: 'لو عندك تليفزيون عريض أو 4K اختار الأنسب. ملء الشاشة بيتبع إعداد «ملء الشاشة» في عام.',
    gfxModeDefault: 'زي ما المشغّل بيختار', gfxModeWide: 'تليفزيون عريض / 4K (16:9)', gfxModePixel: 'بكسل كامل (أدق صورة)', gfxModeStretch: 'مدّ الصورة لملء الشاشة',
    gfxGame: 'إعدادات اللعبة دي', gfxGameHint: 'كل لعبة بتاخد إعدادات مناسبة لجهازك لوحدها. لو اللعبة دي تقيلة أو شكلها مش عاجبك، عدّلها هنا؛ وارجع لـ«تلقائي» في أي وقت.', gfxGameDefault: 'تلقائي حسب جهازك وشاشتك', gfxGameAutoShort: 'تلقائي', gfxGameNow: 'الشغّال دلوقتي', gfxSrcEmu: 'من إعدادك للمشغّل', gfxSrcManual: 'معدّل إيدك للعبة دي',
    gfxShowFps: 'وريني عدّاد الفريمات', gfxShowFpsHint: 'بيظهر رقم الفريمات فوق اللعبة في RetroArch. مقفول افتراضياً. لسه ما اتجرّبش على جهازك.', gfxMaxFps: 'أقصى فريمات', gfxMaxFpsHint: 'بيسرّع PS3 وXbox 360 على قد جهازك، وممكن يقلل الصورة شوية على الأجهزة الضعيفة. أول ما تطفيه إعداداتك بترجع زي ما كانت.', gfxPerfGrp: 'الأداء',
    gfxMaxFpsGame: 'أقصى فريمات للعبة دي', gfxMaxFpsFollow: 'زي الإعداد العام', gfxMaxFpsOn: 'شغّال', gfxMaxFpsOff: 'مطفي',
  });
  Object.assign(I18N.en, {
    gfxTitle: 'Graphics', gfxHint: 'The app checks your PC and picks the right level by itself. Change it here if you want.', gfxPerEmu: 'Per-emulator settings (advanced)', gfxPerEmuHint: 'Written to each emulator\'s own config. Changing picture clarity above resets them to follow the level.', gfxPerfGrp: 'Performance',
    gfxFilter: 'Screen filter', gfxFilterHint: 'Works on RetroArch games. Sharp is the default. Not yet confirmed on your PC.', gfxFilterSharp: 'Sharp', gfxFilterSmooth: 'Smooth', gfxFilterCrt: 'CRT (old screen)',
    gfxClarity: 'Picture clarity', gfxClarityHint: 'Tunes Sony, Nintendo and Sega games in one step. Older 2D systems stay as they are.',
    gfxClarityHd: 'High (HD)', gfxClarityBal: 'Balanced', gfxClaritySd: 'Light (SD)', gfxClarityFit: ' (fits your PC)',
    gfxClarityHeavy: 'This level is above what your PC suits, so it may run slowly.',
    gfxProfile: 'Level', gfxMult: 'Resolution multiplier', gfxPerf: 'Light', gfxBal: 'Balanced', gfxQual: 'High',
    gfxNoScale: 'No global resolution key', gfxSaved: 'Graphics settings saved',
    gfxTv: 'Screen shape', gfxTvHint: 'On a widescreen or 4K TV pick the best fit. Fullscreen follows the Fullscreen switch in General.',
    gfxModeDefault: 'Emulator default', gfxModeWide: 'Widescreen / 4K TV (16:9)', gfxModePixel: 'Pixel perfect (sharpest)', gfxModeStretch: 'Stretch to fill the screen',
    gfxGame: 'Settings for this game', gfxGameHint: 'Every game gets settings chosen for your PC automatically. If this game is heavy or looks off, edit it here; switch back to Automatic any time.', gfxGameDefault: 'Automatic (this PC and screen)', gfxGameAutoShort: 'Auto', gfxGameNow: 'In effect now', gfxSrcEmu: 'From your emulator setting', gfxSrcManual: 'Edited for this game',
    gfxShowFps: 'FPS counter', gfxShowFpsHint: 'Shows the frame rate over the game in RetroArch. Off by default. Not yet confirmed on your PC.', gfxMaxFps: 'Max FPS', gfxMaxFpsHint: 'Tunes the heavy emulators (PS3, Xbox 360) for the highest frame rate your PC can reach, trading some picture quality on weak machines. Turning it off restores your settings exactly as they were.',
    gfxMaxFpsGame: 'Max FPS for this game', gfxMaxFpsFollow: 'Same as the general setting', gfxMaxFpsOn: 'On', gfxMaxFpsOff: 'Off',
  });

  const PROFKEY = { performance: 'gfxPerf', balanced: 'gfxBal', quality: 'gfxQual' };
  // Explicit label keys per display mode; building them from the mode name breaks on
  // multi-word modes (widescreen -> gfxModeWidescreen, which does not exist -> "undefined").
  const MODEKEY = { default: 'gfxModeDefault', widescreen: 'gfxModeWide', pixelPerfect: 'gfxModePixel', stretch: 'gfxModeStretch' };

  GH.registerSettingsSection('graphics', () => {
    if (!G) return null;
    const cur = (GH.state && GH.state.settings && GH.state.settings.graphics) || {};
    const profOf = (id) => { const c = cur[id] || {}; return G.PROFILES.includes(c.profile) ? c.profile : 'balanced'; };
    const stNow = (GH.state && GH.state.settings) || {};
    const hwLevel = G.levelForTier(stNow.hwProfile && G.HARDWARE_TIERS[stNow.hwProfile] ? stNow.hwProfile : 'high');
    const levelNow = G.clarityOf(stNow);
    const LEVELKEY = { hd: 'gfxClarityHd', balanced: 'gfxClarityBal', sd: 'gfxClaritySd' };
    const heavy = G.CLARITY_LEVELS.indexOf(levelNow) < G.CLARITY_LEVELS.indexOf(hwLevel);
    const clarityRow = `<div class="zg-gfx-all"><div class="lbl">${GH.t('gfxClarity')}</div>
      <select data-gfx-clarity aria-label="${GH.t('gfxClarity')}">${G.CLARITY_LEVELS.map((l) => `<option value="${l}" ${l === levelNow ? 'selected' : ''}>${GH.t(LEVELKEY[l])}${l === hwLevel ? GH.t('gfxClarityFit') : ''}</option>`).join('')}</select>
      <span class="hint">${GH.t('gfxClarityHint')}${heavy ? ' ' + GH.t('gfxClarityHeavy') : ''}</span></div>`;
    const rows = G.listEmulators().map((id) => {
      const e = G.getEmulator(id);
      const c = cur[id] || {};
      const prof = G.PROFILES.includes(c.profile) ? c.profile : 'balanced';
      const mult = c.multiplier != null ? c.multiplier : G.PROFILE_MULTIPLIER[prof];
      const opts = G.PROFILES.map((p) =>
        `<option value="${p}" ${p === prof ? 'selected' : ''}>${GH.t(PROFKEY[p])}</option>`).join('');
      const multCtl = e.resolution
        ? `<input class="field zg-gfx-mult" type="number" dir="ltr" min="${e.resolution.min != null ? e.resolution.min : 1}"${e.resolution.max != null ? ` max="${e.resolution.max}"` : ''} step="${e.resolution.integer === false ? '0.5' : '1'}" value="${GH.esc(String(mult))}" data-gfx-mult="${id}" aria-label="${GH.t('gfxMult')}">`
        : `<span class="hint">${GH.t('gfxNoScale')}</span>`;
      return `<div class="zg-gfx-row"><div class="lbl">${GH.esc(e.name)}</div>
        <select data-gfx-prof="${id}" aria-label="${GH.t('gfxProfile')}">${opts}</select>${multCtl}</div>`;
    }).join('');
    const maxFpsRow = `<div class="zg-gfx-all">
      <label class="toggle"><input type="checkbox" data-gfx-maxfps ${(GH.state && GH.state.settings && GH.state.settings.maxFps) ? 'checked' : ''}> ${GH.t('gfxMaxFps')}</label>
      <span class="hint">${GH.t('gfxMaxFpsHint')}</span></div>`;
    const FKEY = { sharp: 'gfxFilterSharp', smooth: 'gfxFilterSmooth', crt: 'gfxFilterCrt' };
    const filterNow = (GH.state && GH.state.settings && FKEY[GH.state.settings.screenFilter]) ? GH.state.settings.screenFilter : 'sharp';
    const filterRow = `<div class="zg-gfx-all"><div class="lbl">${GH.t('gfxFilter')}</div>
      <select data-gfx-filter aria-label="${GH.t('gfxFilter')}">${Object.keys(FKEY).map((f) => `<option value="${f}" ${f === filterNow ? 'selected' : ''}>${GH.t(FKEY[f])}</option>`).join('')}</select>
      <span class="hint">${GH.t('gfxFilterHint')}</span></div>`;
    const showFpsRow = `<div class="zg-gfx-all">
      <label class="toggle"><input type="checkbox" data-gfx-showfps ${(GH.state && GH.state.settings && GH.state.settings.showFps) ? 'checked' : ''}> ${GH.t('gfxShowFps')}</label>
      <span class="hint">${GH.t('gfxShowFpsHint')}</span></div>`;
    const mode = G.DISPLAY_MODES.includes((cur.display || {}).mode) ? cur.display.mode : G.DISPLAY_MODE_DEFAULT;
    const modeRow = `<div class="zg-gfx-all"><div class="lbl">${GH.t('gfxTv')}</div>
      <select data-gfx-display aria-label="${GH.t('gfxTv')}">${G.DISPLAY_MODES.map((m) => `<option value="${m}" ${m === mode ? 'selected' : ''}>${GH.t(MODEKEY[m] || 'gfxModeDefault')}</option>`).join('')}</select>
      <span class="hint">${GH.t('gfxTvHint')}</span></div>`;
    return {
      html: `<h3>${GH.t('gfxTitle')}</h3><p class="hint">${GH.t('gfxHint')}</p>${clarityRow}${filterRow}${modeRow}<h4 class="zg-gfx-grp">${GH.t('gfxPerfGrp')}</h4>${maxFpsRow}${showFpsRow}<details class="adv"><summary>${GH.t('gfxPerEmu')}</summary><p class="hint">${GH.t('gfxPerEmuHint')}</p>${rows}</details>`,
      bind(root) {
        const saveDisplay = (ev) => {
          const graphics = Object.assign({}, (GH.state && GH.state.settings && GH.state.settings.graphics) || {});
          graphics.display = Object.assign({}, graphics.display, { mode: ev.target.value });
          GH.patchSettings({ graphics });
          if (GH.toast) GH.toast(GH.t('gfxSaved'));
        };
        root.querySelector('[data-gfx-display]').onchange = saveDisplay;
        const clEl = root.querySelector('[data-gfx-clarity]');
        if (clEl) clEl.onchange = () => {
          if (!G.CLARITY_LEVELS.includes(clEl.value)) return;
          GH.patchSettings({ clarity: clEl.value });
          if (GH.toast) GH.toast(GH.t('gfxSaved'));
        };
        const flEl = root.querySelector('[data-gfx-filter]');
        if (flEl) flEl.onchange = () => { GH.patchSettings({ screenFilter: flEl.value }); if (GH.toast) GH.toast(GH.t('gfxSaved')); };
        const sfEl = root.querySelector('[data-gfx-showfps]');
        if (sfEl) sfEl.onchange = () => { GH.patchSettings({ showFps: sfEl.checked }); if (GH.toast) GH.toast(GH.t('gfxSaved')); };
        const mfEl = root.querySelector('[data-gfx-maxfps]');
        if (mfEl) mfEl.onchange = () => { GH.patchSettings({ maxFps: mfEl.checked }); if (GH.toast) GH.toast(GH.t('gfxSaved')); };
        const save = (id) => {
          const pEl = root.querySelector(`[data-gfx-prof="${id}"]`);
          const mEl = root.querySelector(`[data-gfx-mult="${id}"]`);
          const graphics = Object.assign({}, (GH.state && GH.state.settings && GH.state.settings.graphics) || {});
          graphics[id] = Object.assign({}, graphics[id], { profile: pEl.value });
          if (mEl && Number.isFinite(mEl.valueAsNumber)) graphics[id].multiplier = mEl.valueAsNumber;
          GH.patchSettings({ graphics });
          if (GH.toast) GH.toast(GH.t('gfxSaved'));
        };
        root.querySelectorAll('[data-gfx-prof]').forEach((el) => { el.onchange = () => save(el.dataset.gfxProf); });
        root.querySelectorAll('[data-gfx-mult]').forEach((el) => { el.onchange = () => save(el.dataset.gfxMult); });
      },
    };
  });

  // Per-game settings in the game detail dialog: ready options only (quality, filter,
  // fullscreen, safe graphics). Saved to settings.graphicsPerGame[game id]; an empty entry
  // means the game follows the emulator. Raw numbers live under the advanced fold.
  Object.assign(I18N.ar, {
    pgHead: 'الصورة والعرض', pgQual: 'جودة الصورة', pgQualHint: 'سريعة أخف على جهازك. أحلى أحسن شكل لكن أتقل.', pgFilter: 'نعومة الصورة', pgFull: 'طريقة العرض', pgSafe: 'وضع الأمان',
    pgAuto: 'تلقائي (حسب جهازك)', pgFast: 'سريعة', pgMid: 'متوازنة', pgBest: 'أحلى',
    pgSoft: 'ناعمة (الحواف مصقولة)', pgSharp: 'حادة (بكسلات واضحة زي زمان)', pgFullFollow: 'زي باقي الألعاب', pgFullOn: 'ملء الشاشة', pgFullOff: 'في نافذة',
    pgSafeHint: 'شغّله لو اللعبة بتقفل أو بتهنّج. بيخلّي الصورة أبسط وأخف، واللعبة غالباً بتشتغل. تقدر ترجّع إعداداتك في أي وقت.',
    pgSafeOn: 'اللعبة دي شغّالة بالوضع الآمن، فالصورة أبسط من المعتاد.', pgRestore: 'رجّع الإعدادات الأصلية', pgAdv: 'خيارات إضافية',
    pgRestored: 'رجّعت الإعدادات الأصلية', pgSafeToast: 'الوضع الآمن اشتغل',
  });
  Object.assign(I18N.en, {
    pgHead: 'Picture and display', pgQualHint: 'Fast is lighter on your PC. Best looks nicest but is heavier.', pgQual: 'Picture quality', pgFilter: 'Picture smoothness', pgFull: 'Display', pgSafe: 'Safe mode',
    pgAuto: 'Automatic', pgFast: 'Faster', pgMid: 'Medium', pgBest: 'Better',
    pgSoft: 'Smooth', pgSharp: 'Sharp', pgFullFollow: 'Same as global setting', pgFullOn: 'Fullscreen', pgFullOff: 'Windowed',
    pgSafeHint: 'Turn this on if the game crashes or freezes. It makes the picture lighter.',
    pgSafeOn: 'This game runs with safe graphics.', pgRestore: 'Restore original settings', pgAdv: 'Advanced',
    pgRestored: 'Original settings restored', pgSafeToast: 'Safe graphics on',
  });
  Object.assign(I18N.ar, { pgSafeRetry: 'اللعبة قفلت. بشغّلها تاني بالوضع الآمن...', pgSafeFailed: 'برضه ماشتغلتش. رجّعت إعداداتك زي ما كانت.' });
  Object.assign(I18N.en, { pgSafeRetry: 'The game closed. Trying again with safe graphics...', pgSafeFailed: 'Still failed. Original settings restored.' });
  if (window.api && window.api.on) {
    window.api.on('game:safe-retry', () => { if (GH.toast) GH.toast(GH.t('pgSafeRetry')); });
    window.api.on('game:safe-failed', () => { if (GH.toast) GH.toast(GH.t('pgSafeFailed')); });
  }
  if (GH.registerModalSection) GH.registerModalSection((g) => {
    if (!G || !g || !g.id) return null;
    const sys = ((GH.state && GH.state.systems) || []).find((s) => s.id === g.system);
    const emuId = sys && sys.emulator;
    const e = emuId && G.getEmulator(emuId);
    if (!e) return null;
    const stAll = () => (GH.state && GH.state.settings) || {};
    const getEntry = () => (stAll().graphicsPerGame || {})[g.id] || {};
    const cur = getEntry();
    const sel = (attr, label, list, val) => `<label class="pg-row"><span class="lbl">${GH.t(label)}</span><select data-pg="${attr}" aria-label="${GH.t(label)}">${list.map(([v, k]) => `<option value="${v}" ${String(v) === String(val) ? 'selected' : ''}>${GH.t(k)}</option>`).join('')}</select></label>`;
    const qList = [['', 'pgAuto'], ['performance', 'pgFast'], ['balanced', 'pgMid'], ['quality', 'pgBest']];
    const fList = [['', 'pgAuto'], ['on', 'pgSoft'], ['off', 'pgSharp']];
    const fsVal = typeof cur.fullscreen === 'boolean' ? (cur.fullscreen ? 'on' : 'off') : '';
    const fsList = [['', 'pgFullFollow'], ['on', 'pgFullOn'], ['off', 'pgFullOff']];
    const mult = e.resolution
      ? `<label class="pg-row"><span class="lbl">${GH.t('gfxMult')}</span><input class="field zg-gfx-mult" type="number" dir="ltr" min="${e.resolution.min != null ? e.resolution.min : 1}"${e.resolution.max != null ? ` max="${e.resolution.max}"` : ''} step="${e.resolution.integer === false ? '0.5' : '1'}" value="${cur.multiplier != null ? GH.esc(String(cur.multiplier)) : ''}" placeholder="${GH.t('gfxGameAutoShort')}" data-ggfx-mult aria-label="${GH.t('gfxMult')}"></label>`
      : '';
    const MAXFPS_EMUS = ['rpcs3', 'xenia'];
    const mfCur = ((stAll().maxFpsGames) || {})[g.id];
    const mfSel = MAXFPS_EMUS.includes(emuId)
      ? `<label class="pg-row"><span class="lbl">${GH.t('gfxMaxFpsGame')}</span><select data-ggfx-maxfps aria-label="${GH.t('gfxMaxFpsGame')}">
        <option value="" ${mfCur == null ? 'selected' : ''}>${GH.t('gfxMaxFpsFollow')}</option>
        <option value="on" ${mfCur === true ? 'selected' : ''}>${GH.t('gfxMaxFpsOn')}</option>
        <option value="off" ${mfCur === false ? 'selected' : ''}>${GH.t('gfxMaxFpsOff')}</option></select></label>`
      : '';
    const html = `<div class="zg-gfx-game pg-sec"><div class="lbl">${GH.t('pgHead')}</div>
        ${sel('profile', 'pgQual', qList, G.PROFILES.includes(cur.profile) ? cur.profile : '')}
        <div class="hint">${GH.t('pgQualHint')}</div>
        ${sel('smooth', 'pgFilter', fList, cur.smooth === 'on' || cur.smooth === 'off' ? cur.smooth : '')}
        ${sel('fullscreen', 'pgFull', fsList, fsVal)}
        <label class="pg-row pg-safe"><input type="checkbox" data-pg-safe ${cur.safe ? 'checked' : ''}><span>${GH.t('pgSafe')}</span></label>
        <div class="hint" data-pg-safehint>${GH.t(cur.safe ? 'pgSafeOn' : 'pgSafeHint')}</div>
        <button class="btn ghost sm" data-pg-restore ${cur.safe ? '' : 'hidden'}>${GH.t('pgRestore')}</button>
        <details class="pg-adv"><summary>${GH.t('pgAdv')}</summary>${mult}${mfSel}</details></div>`;
    return {
      html,
      bind(root) {
        const q = (a) => root.querySelector(a);
        const writeEntry = (entry) => {
          const graphicsPerGame = Object.assign({}, stAll().graphicsPerGame || {});
          if (Object.keys(entry).length) graphicsPerGame[g.id] = entry; else delete graphicsPerGame[g.id];
          GH.patchSettings({ graphicsPerGame });
        };
        const syncUi = (ent) => {
          const set = (a, v) => { const el = q(a); if (el) el.value = v; };
          set('[data-pg="profile"]', G.PROFILES.includes(ent.profile) ? ent.profile : '');
          set('[data-pg="smooth"]', ent.smooth === 'on' || ent.smooth === 'off' ? ent.smooth : '');
          set('[data-pg="fullscreen"]', typeof ent.fullscreen === 'boolean' ? (ent.fullscreen ? 'on' : 'off') : '');
          set('[data-ggfx-mult]', ent.multiplier != null ? ent.multiplier : '');
          const c = q('[data-pg-safe]'); if (c) c.checked = !!ent.safe;
          const h = q('[data-pg-safehint]'); if (h) h.textContent = GH.t(ent.safe ? 'pgSafeOn' : 'pgSafeHint');
          const b = q('[data-pg-restore]'); if (b) b.hidden = !ent.safe;
        };
        const readEntry = () => {
          const ent = Object.assign({}, getEntry());
          const p = q('[data-pg="profile"]'), sm = q('[data-pg="smooth"]'), fs = q('[data-pg="fullscreen"]'), m = q('[data-ggfx-mult]');
          if (p && G.PROFILES.includes(p.value)) ent.profile = p.value; else delete ent.profile;
          if (sm && (sm.value === 'on' || sm.value === 'off')) ent.smooth = sm.value; else delete ent.smooth;
          if (fs && fs.value) ent.fullscreen = fs.value === 'on'; else delete ent.fullscreen;
          if (m && Number.isFinite(m.valueAsNumber) && m.value !== '') ent.multiplier = m.valueAsNumber; else delete ent.multiplier;
          // Any hand edit means the game is no longer in the app's safe mode.
          delete ent.safe; delete ent.prevSafe;
          return ent;
        };
        const onChange = () => { const ent = readEntry(); writeEntry(ent); syncUi(ent); if (GH.toast) GH.toast(GH.t('gfxSaved')); };
        root.querySelectorAll('[data-pg]').forEach((el) => { el.onchange = onChange; });
        const mEl = q('[data-ggfx-mult]'); if (mEl) mEl.onchange = onChange;
        const safeEl = q('[data-pg-safe]');
        const restore = () => {
          const ent = getEntry();
          const back = ent.prevSafe && typeof ent.prevSafe === 'object' ? ent.prevSafe : {};
          writeEntry(back); syncUi(back); if (GH.toast) GH.toast(GH.t('pgRestored'));
        };
        if (safeEl) safeEl.onchange = () => {
          if (!safeEl.checked) { restore(); return; }
          const prev = Object.assign({}, getEntry()); delete prev.safe; delete prev.prevSafe;
          const ent = { profile: 'performance', smooth: 'off', safe: true, prevSafe: prev };
          if (e.resolution) ent.multiplier = 1;
          if (typeof prev.fullscreen === 'boolean') ent.fullscreen = prev.fullscreen;
          writeEntry(ent); syncUi(ent); if (GH.toast) GH.toast(GH.t('pgSafeToast'));
        };
        const rb = q('[data-pg-restore]'); if (rb) rb.onclick = restore;
        const mfEl = q('[data-ggfx-maxfps]');
        if (mfEl) mfEl.onchange = () => {
          const maxFpsGames = Object.assign({}, stAll().maxFpsGames || {});
          if (mfEl.value === '') delete maxFpsGames[g.id]; else maxFpsGames[g.id] = mfEl.value === 'on';
          GH.patchSettings({ maxFpsGames });
          if (GH.toast) GH.toast(GH.t('gfxSaved'));
        };
      },
    };
  });
})();
