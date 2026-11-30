// Automatic core updates: quiet progress toast + one-click retry on failure.
// The main process starts the pass ~20s after launch (handlers/core-update.js, 24h throttle) and
// streams zg:core-update-progress / zg:core-update-done. Nothing here blocks the UI; a failed pass
// leaves every installed core untouched (atomic tmp+rename per core) and offers one retry button.
if (typeof window !== 'undefined' && window.GH) (() => {
  const GH = window.GH;
  Object.assign(I18N.ar, {
    cuRun: (cur, total, name) => `بنفحص ملفات تشغيل الأجهزة، ${cur} من ${total}${name ? ' (' + name + ')' : ''}`,
    cuDone: (n, total) => n ? `فحصنا ${total || ''} ملف تشغيل. اتحدّث ${n} منهم من المصدر الرسمي، والباقي كان آخر نسخة.` : 'فحصنا ملفات التشغيل وكلها آخر نسخة. مفيش حاجة اتغيّرت.',
    cuFail: 'تحديث ملفات التشغيل ما كملش. جرّب تاني بضغطة واحدة.',
    cuRetry: 'جرّب تاني',
    cuRolled: (n) => `النسخة الجديدة من ملف التشغيل (${n}) ماشتغلت، رجّعنا النسخة القديمة وشغّلنا اللعبة تاني.`,
    cuAuto: 'حدّث الكورات تلقائي',
    cuNow: 'افحص التحديثات دلوقتي',
    cuTitle: 'تحديث الكورات',
  });
  Object.assign(I18N.en, {
    cuRun: (cur, total, name) => `Checking emulator files, ${cur} of ${total}${name ? ' (' + name + ')' : ''}`,
    cuDone: (n, total) => n ? `Checked ${total || ''} files. Updated ${n} from the official source; the rest were already current.` : 'Checked all files: everything is already current. Nothing changed.',
    cuFail: 'The core update did not finish. Retry with one click.',
    cuRetry: 'Retry',
    cuRolled: (n) => `The new core (${n}) failed to start, so the previous one was restored and the game was started again.`,
    cuAuto: 'Update cores automatically',
    cuNow: 'Check cores now',
    cuTitle: 'Emulator cores',
  });
  const lang = () => (GH.state && GH.state.settings && GH.state.settings.lang) || 'ar';
  const T = (k) => I18N[lang()][k];
  let lastToast = 0, failShown = false, manual = false, statusEl = null;
  const setStatus = (txt) => { if (statusEl && statusEl.isConnected) statusEl.textContent = txt; };
  if (GH.registerSettingsSection) GH.registerSettingsSection('advanced', () => ({
    html: `<h3>${GH.esc(T('cuTitle'))}</h3>
      <label class="toggle"><input type="checkbox" data-cu-auto checked> ${GH.esc(T('cuAuto'))}</label>
      <div class="row"><button class="btn sm" data-cu-now>${GH.esc(T('cuNow'))}</button></div>
      <p class="hint" data-cu-status aria-live="polite"></p>`,
    bind(root) {
      const cb = root.querySelector('[data-cu-auto]'), btn = root.querySelector('[data-cu-now]');
      window.api.invoke('zg:core-update-config').then((c) => { if (c) cb.checked = c.auto !== false; }).catch(() => {});
      cb.onchange = () => window.api.invoke('zg:core-update-config', { auto: cb.checked }).catch(() => {});
      statusEl = root.querySelector('[data-cu-status]');
      btn.onclick = () => { btn.disabled = true; manual = true; window.api.invoke('zg:core-update-retry').catch(() => {}).finally(() => { btn.disabled = false; }); };
    },
  }));
  if (window.api && window.api.on) {
    window.api.on('zg:core-update-progress', (st) => {
      if (!st || st.state !== 'working' || !st.total) return;
      failShown = false;
      const nm = (st.current || '').replace(/_libretro\.dll$/i, '');
      setStatus(T('cuRun')(st.checked + 1, st.total, nm));
      const now = Date.now();
      if (now - lastToast < 2000) return; // the toast lives ~3s: refresh at most every 2s
      lastToast = now;
      GH.toast(T('cuRun')(st.checked + 1, st.total, nm));
    });
    window.api.on('core:rolledback', (p) => { if (p && p.core) GH.toast(T('cuRolled')(String(p.core).replace(/_libretro\.dll$/i, ''))); });
    window.api.on('zg:core-update-done', (st) => {
      if (!st) return;
      if (st.failed && st.failed.length && !failShown) {
        failShown = true;
        // One-click fallback: a small dialog with a single retry action (the app does the rest).
        if (GH.dialog) GH.dialog.open({
          title: T('cuFail'), size: 'sm', dismissible: true,
          body: `<p class="ds-p">${GH.esc(T('cuFail'))}</p>`,
          actions: [
            { id: 'retry', label: T('cuRetry'), primary: true, onClick: async (d) => { window.api.invoke('zg:core-update-retry').catch(() => {}); d.close(null); return false; } },
            { id: 'later', label: (I18N[lang()].g2Cancel) || 'Later', variant: 'ghost' },
          ],
        });
      } else if ((st.updated && st.updated.length) || manual) {
        GH.toast(T('cuDone')((st.updated || []).length, st.total || st.checked));
      }
      if (!(st.failed && st.failed.length)) setStatus(T('cuDone')((st.updated || []).length, st.total || st.checked));
      manual = false;
    });
  }
})();
