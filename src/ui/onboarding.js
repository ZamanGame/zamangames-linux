// OWNER: F3. First-run wizard. Appears only when no games folder is set; can be skipped and reopened from Settings.
// Needs ui/settings-extra.js loaded first (shares GH.f3 helpers). Uses only window.GH.
// All dialog chrome (overlay, close, focus, Escape, pad keys) is the shared GH.dialog component.
(() => {
  const esc = GH.esc;
  const BRAND_TITLE = 'ألعاب زمان';
  const BRAND_NAMES = '\u{1F451} سنا \u2764\uFE0F عادل \u{1F451}';
  Object.assign(I18N.ar, {
    f3wTitle: 'أهلاً بيك في ألعاب زمان', f3wStep: 'الخطوة', f3wOf: 'من',
    f3wViewH: 'عايز الشاشة تبقى إزاي؟', f3wViewP: 'ده بيحدد شكل الشاشة الرئيسية والمكتبة. تقدر تغيّره في أي وقت من الإعدادات.', f3wViewCards: 'كروت', f3wViewList: 'قائمة', f3wViewTv: 'تليفزيون',
    f3wLangH: 'اختار لغة البرنامج', f3wLangP: 'تقدر تغيّرها في أي وقت من الإعدادات.',
    f3wFoldH: 'ألعابك فين؟', f3wFoldP: 'اختار فولدر لكل جهاز، واللي مش محتاجه سيبه. أنا بقرا الفولدر بس ومبنسخش منه حاجة. ولو مش عايز تختار، دوس «اعمل فولدرات الألعاب» وأنا أعملهم.',
    f3wEmuH: 'المشغّلات', f3wEmuP: 'المشغّل هو اللي بيفتح ألعاب الجهاز القديم. أنا بشوف اللي موجود عندك وبنزّل الناقص من موقعه الرسمي وأتأكد منه - مش محتاج تعمل حاجة.',
    f3wDetect: 'حدد مكان المشغّل', f3wDetectAll: 'دوّر على المشغّلات الموجودة',
    f3wDoneH: 'خلّصنا', f3wDoneP: 'كده تمام. أي حاجة ناقصة هقولك عليها أول ما تحتاجها. تقدر ترجع للخطوات دي من صفحة المساعدة.',
    f3wNext: 'كمّل', f3wBack: 'رجوع', f3wSkip: 'مش دلوقتي', f3wFinish: 'خلّصنا، يلا نلعب', f3wNone: '(لسه)', f3wFound: 'لاقيته عندك', f3wMissing: 'مش لاقيه',
    f3wMakeTree: 'اعمل فولدرات الألعاب', f3wMade: 'جهّزتهم هنا:', f3wInst: 'نزّل المشغّل', f3wInstalling: 'بنزّل المشغّل…', f3wInstFail: 'ماقدرتش أنزّله. جرّب تاني، وهفكّرك بيه وقت ما تحتاجه.',
    f3wTreeCancel: 'ماشي، ماخترتش فولدر. لو عايز تجهّزهم دوس الزرار تاني.', f3wTreeFail: 'ماقدرتش أعمل الفولدرات في المكان ده. جرّب مكان تاني.',
    f3wClose: 'اقفل',
    f3wDevH: 'عايز تلعب على أنهي أجهزة؟', f3wDevP: 'اختار اللي هتلعب عليه بس. أنا هجهّزلك اللي يخصّهم وأخبّي الباقي. تقدر تغيّر ده في أي وقت.', f3wDevNone: 'اختار جهاز واحد على الأقل عشان نكمّل.',
    f3wDevMore: 'أجهزة تانية (مطفية لوحدها)',
  });
  Object.assign(I18N.en, {
    f3wTitle: 'Welcome to Zaman Games', f3wStep: 'Step', f3wOf: 'of',
    f3wViewH: 'How should the screen look?', f3wViewP: 'This sets the look of the home screen and the library. You can change it any time in Settings.', f3wViewCards: 'Cards', f3wViewList: 'List', f3wViewTv: 'TV',
    f3wLangH: 'Choose the app language', f3wLangP: 'You can change it any time in Settings.',
    f3wFoldH: 'Where are your games?', f3wFoldP: 'Pick one folder per system you play. Leave the rest empty for later. The app only reads the folder and never copies anything from it.',
    f3wEmuH: 'Emulators', f3wEmuP: 'An emulator is what runs each old system. I detect what you already have and download what is missing from its official site, verified. Nothing for you to do.',
    f3wDetect: 'Detect', f3wDetectAll: 'Detect all emulators',
    f3wDoneH: 'All set', f3wDoneP: 'You can reopen these steps from Settings at any time. Have fun.',
    f3wNext: 'Next', f3wBack: 'Back', f3wSkip: 'Skip for now', f3wFinish: 'Start', f3wNone: '(not set)', f3wFound: 'Found', f3wMissing: 'Missing',
    f3wClose: 'Close',
    f3wMakeTree: 'Set up the folders for me', f3wMade: 'Set them up here:', f3wInst: 'Get it for me', f3wInstalling: 'Getting it…', f3wInstFail: 'Could not get it. Try again; it will remind you when you need it.',
    f3wTreeCancel: 'No folder picked. Press the button again if you want me to set them up.', f3wTreeFail: 'Could not create the folders there. Try a different place.',
    f3wDevH: 'Which systems do you want to play?', f3wDevP: 'Pick only the ones you play. I set up what they need and hide the rest. You can change this any time.', f3wDevNone: 'Pick at least one system to continue.',
    f3wDevMore: 'More systems (off by default)',
  });
  const t = (k) => GH.t(k);
  const num = (n) => ((GH.state && GH.state.settings && GH.state.settings.lang) === 'en' ? String(n) : n.toLocaleString('ar-EG-u-nu-latn'));
  // Devices the user can pick (the main systems). Each maps to the emulator that runs it BY DEFAULT
  // (ps1 defaults to the built-in HLE mode on RetroArch; DuckStation is the BIOS-accuracy mode, offered from the BIOS/needs flow).
  // ps3 runs through RetroArch (rpcs3_libretro core, auto-installed on first PS3 launch); no standalone.
  const DEVICES = [['atari', 'stella'], ['genesis', 'retroarch'], ['snes', 'retroarch'], ['nes', 'retroarch'], ['ps1', 'retroarch'], ['ps2', 'pcsx2'], ['ps3', 'retroarch'], ['psp', 'ppsspp'], ['switch', 'eden']];
  // Optional systems come from state (off until enabled); picking one in the wizard enables it.
  const optDevs = () => ((GH.state && GH.state.optionalSystems) || []).filter((s) => !DEVICES.some((d) => d[0] === s.id)).map((s) => [s.id, s.emulator]);
  const isOpt = (id) => ((GH.state && GH.state.optionalSystems) || []).some((s) => s.id === id);
  const allDevs = () => DEVICES.concat(optDevs());
  const DEVICE_IDS = () => allDevs().map((d) => d[0]);
  const EMU_OF = () => Object.fromEntries(allDevs());
  // settings.f3.devices: undefined = never asked (show everything, as before). Otherwise a list of system ids.
  const chosen = () => { const ids = DEVICE_IDS(); const d = (GH.state && GH.state.settings && GH.state.settings.f3 || {}).devices; return Array.isArray(d) ? d.filter((x) => ids.includes(x)) : null; };
  // devSel is the wizard's own latest device selection. Settings patches land over IPC, so a
  // click handler that re-reads settings while a patch is in flight computes from stale state
  // and silently drops picks (the fast-click race found in the 1.3.2 walkthrough). devSel is
  // updated synchronously on every click, so rapid clicks always build on the latest value.
  let devSel = null;
  // Same anti-race treatment for optional-system enable flags: the whole map goes with every
  // patch (shallow settings merge), so rapid toggles must build on this local copy.
  let optEnabled = null;
  const selNow = () => devSel || chosen();
  const wants = (id) => { const c = selNow(); return !c || c.includes(id); };
  // Steps after the device pick only cover the chosen systems; a step with nothing to do is skipped.
  const stepIds = () => {
    const S = GH.state, ids = ['lang', 'view', 'devices'];
    if (S.systems.some((s) => s.id !== 'switch' && wants(s.id))) ids.push('folders');
    if (S.emulators.some((e) => e.id !== 'eden' && allDevs().some((d) => d[1] === e.id && wants(d[0])))) ids.push('emus');
    // No BIOS step: cores that truly need a file say so at launch, once, with the fix.
    if (GH.coversAuto) ids.push('covers');
    ids.push('done'); return ids;
  };
  let installable = [], madeAt = '', busy = {}, instErr = {};
  let devWarn = false, step = 0, dlg = null, finished = false, covOn = null;
  const UX = window.ZGUx;

  const cfg = () => GH.state.settings;
  const hasFolder = () => Object.values(cfg().systems || {}).some(s => s && s.romsDir);
  async function markDone() {
    const f3 = Object.assign({}, cfg().f3 || {}, { wizardDone: true });
    await GH.patchSettings({ f3 });
    // TV mode opens full screen by itself once the wizard is over (never while it is on screen).
    try { if (GH.modes && GH.modes.current() === 'tv' && GH.bigPicture && !GH.bigPicture.isActive()) GH.bigPicture.enter(); } catch { /* stay on the plain window */ }
    // The doctor's visible report is gone; its repair half keeps running silently so a
    // missing core or emulator fixes itself instead of ever becoming a message.
    try { GH.invoke('doctor:repair').catch(() => {}); } catch { /* repair is best effort */ }
  }
  function close() { if (dlg) { const d = dlg; dlg = null; d.close(null); } }
  async function skip() { close(); await markDone(); }

  const folderRow = (s, key, label) => {
    const v = (cfg().systems[s.id] || {})[key] || '';
    return `<div class="f3-row"><div class="f3-name">${esc(GH.sysName(s.id))}${key === 'biosDir' ? ' <span class="f3-muted">(' + esc(label) + ')</span>' : ''}</div>
      <input class="field" readonly value="${esc(v)}" placeholder="${esc(t('f3wNone'))}" aria-label="${esc(GH.sysName(s.id))}">
      <button class="btn ghost sm" data-f3pick="${s.id}:${key}">${esc(t('browse'))}</button></div>`;
  };

  // Same experimental set as the systems page (n64, 3ds, xbox360, switch, dc).
  const EXP_DEV = new Set(['n64', '3ds', 'xbox360', 'switch', 'dc', 'gamecube', 'wii', 'saturn']);
  function body() {
    const id = stepIds()[step], S = GH.state;
    if (id === 'lang') return `<p style="margin:0 0 0.25rem;text-align:center;color:var(--accent2);font-weight:700">${esc(BRAND_TITLE)}</p><div style="display:flex;justify-content:center;align-items:center;margin:0 0 0.75rem;font-weight:700" dir="rtl">${esc(BRAND_NAMES)}</div><p style="margin:-0.5rem 0 0.75rem;text-align:center;color:var(--muted);font-size:0.75rem">© سنا للبرمجيات</p><h3>${esc(t('f3wLangH'))}</h3><p>${esc(t('f3wLangP'))}</p>
      <div class="f3-lang"><button class="btn ghost ${cfg().lang === 'ar' ? 'sel' : ''}" data-f3lang="ar">العربية</button><button class="btn ghost ${cfg().lang === 'en' ? 'sel' : ''}" data-f3lang="en">English</button></div>`;
    if (id === 'view') { const cur = GH.modes ? GH.modes.current() : 'tv';
      const vb = (m, k) => `<button class="btn ghost ${cur === m ? 'sel' : ''}" aria-pressed="${cur === m}" data-f3view="${m}">${esc(t(k))}</button>`;
      return `<h3>${esc(t('f3wViewH'))}</h3><p>${esc(t('f3wViewP'))}</p>
      <div class="f3-lang" role="group">${vb('rail', 'f3wViewCards')}${vb('list', 'f3wViewList')}${vb('tv', 'f3wViewTv')}</div>`; }
    if (id === 'devices') { const c = selNow() || [];
      const grp = (list) => list.map(([d]) => `<button class="btn ghost ${c.includes(d) ? 'sel' : ''}" aria-pressed="${c.includes(d)}" data-f3dev="${d}">${esc(GH.sysName(d))}${EXP_DEV.has(d) ? ` <span class="zsg-exp">${esc(t('sgExp'))}</span>` : ''}</button>`).join('');
      return `<h3>${esc(t('f3wDevH'))}</h3><p>${esc(t('f3wDevP'))}</p><div class="f3-devs"><div class="f3-lang" role="group">${grp(DEVICES)}</div><h3 class="f3-sub">${esc(t('f3wDevMore'))}</h3><div class="f3-lang" role="group">${grp(optDevs())}</div></div>${devWarn ? `<p class="f3-warn">${esc(t('f3wDevNone'))}</p>` : ''}`; }
    if (id === 'folders') return `<h3>${esc(t('f3wFoldH'))}</h3><p>${esc(t('f3wFoldP'))}</p>${S.systems.filter(s => s.id !== 'switch' && wants(s.id)).map(s => folderRow(s, 'romsDir')).join('')}<div class="f3-tools"><button class="btn" data-f3tree>${esc(t('f3wMakeTree'))}</button> <span class="f3-muted">${madeAt ? esc(t('f3wMade')) + ' <bdi dir="ltr">' + esc(madeAt) + '</bdi>' : ''}</span></div>`;
    if (id === 'emus') {
      const emus = S.emulators.filter(e => e.id !== 'eden' && allDevs().some((d) => d[1] === e.id && wants(d[0]))).map(e => `<div class="f3-row" data-f3det="${e.id}"><div class="f3-name">${esc(e.name)}</div>
        <div><span class="pill ${S.emuStatus[e.id] ? 'ok' : 'bad'}"><i class="f3-dot ${S.emuStatus[e.id] ? 'ok' : 'bad'}"></i> ${S.emuStatus[e.id] ? esc(t('f3wFound')) : esc(t('f3wMissing'))}</span> <span class="f3-code">${esc(S.emuStatus[e.id] || '')}</span></div>
        <div class="f3-acts">${installable.includes(e.id) && !S.emuStatus[e.id] ? `${busy[e.id] ? `<span class="pill neutral">${esc(t('f3wInstalling') + ' ' + busy[e.id] + '%')}</span>` : `<button class="btn sm" data-f3inst="${e.id}">${esc(t('f3wInst'))}</button>`}${instErr[e.id] ? ' <span class="f3-warn">' + esc(t('f3wInstFail')) + '</span>' : ''}` : ''}</div></div>`).join('');
      return `<h3>${esc(t('f3wEmuH'))}</h3><p>${esc(t('f3wEmuP'))}</p><div class="f3-emus">${emus}</div>`;
    }
    // Covers: own files by default; automatic download only after the user accepts the notice.
    // Strings live in covers-auto.js (caTitle/caHint/caMode*/caEnable/caDisable), loaded before the wizard can open.
    if (id === 'covers') { const on = covOn === true;
      return `<h3>${esc(t('caTitle'))}</h3><p>${esc(t('caHint'))}</p>
        <div class="f3-tools"><span class="pill ${on ? 'ok' : 'neutral'}">${esc(t(on ? 'caModeAuto' : 'caModeOwn'))}</span>
        ${on ? `<button class="btn ghost sm" data-f3covoff>${esc(t('caDisable'))}</button>` : `<button class="btn sm" data-f3covon>${esc(t('caEnable'))}</button>`}</div>`; }
    return `<h3>${esc(t('f3wDoneH'))}</h3><p>${esc(t('f3wDoneP'))}</p>`;
  }

  const focusPrimary = () => { const b = dlg && dlg.dialog.querySelector('.ds-btn--primary'); if (b) b.focus({ preventScroll: true }); };

  function draw() {
    if (!dlg) return;
    const ids = stepIds(), last = step === ids.length - 1;
    // Every step shows "N of total" so the counter looks the same throughout. Before the device
    // pick the total counts every step; it can shrink once a pick leaves some steps out.
    dlg.setBody(`<div class="f3-wiz">
      <div class="f3-meta"><span class="f3-muted">${esc(t('f3wStep'))} ${num(step + 1)} ${esc(t('f3wOf'))} ${num(ids.length)}</span></div>
      <div class="f3-steps" aria-hidden="true">${ids.map((_, i) => `<i class="${i <= step ? 'on' : ''}"></i>`).join('')}</div>
      <div class="f3-wiz-body">${body()}</div></div>`);
    const acts = [];
    if (!last) acts.push({ id: 'skip', label: t('f3wSkip'), variant: 'ghost', onClick: async () => { await skip(); } });
    if (step > 0) acts.push({ id: 'back', label: t('f3wBack'), variant: 'ghost', onClick: () => { step--; draw(); return false; } });
    acts.push({ id: 'next', label: last ? t('f3wFinish') : t('f3wNext'), primary: true, onClick: async () => {
      if (last) { finished = true; close(); await markDone(); GH.go('home'); return; }
      if (ids[step] === 'devices' && !(selNow() || []).length) { devWarn = true; draw(); return false; }
      devWarn = false;
      step++; if (stepIds()[step] === 'emus') { autoEmus(); } draw();
      return false;
    } });
    dlg.setActions(acts);
    const q = (s) => dlg.body.querySelector(s);
    dlg.body.querySelectorAll('[data-f3lang]').forEach(b => b.onclick = async () => { await GH.patchSettings({ lang: b.dataset.f3lang }); dlg.setTitle(t('f3wTitle')); draw(); focusPrimary(); });
    dlg.body.querySelectorAll('[data-f3view]').forEach(b => b.onclick = async () => {
      const m = b.dataset.f3view;
      if (GH.modes && GH.modes.set) await GH.modes.set(m, { enterBp: false }); // the full screen opens when the wizard ends
      else await GH.patchSettings({ display: { mode: m } });
      draw(); focusPrimary();
    });
    dlg.body.querySelectorAll('[data-f3dev]').forEach(b => b.onclick = async () => {
      const d = b.dataset.f3dev;
      devSel = UX.toggleDevice(selNow() || [], d, DEVICE_IDS());
      devWarn = false;
      b.classList.toggle('sel', devSel.includes(d)); b.setAttribute('aria-pressed', String(devSel.includes(d)));
      const patch = { f3: Object.assign({}, cfg().f3 || {}, { devices: devSel }) };
      if (isOpt(d)) { // optional system: flip its enable flag with the pick
        optEnabled = UX.nextEnabledMap(optEnabled || (cfg().doctor || {}).enabled, d, devSel.includes(d));
        patch.doctor = { enabled: optEnabled };
      }
      await GH.patchSettings(patch);
    });
    dlg.body.querySelectorAll('[data-f3pick]').forEach(b => b.onclick = async () => {
      const [sid, key] = b.dataset.f3pick.split(':'); const p = await GH.invoke('pick', 'folder');
      if (p) { await GH.patchSettings({ systems: { [sid]: { [key]: p } } }); draw(); }
    });
    if (q('[data-f3tree]')) q('[data-f3tree]').onclick = async () => {
      const r = await GH.invoke('zg:makeGamesTree', DEVICE_IDS().filter((id) => id !== 'switch' && wants(id))).catch(() => null);
      if (r && r.ok) { madeAt = r.root; await GH.refresh(); draw(); }
      else { const k = UX.treeToastKey(r); if (k) GH.toast(t(k)); }
    };
    dlg.body.querySelectorAll('[data-f3inst]').forEach(b => b.onclick = async () => { await installOne(b.dataset.f3inst); draw(); }); // retry row button after a failure
    if (q('[data-f3covon]')) q('[data-f3covon]').onclick = async () => { if (!GH.coversAuto) return; await GH.coversAuto.askEnable(); covOn = !!((await GH.coversAuto.state(true)) || {}).enabled; draw(); };
    if (q('[data-f3covoff]')) q('[data-f3covoff]').onclick = async () => { if (!GH.coversAuto) return; await GH.coversAuto.disable(false); covOn = false; draw(); };
    if (stepIds()[step] === 'covers' && covOn === null && GH.coversAuto) GH.coversAuto.state().then((s) => { covOn = !!((s || {}).enabled); if (dlg && stepIds()[step] === 'covers') draw(); }).catch(() => { covOn = false; });
    focusPrimary();
  }


  // Emulators step: no manual choices. On entry the app detects what is already installed and
  // downloads whatever is missing from its official source, one after another, with live progress.
  // A failure leaves a retry button on that row; the wizard never blocks on it.
  let emusAutoRan = false;
  async function installOne(id) {
    if (busy[id]) return;
    busy[id] = 1; instErr[id] = false; draw();
    const iv = setInterval(async () => { const st = await GH.invoke('zg:emu-status', id).catch(() => null); if (st && st.pct) { busy[id] = Math.max(1, st.pct); draw(); } }, 600);
    const r = await GH.invoke('zg:emu-install', id).catch(() => null); clearInterval(iv);
    busy[id] = 0; instErr[id] = !(r && r.ok); await GH.refresh();
  }
  async function autoEmus() {
    if (emusAutoRan) return; emusAutoRan = true;
    try { for (const e of GH.state.emulators) await GH.invoke('detect', e.id).catch(() => {}); } catch { /* detection is best effort */ }
    await GH.refresh();
    try { const l = await GH.invoke('zg:emu-list'); installable = (l || []).filter((x) => x.install !== false).map((x) => x.id); } catch { installable = []; }
    draw();
    // Only the emulators the picked systems need, only the ones still missing.
    const needed = GH.state.emulators.filter(e => e.id !== 'eden' && allDevs().some((d) => d[1] === e.id && wants(d[0])));
    for (const e of needed) {
      if (!dlg || stepIds()[step] !== 'emus') return; // he moved on: stop queueing work
      if (GH.state.emuStatus[e.id] || !installable.includes(e.id)) continue;
      await installOne(e.id); draw();
    }
  }

  function openWizard(startId) {
    if (dlg || !GH.dialog) return;
    step = Math.max(0, stepIds().indexOf(typeof startId === 'string' ? startId : 'lang')); devWarn = false; finished = false; devSel = null; optEnabled = null; covOn = null; emusAutoRan = false;
    if (stepIds()[step] === 'emus') autoEmus();
    dlg = GH.dialog.open({
      title: t('f3wTitle'), size: 'lg', cls: 'f3-wizard', dismissible: true,
      onClose: async () => { dlg = null; if (!finished) await markDone(); },
    });
    draw();
  }
  GH.f3 = Object.assign(GH.f3 || {}, { devices: { ids: DEVICE_IDS, emuOf: EMU_OF, chosen }, openWizard, closeWizard: close, wizardOpen: () => !!dlg });

  // First run: wait for state, then show only when no games folder is set and the wizard was not dismissed before.
  window.addEventListener('DOMContentLoaded', async () => {
    for (let i = 0; i < 100 && !GH.state; i++) await new Promise(r => setTimeout(r, 50));
    if (!GH.state) return;
    const done = (cfg().f3 || {}).wizardDone;
    // Never nag a working library: games on disk or a set games folder mean setup happened,
    // whatever the flag says (e.g. it was lost when the install folder moved).
    const hasGames = ((GH.state.games || []).length > 0);
    if (!done && !hasFolder() && !hasGames) openWizard();
    else if (!done) markDone();
  });
})();
