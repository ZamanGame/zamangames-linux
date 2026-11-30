// شرح التحكم: a five-step tour of the controls, shown once on the first run and replayable from
// Settings ← التحكم. Every glyph is read from the input layer, so it says A or ✕ for the pad the
// user actually has, and Enter or P for the keyboard. Own files only: this + css/tutorial.css.
(() => {
  const GH = window.GH; if (!GH) return;
  Object.assign(I18N.ar, {
    ztutTitle: 'شرح التحكم', ztutStep: 'خطوة', ztutOf: 'من', ztutNext: 'اللي بعده', ztutBack: 'رجوع', ztutDone: 'تمام، فهمت',
    ztutKb: 'الكيبورد', ztutPad: 'الدراع',
    ztutS1H: 'تتنقل إزاي', ztutS1P: 'تتحرك بين الألعاب، واللعبة اللي قدامك بتكبر ويظهر اسمها وتفاصيلها.',
    ztutS2H: 'تلعب إزاي', ztutS2P: 'تفتح اللعبة وتشوف صفحتها، ومنها تبدأ اللعب. وفي الرئيسية تقدر تلعب على طول.',
    ztutS3H: 'التفاصيل والمفضلة', ztutS3P: 'صفحة اللعبة فيها وقت اللعب وإعدادات اللعبة لوحدها. والنجمة بتحفظها في المفضلة.',
    ztutS4H: 'بين الشاشات ووضع التليفزيون', ztutS4P: 'بتنقل بين الشاشات والصفوف. وF11 يدخّلك ويخرّجك من وضع التليفزيون، وكل حاجة فيه بتشتغل بالدراع لوحده.',
    ztutS5H: 'ترجع وتقفل', ztutS5P: 'ترجع خطوة لورا أو تقفل أي نافذة. ولو نسيت حاجة، الشرح ده موجود في الإعدادات، قسم التحكم.',
    ztutSetTitle: 'شرح التحكم', ztutSetHint: 'لو نسيت الأزرار، شغّل الشرح تاني في أي وقت. بياخد أقل من دقيقة.', ztutSetBtn: 'شغّل الشرح',
  });
  Object.assign(I18N.en, {
    ztutTitle: 'Controls tour', ztutStep: 'Step', ztutOf: 'of', ztutNext: 'Next', ztutBack: 'Back', ztutDone: 'Got it',
    ztutKb: 'Keyboard', ztutPad: 'Controller',
    ztutS1H: 'Moving around', ztutS1P: 'Move across your games. The one in front grows and shows its name and details.',
    ztutS2H: 'Starting a game', ztutS2P: 'Open a game to see its page, and start it from there. On the home screen you can start it straight away.',
    ztutS3H: 'Details and favorites', ztutS3P: 'A game page holds its play time and its own settings. The star keeps it in your favorites.',
    ztutS4H: 'Screens and TV mode', ztutS4P: 'Move between screens and rows. F11 enters and leaves TV mode, where everything works from the controller alone.',
    ztutS5H: 'Going back', ztutS5P: 'Go back a step or close any window. If you forget something, this tour lives in Settings, under Controls.',
    ztutSetTitle: 'Controls tour', ztutSetHint: 'Forgot a button? Replay the tour any time. It takes under a minute.', ztutSetBtn: 'Replay the tour',
  });
  const T = (k) => (GH.t ? GH.t(k) : k) || k;
  const E = (s) => (GH.esc ? GH.esc(s) : String(s == null ? '' : s));
  const lang = () => ((GH.state || {}).settings || {}).lang === 'en' ? 'en' : 'ar';
  const num = (n) => (lang() === 'en' ? String(n) : Number(n).toLocaleString('ar-EG-u-nu-latn'));
  const KEY = { confirm: 'Enter', back: 'Esc', play: 'P', fav: 'F', prev: 'PgUp', next: 'PgDn', search: '/', menu: 'F10' };
  const pad = (action) => { try { return (GH.input && GH.input.label && GH.input.label(action)) || ''; } catch (e) { return ''; } };
  // Both devices in one row: what the keyboard says, and what this controller says.
  const keys = (kb, padGlyph) => `<div class="ztut-keys">
    <span class="ztut-kv"><span class="ztut-kn">${E(T('ztutKb'))}</span>${kb.map((k) => `<kbd>${E(k)}</kbd>`).join('')}</span>
    ${padGlyph && padGlyph.length ? `<span class="ztut-kv"><span class="ztut-kn">${E(T('ztutPad'))}</span>${padGlyph.map((k) => `<kbd>${E(k)}</kbd>`).join('')}</span>` : ''}</div>`;

  const STEPS = [
    { h: 'ztutS1H', p: 'ztutS1P', keys: () => keys([lang() === 'en' ? 'Arrows' : 'الأسهم'], [lang() === 'en' ? 'D-Pad / Stick' : 'D-Pad / الستيك']) },
    { h: 'ztutS2H', p: 'ztutS2P', keys: () => keys([KEY.confirm, KEY.play], [pad('confirm'), pad('play')]) },
    { h: 'ztutS3H', p: 'ztutS3P', keys: () => keys(['Y', KEY.fav], [pad('fav')]) },
    { h: 'ztutS4H', p: 'ztutS4P', keys: () => keys(['Q / E', 'F11'], [pad('prev') + ' / ' + pad('next')]) },
    { h: 'ztutS5H', p: 'ztutS5P', keys: () => keys([KEY.back], [pad('back')]) },
  ];

  function markSeen() {
    try { GH.patchSettings({ tutorial: { seen: true, at: Date.now() } }); } catch (e) { /* never blocks the tour */ }
  }

  function openTour() {
    if (!GH.dialog || (GH.dialog.count && GH.dialog.count() > 0)) return false;
    let step = 0;
    const dlg = GH.dialog.open({ title: T('ztutTitle'), size: 'md', cls: 'ztut-dlg', body: '', actions: [] });
    const draw = () => {
      const s = STEPS[step];
      const last = step === STEPS.length - 1;
      dlg.setBody(`<div class="ztut">
        <div class="ztut-meta"><span>${E(T('ztutStep'))} ${E(num(step + 1))} ${E(T('ztutOf'))} ${E(num(STEPS.length))}</span>
          <span class="ztut-dots" aria-hidden="true">${STEPS.map((_, i) => `<i class="${i <= step ? 'on' : ''}"></i>`).join('')}</span></div>
        <h3 class="ztut-h">${E(T(s.h))}</h3>
        <p class="ztut-p">${E(T(s.p))}</p>
        ${s.keys()}</div>`);
      dlg.setActions([
        step > 0 ? { id: 'back', label: T('ztutBack'), variant: 'ghost', onClick: () => { step--; draw(); return false; } } : null,
        { id: 'next', label: last ? T('ztutDone') : T('ztutNext'), primary: true, onClick: () => { if (!last) { step++; draw(); return false; } markSeen(); return true; } },
      ].filter(Boolean));
    };
    draw();
    markSeen(); // shown once: even a quick Escape must not bring it back on its own
    return true;
  }

  // Settings ← التحكم: the replay button.
  if (GH.registerSettingsSection) {
    GH.registerSettingsSection('controls', () => ({
      html: `<div class="ztut-set"><div class="ztut-set-txt"><b>${E(T('ztutSetTitle'))}</b><p class="hint">${E(T('ztutSetHint'))}</p></div>
        <button class="btn ghost sm" data-ztut-open>${E(T('ztutSetBtn'))}</button></div>`,
      bind(root) { const b = root.querySelector('[data-ztut-open]'); if (b) b.onclick = () => openTour(); },
    }));
  }

  // First run: once, after the setup wizard is out of the way, and only with games in the library.
  function firstRun() {
    let tries = 0;
    const tick = () => {
      tries++;
      const S = GH.state;
      const seen = S && S.settings && S.settings.tutorial && S.settings.tutorial.seen;
      if (seen) return;
      const games = (S && S.games) || [];
      // An empty library has nothing to tour: stop after a few short waits instead of polling.
      if (!games.length && tries > 8) return;
      const busy = (GH.dialog && GH.dialog.count && GH.dialog.count() > 0) || (GH.f3 && GH.f3.wizardOpen && GH.f3.wizardOpen());
      if (!busy && games.length && (GH.currentView ? GH.currentView() === 'home' : true)) { openTour(); return; }
      if (tries < 60) setTimeout(tick, 1500);
    };
    setTimeout(tick, 2500);
  }
  window.addEventListener('DOMContentLoaded', () => { setTimeout(firstRun, 300); });

  GH.tutorial = { open: openTour, steps: STEPS.length };
})();
