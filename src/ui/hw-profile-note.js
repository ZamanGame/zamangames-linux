// One-time "your machine was profiled" note. main/graphics-auto.js sets
// settings.hwProfileNote when it first detects the machine (or a hardware change re-tiers
// it); the note shows once as a toast, then the flag is cleared. hwProfileNote is in the
// UI_ONLY set, so clearing it does not trigger a rescan.
if (typeof window !== 'undefined' && window.GH) (() => {
  const GH = window.GH;

  Object.assign(I18N.ar, {
    hwNote: 'جهازك اتفحص، وظبطنا إعدادات الجرافيكس على قدّه تلقائي. تقدر تغيّرها في أي وقت من الإعدادات > الجرافيكس.',
  });
  Object.assign(I18N.en, {
    hwNote: 'Your machine was detected and the graphics settings were tuned for it automatically. Change them any time in Settings > Graphics.',
  });

  let done = false;
  async function maybeNote() {
    if (done) return;
    const s = (GH.state && GH.state.settings) || {};
    if (!s.hwProfileNote) return;
    done = true;
    GH.toast((I18N[s.lang || 'ar'] || I18N.ar).hwNote);
    try { await window.api.invoke('settings:patch', { hwProfileNote: false }); } catch { /* flag stays for next launch */ }
  }

  GH.onRender(maybeNote);
})();
