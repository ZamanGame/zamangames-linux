// OWNER: C1. First-run gamepad test + remap screen, persisted in localStorage.
// Loads after ui/input.js and ui/pad-profiles.js (see integration note). Uses only window.GH
// and window.PadProfiles. Applies the saved map onto the F4 input layer at runtime; the C1
// copy in localStorage is re-applied on every start, so no other package's files or
// storage keys are touched.
(() => {
  'use strict';
  if (!window.GH || !window.PadProfiles) return;
  const GH = window.GH, PP = window.PadProfiles;
  const LS = 'c1.pad';

  Object.assign(I18N.ar, {
    c1Title: 'ظبط الدراع', c1FirstP: 'جرّب أزرار الدراع هنا قبل ما نبدأ. لو زرار مش بيعمل اللي المفروض، غيّره واحفظ. وتقدر ترجعله من الإعدادات في أي وقت.',
    c1NoPad: 'مش شايف دراع. وصّله ودوس أي زرار عليه.', c1NoPadHint: 'جرّب كابل USB الأول لأنه أضمن، أو وصّله بالبلوتوث من إعدادات ويندوز وبعدين دوس أي زرار. لو الدراع اتوصّل وبرضه مش ظاهر، افتح الصفحة دي تاني. دراع PS3 القديم محتاج تعريف زي DsHidMini.', c1Pad: 'الدراع', c1Profile: 'نوع الدراع',
    c1NonStd: 'أزرار الدراع ده مترتبة بشكل مختلف، فظبطتلك إعداد بديل. جرّب الأزرار وغيّر اللي مش مظبوط.',
    c1Test: 'جرّبه دلوقتي', c1TestP: 'دوس على الأزرار وحرّك العصيان وأنا هنوّرهالك هنا.', c1Sticks: 'العصيان', c1Triggers: 'الزناد',
    c1Remap: 'غيّر الأزرار', c1Press: 'دوس زرار على الدراع...', c1Change: 'غيّر الزرار', c1Reset: 'رجّعه زي ما كان',
    c1Save: 'احفظ وكمّل', c1Skip: 'بعدين', c1Close: 'اقفل', c1Saved: 'حفظت إعداد الدراع',
    c1Open: 'جرّب الدراع', c1Reopen: 'افتح التجربة', c1StatusOk: 'متوصل وجاهز',
    c1NoPad: 'مفيش دراع متوصل. وصّله ودوس أي زرار عليه.', c1NoPadHint: 'جرّب كابل USB الأول، ده أضمن حاجة، أو ظبطه من إعدادات البلوتوث في ويندوز ودوس أي زرار. لو متوصل وبرضه مش ظاهر، افتح الصفحة دي من تاني. دراع بلايستيشن 3 القديم محتاج درايفر زي DsHidMini.', c1Pad: 'الدراع', c1Profile: 'البروفايل المعروف',
    c1HintRetro: 'نصايح ظبط الدراع لكل مشغّل في docs/CONTROLLERS.md', c1Docs: 'دليل المشغّلات',
    c1GuideTitle: 'ظبط الدراع جوّه المشغّلات دي', c1GuideP: 'المشغّلات دي بتقرأ الدراع من قوائمها هي، فبتتظبط مرة واحدة من جواها:',
    c1GuideDesmume: 'DeSmuME (نينتندو DS): من Config ← Control Config، دوس على كل خانة وبعدين دوس الزرار على الدراع، وبعدين OK.',
    c1GuidePlay: '!Play (بلايستيشن 2): من Settings ← Controllers، اختار اللاعب الأول وعيّن الأزرار زرار زرار.',
    c1GuideAzahar: 'Azahar (نينتندو 3DS): من Emulation ← Configure ← Controls، وعيّن أزرار اللاعب الأول.',
    c1GuideEden: 'Eden (نينتندو سويتش): من Emulation ← Configure ← Controls، واختار دراعك للاعب الأول، وهو بيتعرف عليه غالبًا لوحده.',
    c1GuideBt: 'نصيحة سرعة: البلوتوث بيأخّر استجابة الدراع شوية. لو عايز أسرع رد فعل ممكن، وصّل الدراع بكابل USB.',
    c1a_confirm: 'اختيار', c1a_back: 'رجوع', c1a_play: 'العب', c1a_fav: 'مفضلة', c1a_prev: 'ورا', c1a_next: 'قدام', c1a_search: 'بحث', c1a_menu: 'وضع التليفزيون',
  });
  Object.assign(I18N.en, {
    c1Title: 'Gamepad setup', c1FirstP: 'Test your controller here before you start. If a button does not do what you expect, remap it and save. You can skip now and come back from Settings any time.',
    c1NoPad: 'No controller connected. Plug it in and press any button on it.', c1NoPadHint: 'Try a USB cable first, it is the most reliable, or pair it in Windows Bluetooth settings and press any button. If it is connected and still not showing, reopen this page. An old PS3 pad needs a driver like DsHidMini.', c1Pad: 'Controller', c1Profile: 'Known profile',
    c1NonStd: 'This pad reports a non-standard mapping, so an alternate profile was applied. Test the buttons and remap if needed.',
    c1Test: 'Live test', c1TestP: 'Press buttons and move the sticks: they light up here instantly.', c1Sticks: 'Sticks', c1Triggers: 'Triggers',
    c1Remap: 'Remap buttons', c1Press: 'Press a button on the pad now...', c1Change: 'Change', c1Reset: 'Default for this pad',
    c1Save: 'Save and close', c1Skip: 'Skip for now', c1Close: 'Close', c1Saved: 'Controller mapping saved',
    c1Open: 'Gamepad test and remap', c1Reopen: 'Open test screen', c1StatusOk: 'Connected and ready',
    c1HintRetro: 'Per-emulator setup hints are in docs/CONTROLLERS.md', c1Docs: 'Emulator guide',
    c1GuideTitle: 'Controllers that need setup inside the emulator', c1GuideP: 'These emulators read the pad from their own menus, so set it up once inside each:',
    c1GuideDesmume: 'DeSmuME (Nintendo DS): Config -> Control Config, click each field, press the pad button, then OK.',
    c1GuidePlay: 'Play! (PlayStation 2): Settings -> Controllers, pick Player 1 and map the buttons one by one.',
    c1GuideAzahar: 'Azahar (Nintendo 3DS): Emulation -> Configure -> Controls, then map Player 1.',
    c1GuideEden: 'Eden (Nintendo Switch): Emulation -> Configure -> Controls, pick your pad for Player 1; it is usually detected on its own.',
    c1GuideBt: 'Speed tip: Bluetooth adds a little input delay. For the fastest response, connect the pad with a USB cable.',
    c1a_confirm: 'Select', c1a_back: 'Back', c1a_play: 'Play', c1a_fav: 'Favorite', c1a_prev: 'Back a page', c1a_next: 'Forward a page', c1a_search: 'Search', c1a_menu: 'TV mode',
  });
  const T = k => GH.t(k);

  // ---- persisted state ----
  const saved = { done: false, profileId: null, map: null, layout: null };
  try { Object.assign(saved, JSON.parse(localStorage.getItem(LS) || '{}')); } catch (e) { /* ignore */ }
  const persist = () => { try { localStorage.setItem(LS, JSON.stringify(saved)); } catch (e) { /* ignore */ } };

  // ---- live pad source ----
  // input.js stubs navigator.getGamepads, so prefer the live object from gamepadconnected
  // (Chromium keeps it updated). Fall back to getGamepads when it still returns real pads
  // (C1 loaded before F4, or F4 absent), and to a test hook for the E2E harness.
  let eventPad = null, injected = null;
  const realGet = (navigator.getGamepads && navigator.getGamepads.bind(navigator)) || null;
  window.addEventListener('gamepadconnected', (e) => { eventPad = e.gamepad; });
  window.addEventListener('gamepaddisconnected', (e) => { if (eventPad === e.gamepad) eventPad = null; });
  function getPad() {
    if (injected) return injected;
    // input.js owns the real navigator.getGamepads (it stubs the public one), and its live pad object is the only one that updates every frame.
    if (GH.input && GH.input.livePad) { const lp = GH.input.livePad(); if (lp) return lp; }
    if (eventPad) return eventPad;
    if (realGet) { try { return [...realGet()].find(Boolean) || null; } catch (e) { /* ignore */ } }
    return null;
  }

  // ---- current resolution + applying onto the F4 layer ----
  let cur = PP.resolve(getPad() ? getPad().id : (GH.input ? GH.input.padId : ''), getPad() ? getPad().mapping : undefined);
  function workingMap() { return saved.map ? PP.sanitizeMap(saved.map) : cur.map; }
  function apply() {
    if (GH.input) GH.input.cfg.raw = !!cur.nonstandard;
    if (GH.input && saved.map) { GH.input.cfg.map = PP.sanitizeMap(saved.map); }
  }
  if (GH.input && saved.map) {
    apply();
    GH.input.onChange(() => { if (saved.map) apply(); });
  }

  // ---- dialog (shared GH.dialog component owns the chrome) ----
  let el = null, dlg = null, raf = 0, capture = null, remap = null, firstRun = false;
  const isOpen = () => !!el;
  function close(markDone) {
    if (raf) cancelAnimationFrame(raf), raf = 0;
    capture = null;
    if (dlg) { const d = dlg; dlg = null; el = null; d.close(null); }
    else el = null;
    if (markDone) { saved.done = true; persist(); }
  }

  function btnGridHtml() {
    let s = '';
    for (let i = 0; i < 16; i++) {
      const name = PP.buttonLabel(cur.layout, i);
      s += `<span class="c1-btn" data-c1b="${i}">${GH.esc(name)}</span>`;
    }
    return s;
  }
  function remapRows() {
    const map = remap || workingMap();
    return PP.ACTIONS.map(a => `<div class="c1-row">
      <span class="c1-row-name">${GH.esc(T('c1a_' + a))}</span>
      <kbd class="c1-row-key" data-c1key="${a}">${GH.esc(PP.buttonLabel(cur.layout, map[a]))}</kbd>
      <button class="btn ghost sm" data-c1remap="${a}">${GH.esc(T('c1Change'))}</button></div>`).join('');
  }

  function draw() {
    if (!el) return;
    const pad = getPad();
    const p = cur.profile;
    el.innerHTML = `
      ${firstRun ? `<p class="c1-intro">${GH.esc(T('c1FirstP'))}</p>` : ''}
      <div class="c1-status" data-c1status role="status" aria-live="polite"></div>
      ${cur.nonstandard && cur.usingFallback ? `<div class="c1-warn">${GH.esc(T('c1NonStd'))}</div>` : ''}
      ${pad && p.note ? `<p class="c1-note">${GH.esc(p.note.ar && GH.state.settings.lang === 'ar' ? p.note.ar : (p.note.en || ''))}</p>` : ''}
      <div class="c1-cols">
        <div class="c1-test">
          <h3>${GH.esc(T('c1Test'))}</h3><p class="c1-muted">${GH.esc(T('c1TestP'))}</p>
          <div class="c1-grid" data-c1grid>${btnGridHtml()}</div>
          <div class="c1-axes">
            <div class="c1-stick"><i data-c1stick="0"></i></div>
            <div class="c1-stick"><i data-c1stick="1"></i></div>
          </div>
          <div class="c1-trigs"><label>LT</label><div class="c1-bar"><i data-c1trig="6"></i></div><label>RT</label><div class="c1-bar"><i data-c1trig="7"></i></div></div>
        </div>
        <div class="c1-remap">
          <h3>${GH.esc(T('c1Remap'))}</h3>
          <div data-c1rows>${remapRows()}</div>
          <button class="btn ghost sm" data-c1reset>${GH.esc(T('c1Reset'))}</button>
        </div>
      </div>
      <p class="c1-muted c1-footnote">${GH.esc(T('c1HintRetro'))}</p>`;
    const q = s => el.querySelector(s);
    q('[data-c1reset]').onclick = () => { remap = { ...cur.map }; refreshRows(); };
    el.querySelectorAll('[data-c1remap]').forEach(b => b.onclick = () => {
      const a = b.dataset.c1remap, k = el.querySelector(`[data-c1key="${a}"]`);
      k.textContent = T('c1Press'); k.classList.add('c1-waiting');
      capture = (idx) => {
        if (!remap) remap = { ...workingMap() };
        for (const o of PP.ACTIONS) if (o !== a && remap[o] === idx) remap[o] = remap[a];
        remap[a] = idx; refreshRows();
      };
    });
    statusLine();
    loop();
  }
  function refreshRows() {
    if (!el) return;
    const rows = el.querySelector('[data-c1rows]'); if (rows) rows.innerHTML = remapRows();
    el.querySelectorAll('[data-c1remap]').forEach(b => b.onclick = () => {
      const a = b.dataset.c1remap, k = el.querySelector(`[data-c1key="${a}"]`);
      k.textContent = T('c1Press'); k.classList.add('c1-waiting');
      capture = (idx) => {
        if (!remap) remap = { ...workingMap() };
        for (const o of PP.ACTIONS) if (o !== a && remap[o] === idx) remap[o] = remap[a];
        remap[a] = idx; refreshRows();
      };
    });
  }
  function statusLine() {
    if (!el) return;
    const s = el.querySelector('[data-c1status]'); if (!s) return;
    const pad = getPad();
    if (!pad) { s.innerHTML = `<span class="pill bad"><i class="f3-dot bad"></i></span> ${GH.esc(T('c1NoPad'))}<div class="hint" style="margin-top:.375rem">${GH.esc(T('c1NoPadHint'))}</div>`; return; }
    const p = cur.profile, lbl = p.label ? (GH.state.settings.lang === 'ar' ? p.label.ar : p.label.en) : '';
    s.innerHTML = `<span class="pill ok"><i class="f3-dot ok"></i> ${GH.esc(T('c1StatusOk'))}</span> <b>${GH.esc(pad.id || '')}</b> · ${GH.esc(T('c1Profile'))}: ${GH.esc(lbl)}`;
  }

  function loop() {
    if (!el) return;
    const pad = getPad();
    if (pad) {
      // re-resolve if the pad changed
      if (cur._id !== pad.id + '|' + pad.mapping) {
        const prevLayout = cur.layout;
        cur = PP.resolve(pad.id, pad.mapping); cur._id = pad.id + '|' + pad.mapping;
        statusLine();
        if (cur.layout !== prevLayout || cur.profile.id !== (cur._pid || '')) {
          cur._pid = cur.profile.id;
          el.querySelectorAll('[data-c1b]').forEach(b => { b.textContent = PP.buttonLabel(cur.layout, +b.dataset.c1b); });
          refreshRows();
        }
      }
      const on = i => !!(pad.buttons[i] && (pad.buttons[i].pressed || pad.buttons[i].value > 0.5));
      el.querySelectorAll('[data-c1b]').forEach(b => b.classList.toggle('on', on(+b.dataset.c1b)));
      const v = i => (pad.buttons[i] ? pad.buttons[i].value || 0 : 0);
      el.querySelectorAll('[data-c1trig]').forEach(bar => { bar.style.width = Math.round(v(+bar.dataset.c1trig) * 100) + '%'; bar.classList.toggle('on', v(+bar.dataset.c1trig) > 0.15); });
      const ax = pad.axes || [];
      const s0 = el.querySelector('[data-c1stick="0"]'), s1 = el.querySelector('[data-c1stick="1"]');
      if (s0) s0.style.transform = `translate(${(ax[0] || 0) * 1.625}rem, ${(ax[1] || 0) * 1.625}rem)`;
      if (s1) s1.style.transform = `translate(${(ax[2] || 0) * 1.625}rem, ${(ax[3] || 0) * 1.625}rem)`;
      if (capture) {
        // ignore buttons already held when the capture started; fire on the first NEW press
        if (!capture.held) { capture.held = new Set(); for (let i = 0; i < pad.buttons.length; i++) if (on(i)) capture.held.add(i); }
        for (let i = 0; i < pad.buttons.length; i++) {
          if (on(i) && !capture.held.has(i)) { const c = capture; capture = null; c(i); break; }
        }
      }
    }
    raf = requestAnimationFrame(loop);
  }

  function open(isFirst) {
    if (isOpen() || !GH.dialog) return;
    firstRun = !!isFirst;
    const pad = getPad();
    cur = PP.resolve(pad ? pad.id : (GH.input ? GH.input.padId : ''), pad ? pad.mapping : undefined);
    cur._id = pad ? pad.id + '|' + pad.mapping : '';
    remap = saved.map ? { ...saved.map } : null;
    el = document.createElement('div');
    el.id = 'c1-setup'; el.className = 'c1-body';
    const acts = [];
    if (firstRun) acts.push({ id: 'skip', label: T('c1Skip'), variant: 'ghost' });
    acts.push({ id: 'save', label: T('c1Save'), primary: true, onClick: () => {
      if (remap) { saved.map = { ...remap }; saved.profileId = cur.profile.id; saved.layout = cur.layout; }
      persist(); apply(); GH.toast(T('c1Saved'));
    } });
    dlg = GH.dialog.open({
      title: T('c1Title'), size: 'lg', cls: 'c1-dialog', dismissible: true,
      body: el, actions: acts,
      onClose: () => {
        if (raf) cancelAnimationFrame(raf), raf = 0;
        capture = null; el = null; dlg = null;
        saved.done = true; persist();
      },
    });
    draw();
  }

  // ---- first run: show once, after the F3 wizard (if any) is out of the way ----
  function maybeFirstRun() {
    if (saved.done) return;
    setTimeout(() => {
      if (saved.done || isOpen()) return;
      if (document.querySelector('.f3-dlg')) return setTimeout(maybeFirstRun, 2000); // wait for the wizard
      if (getPad()) open(true); // no pad plugged in: stay out of the way; 'gamepadconnected' opens it later
    }, 1600);
  }
  window.addEventListener('DOMContentLoaded', maybeFirstRun);
  // a pad appearing on first run should pop the screen even if the user is mid-wizard later
  window.addEventListener('gamepadconnected', () => { if (!saved.done) setTimeout(() => { if (!saved.done && !document.querySelector('.f3-dlg')) open(true); }, 600); });
  // TV auto-mode: once the pad is set up, plugging a pad in switches to Big Picture on its own
  window.addEventListener('gamepadconnected', () => {
    setTimeout(() => {
      const st = GH.state && GH.state.settings;
      if (saved.done && GH.bigPicture && !GH.bigPicture.isActive()) GH.bigPicture.enter(); // a connected pad always means TV mode (no toggle)
    }, 600);
  });

  // ---- settings section ----
  GH.registerSettingsSection('controls', () => ({
    html: `<div class="panel c1-panel"><h3>${GH.esc(T('c1Open'))}</h3>
      <p class="c1-muted" data-c1sum></p>
      <div class="c1-tools"><button class="btn ghost sm" data-c1open>${GH.esc(T('c1Reopen'))}</button></div>
      <details class="c1-guide"><summary>${GH.esc(T('c1GuideTitle'))}</summary>
      <p class="c1-muted">${GH.esc(T('c1GuideP'))}</p><ul class="c1-muted">
      <li>${GH.esc(T('c1GuideDesmume'))}</li><li>${GH.esc(T('c1GuidePlay'))}</li>
      <li>${GH.esc(T('c1GuideAzahar'))}</li><li>${GH.esc(T('c1GuideEden'))}</li></ul>
      <p class="c1-muted">${GH.esc(T('c1GuideBt'))}</p></details></div>`,
    bind: (root) => {
      const sum = root.querySelector('[data-c1sum]');
      const update = () => {
        const pad = getPad();
        sum.textContent = pad ? `${T('c1Pad')}: ${pad.id} — ${(cur.profile.label || {})[GH.state.settings.lang] || ''}` : T('c1NoPad');
      };
      update();
      if (GH.input) GH.input.onChange(() => { if (sum.isConnected) update(); });
      root.querySelector('[data-c1open]').onclick = () => open(false);
    },
  }));

  // Apply the right mapping to the live input layer as soon as any pad connects (not only inside the setup screen).
  // A map the user saved wins; otherwise the profile for this pad (standard or fallback) is used for this session.
  function applyForPad(pad) {
    if (!pad || !GH.input) return;
    cur = PP.resolve(pad.id, pad.mapping); cur._id = pad.id + '|' + pad.mapping;
    GH.input.cfg.raw = !!cur.nonstandard;
    GH.input.cfg.map = saved.map ? PP.sanitizeMap(saved.map) : { ...cur.map };
    // Tell the main process: per-emulator presets (RPCS3 handler, RetroArch driver)
    // are seeded for this pad's family, once, without touching user configs.
    try { if (cur._id !== applyForPad._reported) { applyForPad._reported = cur._id; window.api.invoke('pads:report', pad.id); } } catch { /* presets are best effort */ }
  }
  window.addEventListener('gamepadconnected', (e) => applyForPad(e.gamepad));
  setTimeout(() => { const p = getPad(); if (p) applyForPad(p); }, 800);

  // Public API for the E2E hook and other modules.
  window.PadSetup = {
    open, close, isOpen,
    saved, resolve: () => cur, workingMap, draft: () => remap,
    testInject(pad) { injected = pad || null; },
  };
})();
