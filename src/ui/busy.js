// Busy indicator: anything slow shows what the app is doing, with a bar that moves.
// Three sources: the library scan (files and folders found so far), the first-time core download
// (real percent) and "preparing the game" (a moving bar until the launch call returns).
// Each shows only after a short delay, so a fast step never flashes a bar.
(() => {
  Object.assign(I18N.ar, {
    ps3Prep: 'بنجهز PS3 لأول مرة…',
    ps3PrepSub: 'المحاكي بيثبّت ملفات النظام بتاعة سوني أول مرة، وده بياخد كام دقيقة. مرة واحدة بس — سيب البرنامج مفتوح ومتقفلوش.',
    ps3Compile: 'بنجهز PS3… بيبني كاش الألعاب',
    // Numbers in a plain Arabic sentence, not "136 / 274" inside brackets: bidi mirroring made the step
    // read backwards on screen (seen in the 1.0.119 screenshot, 2026-12-06).
    ps3CompileSub: (secs, pct, eta, step) => (pct == null
      ? `المحاكي بيبني كاش أول مرة، وممكن ياخد من ٥ لـ ١٠ دقايق. سيب البرنامج مفتوح ومتقفلوش. (${secs} ثانية)`
      : (eta
        ? `خلص ${pct}%${step ? ' — ' + step : ''} — فاضل حوالي ${eta} (تقدير من سرعة المحاكي). العملية دي بتحصل أول مرة بس. متقفلش البرنامج. (${secs} ثانية)`
        : `خلص ${pct}%${step ? ' — ' + step : ''} — العملية دي بتحصل أول مرة بس وممكن تاخد من ٥ لـ ١٠ دقايق. متقفلش البرنامج. (${secs} ثانية)`)),
    ps2Wait: 'بنجهز PS2…',
    ps2WaitSub: (secs) => `المحاكي فتح اللعبة وبيحمّلها (${secs} ثانية). استنى شوية ومتقفلوش — الصورة هتظهر لوحدها.`,
    ps3Wait: 'بنجهز PS3…',
    ps3WaitSub: (secs) => `المحاكي لسه بيجهّز نفسه (${secs} ثانية). استنى شوية ومتقفلوش — الصورة هتظهر لوحدها.`,
    ps3Install: 'اللعبة بتنصّب داتا أول مرة…',
    ps3InstallSub: 'سيبها لحد ما تخلص ومتقفلش البرنامج ولا اللعبة — القفل في النص بيخلي داتا اللعبة تبوظ في التشغيل اللي بعده.',
    ps3DxInstall: 'الجلسة قفلت واللعبة لسه بتنصّب داتا، فممكن تطلعلك رسالة إن داتا اللعبة تالفة. استخدم زرار «امسح داتا اللعبة» في صفحة اللعبة، وشغّلها تاني واسيبها لحد ما التنصيب يخلص.',
    ps3DxPad: 'اللعبة مش شايفة دراع. وصّل الدراع (USB أو بلوتوث)، اضغط أي زرار فيه، وبعدين شغّل اللعبة تاني.',
    ps3DxFiles: 'نسخة اللعبة ناقصة ملفات. نزّلها تاني من مصدر سليم.',
    ps3DxSave: 'اللعبة مش عارفة تحفظ. جرّب تشغّلها تاني، ولو كررت معاك ابعتلي اللوج.',
    ps3Eta: (secs) => (secs < 60 ? `${num(secs)} ثانية` : `${num(Math.round(secs / 60))} دقيقة`),
    // The three figures the owner asked for (2026-12-08): done, left, time left. A number only when it is
    // real; the time left is labelled "expected" when it comes from his own past runs.
    pctSign: '٪',
    prepDone: 'خلص', prepLeft: 'فاضل', prepElapsed: 'عدّى', prepPhase: 'المرحلة',
    prepEta: 'الباقي (تقدير من سرعة المحاكي)', prepExpected: 'الباقي (متوقع)',
    prepStageStart: 'بيفتح المحاكي', prepStageCompile: 'بيبني كاش اللعبة', prepStageInstall: 'اللعبة بتنصّب داتا',
    prepStageWait: 'المحاكي شغال', prepStageBlind: 'المحاكي شغال، مفيش تقرير لسه',
    ps3BlindSub: 'المحاكي شغال ومفيش تقرير منه لسه. أول ما الصورة تظهر، اللعبة هتفتح لوحدها.',
    ps3NoHistory: 'أول تشغيل على الجهاز، فمفيش وقت متوقع لسه.',
  });
  Object.assign(I18N.en, {
    ps3Prep: 'Getting PS3 ready for the first time…',
    ps3PrepSub: 'The emulator installs Sony\'s system files on this first run and it takes a few minutes. Once only - leave the app open and do not close it.',
    ps3Compile: 'Getting PS3 ready… building the game cache',
    ps3CompileSub: (secs, pct, eta, step) => (pct == null
      ? `The emulator is building its cache for the first time; this can take 5 to 10 minutes. Leave the app open. (${secs}s)`
      : (eta
        ? `${pct}% done${step ? ' - ' + step : ''} - about ${eta} left (estimated from the emulator's own speed). This happens once only. Do not close the app. (${secs}s)`
        : `${pct}% done${step ? ' - ' + step : ''} - this happens once and can take 5 to 10 minutes. Do not close the app. (${secs}s)`)),
    ps2Wait: 'Getting PS2 ready…',
    ps2WaitSub: (secs) => `The emulator opened the game and is loading it (${secs}s). Give it a moment and leave it open - the picture appears on its own.`,
    ps3Wait: 'Getting PS3 ready…',
    ps3WaitSub: (secs) => `The emulator is still preparing itself (${secs}s). Give it a moment and leave it open - the picture appears on its own.`,
    ps3Install: 'The game is installing its data…',
    ps3InstallSub: 'Leave it running and do not close the app or the game: closing in the middle is what corrupts the game data on the next run.',
    ps3DxInstall: 'The session ended while the game was still installing its data, so the next run may say the game data is corrupt. Use "Delete game data" on the game page, then start it again and let the install finish.',
    ps3DxPad: 'The game did not see a controller. Connect the pad (USB or Bluetooth), press a button on it, then start the game again.',
    ps3DxFiles: 'This copy of the game is missing files. Download it again from a clean source.',
    ps3DxSave: 'The game could not save. Try starting it again; if it repeats, send me the log.',
    ps3Eta: (secs) => (secs < 60 ? `${num(secs)} seconds` : `${num(Math.round(secs / 60))} minutes`),
    pctSign: '%',
    prepDone: 'done', prepLeft: 'left', prepElapsed: 'elapsed', prepPhase: 'stage',
    prepEta: 'left (from the emulator\'s own speed)', prepExpected: 'left (expected)',
    prepStageStart: 'opening the emulator', prepStageCompile: 'building the game cache', prepStageInstall: 'the game is installing its data',
    prepStageWait: 'the emulator is running', prepStageBlind: 'running, no report yet',
    ps3BlindSub: 'The emulator is running and has not reported anything yet. The game opens by itself as soon as the picture appears.',
    ps3NoHistory: 'First run on this machine, so there is no expected time yet.',
  });
  const jobs = new Map(); // id -> { text, pct|null }
  const timers = new Map();
  const DELAY_MS = 350;
  let el = null;
  const num = (n) => Number(n || 0).toLocaleString(((GH.state && GH.state.settings && GH.state.settings.lang) || 'ar') === 'ar' ? 'ar-EG' : 'en');
  // "1:05" - elapsed time, never a percentage. Same digits as the rest of the app.
  // Arabic-Indic digits for the Arabic UI, Latin for English. A clock keeps its leading zero, so this
  // maps the digits itself instead of going through Number (which turned "01" into "1").
  const digitMap = (s) => (((GH.state && GH.state.settings && GH.state.settings.lang) || 'ar') === 'ar'
    ? String(s).replace(/\d/g, (c) => '٠١٢٣٤٥٦٧٨٩'[c]) : String(s));
  const fmtClock = (secs) => {
    const t = Math.max(0, Math.round(Number(secs) || 0));
    return digitMap(Math.floor(t / 60)) + ':' + digitMap(String(t % 60).padStart(2, '0'));
  };
  function paint() {
    if (!el) {
      el = document.createElement('div'); el.id = 'busy'; el.className = 'busy hidden';
      el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite');
      el.innerHTML = '<div class="busy-txt"></div><div class="busy-nums" hidden></div><div class="busy-bar"><i></i></div><div class="busy-sub"></div>';
      // Linux port note: the Windows build offers a "show the game now" button here, which raises the
      // emulator's window. This edition has no window-raising path yet, so the button is created and
      // stays hidden (paint() never shows it) rather than offering a control that does nothing.
      document.body.appendChild(el);
    }
    const last = [...jobs.values()].pop();
    if (!last) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    // Owner 2026-12-06: the preparing screen must be the whole screen, not a strip in a small window.
    // While PS3/PS2 preparation is up it takes the viewport; every other job keeps the small strip.
    el.classList.toggle('busy-full', jobs.has('ps3prep'));
    el.querySelector('.busy-txt').textContent = last.text;
    const sub = el.querySelector('.busy-sub'); sub.textContent = last.sub || ''; sub.hidden = !last.sub;
    // The preparing screen's figures: how much is done, how much is left, how long is left. Only while a
    // core is preparing - every other job keeps the small strip.
    const nums = el.querySelector('.busy-nums');
    const prep = jobs.has('ps3prep') ? last.prep : null;
    if (nums) {
      nums.hidden = !prep;
      if (prep && prep.tiles) nums.innerHTML = prep.tiles.map((t) => `<div class="pn${t.big ? ' pn-big' : ''}${t.small ? ' pn-sm' : ''}"><b${t.dir ? ` dir="${t.dir}"` : ''}>${GH.esc(String(t.v))}</b><span>${GH.esc(String(t.k || ''))}</span></div>`).join('');
    }
    const bar = el.querySelector('.busy-bar');
    const i = bar.querySelector('i');
    if (last.pct == null) { bar.classList.add('moving'); i.style.width = ''; }
    else { bar.classList.remove('moving'); i.style.width = Math.max(2, Math.min(100, last.pct)) + '%'; }
  }
  // The preparing screen is the one job that must not be delayed: he tapped the card, the screen has to be
  // there on the next frame (owner 2026-12-06: fullscreen from the first frame, no flicker).
  function set(id, text, pct, sub, now, prep) {
    if (jobs.has(id)) { jobs.set(id, { text, pct, sub, prep }); paint(); return; }
    if (timers.has(id)) { timers.get(id).next = { text, pct, sub, prep }; return; }
    const rec = { next: { text, pct, sub, prep } };
    if (now) { jobs.set(id, rec.next); paint(); return; }
    rec.t = setTimeout(() => { timers.delete(id); jobs.set(id, rec.next); paint(); }, DELAY_MS);
    timers.set(id, rec);
  }
  function clear(id) {
    const rec = timers.get(id); if (rec) { clearTimeout(rec.t); timers.delete(id); }
    if (jobs.delete(id)) paint();
  }
  function start(id, text, pct) { set(id, text, pct == null ? null : pct); return () => clear(id); }
  function onScan(d) {
    if (!d) return;
    if (d.done) { clear('scan'); return; }
    set('scan', GH.t('busyScan')(num(d.files), num(d.dirs)), null);
  }
  // Size in MB (GB from 1024 MB), one decimal under 100 so small files do not read as zero.
  function fmtBytes(n) {
    let v = Number(n || 0) / 1048576, unit = 'busyMb';
    if (v >= 1024) { v /= 1024; unit = 'busyGb'; }
    const s = v >= 100 ? String(Math.round(v)) : (Math.round(v * 10) / 10).toFixed(1).replace(/\.0$/, '');
    return GH.t(unit)(((GH.state && GH.state.settings && GH.state.settings.lang) || 'ar') === 'ar' ? s.replace(/\d/g, (c) => '٠١٢٣٤٥٦٧٨٩'[c]).replace('.', '٫') : s);
  }
  // "Size X . downloaded Y . left Z" from real byte counts; empty when the size is not known.
  function dlDetail(d) {
    const total = Number(d && d.total) || 0, got = Math.min(Number(d && d.got) || 0, total);
    return total ? GH.t('busyDl')(fmtBytes(total), fmtBytes(got), fmtBytes(total - got)) : '';
  }
  function onCore(d) {
    if (!d) return;
    if (d.state === 'working') set('core', GH.t('busyCore')(num(d.pct || 0)), d.pct || 0, dlDetail(d));
    else clear('core');
  }
  GH.busy = { set, clear, start, onScan, onCore, fmtBytes, dlDetail, delayMs: DELAY_MS, active: () => [...jobs.keys()] };
  if (window.api && window.api.on) {
    window.api.on('library:progress', onScan);
    window.api.on('core-dl', onCore);
    // A PS3 first run shows nothing on screen for minutes while the core installs Sony's firmware. The
    // launcher keeps its own window up for exactly this case, so say what is happening on it instead of
    // leaving him with a dead black screen.
    window.api.on('ps3:prepare', (o) => {
      if (!o || o.done || o.failed) { clear('ps3prep'); return; }
      const L = I18N[((GH.state && GH.state.settings && GH.state.settings.lang) || 'ar')] || I18N.ar;
      const lang = ((GH.state && GH.state.settings && GH.state.settings.lang) || 'ar');
      const est = o.est && typeof o.est.left === 'number' ? o.est : null;
      // The figures on the preparing screen: how much is done, how much is left, how long is left.
      // A percentage only when the core itself prints a module count - never inferred from the clock.
      // The time left is the core's own rate when it has one, and this machine's past runs when it does
      // not, and then the label says "expected" (owner 2026-12-08).
      const figures = (phase, secs, pct, eta) => {
        const stage = phase === 'compiling' ? L.prepStageCompile
          : phase === 'installing' ? L.prepStageInstall
            : phase === 'blind' ? L.prepStageBlind
              : phase === 'waiting' ? L.prepStageWait : L.prepStageStart;
        const tiles = [];
        if (pct != null) {
          tiles.push({ v: num(pct) + L.pctSign, k: L.prepDone, big: true });
          tiles.push({ v: num(Math.max(0, 100 - pct)) + L.pctSign, k: L.prepLeft });
        } else {
          // Forced LTR: a clock read right-to-left shows "47:0" instead of "0:47".
          tiles.push({ v: fmtClock(secs), k: L.prepElapsed, big: true, dir: 'ltr' });
          tiles.push({ v: stage, k: L.prepPhase, small: true });
        }
        if (pct != null && eta) tiles.push({ v: L.ps3Eta(eta), k: L.prepEta });
        else if (est) tiles.push({ v: L.ps3Eta(est.left), k: L.prepExpected });
        return tiles;
      };
      // Straight from the tap: no delay, the whole screen, before the launcher has done anything.
      if (o.starting) {
        set('ps3prep', o.system === 'ps2' ? L.ps2Wait : L.ps3Wait, null, o.system === 'ps2' ? L.ps2WaitSub(0) : L.ps3PrepSub, true, { tiles: figures('starting', 0, null) });
        return;
      }
      // PS2 has nothing to compile: the emulator opens the game and the picture arrives.
      if (o.system === 'ps2') {
        set('ps3prep', L.ps2Wait, null, L.ps2WaitSub(o.secs || 0), false, { tiles: figures('waiting', o.secs || 0, null) });
        return;
      }
      if (o.compiling) {
        const pct = o.progress && typeof o.progress.pct === 'number' ? o.progress.pct : null;
        const eta = typeof o.eta === 'number' && o.eta > 0 ? o.eta : null;
        const stepTxt = (o.moduleDone != null && o.moduleTotal != null)
          ? (lang === 'ar' ? `موديول ${num(o.moduleDone)} من ${num(o.moduleTotal)}` : `module ${num(o.moduleDone)} of ${num(o.moduleTotal)}`)
          : L.prepStageCompile;
        set('ps3prep', L.ps3Compile, pct, stepTxt, false, { tiles: figures('compiling', o.secs || 0, pct, eta) });
        return;
      }
      if (o.installing) {
        set('ps3prep', L.ps3Install, null, L.ps3InstallSub, false, { tiles: figures('installing', o.secs || 0, null) });
        return;
      }
      if (o.waiting) {
        // Blind is the honest case on his machine: the core writes nothing we can read. Say the stage, the
        // time that has passed, and what his own runs predict - and never a percentage.
        const blind = !!o.blind;
        const sub = blind ? (L.ps3BlindSub + (est ? '' : ' ' + L.ps3NoHistory)) : L.ps3WaitSub(o.secs || 0);
        set('ps3prep', L.ps3Wait, null, sub, false, { tiles: figures(blind ? 'blind' : 'waiting', o.secs || 0, null) });
        return;
      }
      set('ps3prep', L.ps3Prep, null, L.ps3PrepSub, false, { tiles: figures('starting', o.secs || 0, null) });
    });
    // What the core log said about the session that just ended (main/ps3-diagnose.js): a game that saw no
    // pad, a copy missing files, a save that failed. One toast each, in the app's language.
    window.api.on('ps3:diagnosis', (o) => {
      if (!o || !Array.isArray(o.items)) return;
      const L = I18N[((GH.state && GH.state.settings && GH.state.settings.lang) || 'ar')] || I18N.ar;
      const map = { 'pad-missing': L.ps3DxPad, 'game-files-missing': L.ps3DxFiles, 'save-error': L.ps3DxSave, 'install-cut': L.ps3DxInstall };
      for (const code of o.items) { const msg = map[code]; if (msg && GH.toast) GH.toast(msg); }
    });
  }
})();
