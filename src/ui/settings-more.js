// General settings extras: update alert + manual check, minimize while playing,
// open the data folder, reset settings. Plain rows inside the General tab, no new pages.
(() => {
  const GH = window.GH;
  if (!GH || !GH.registerSettingsSection) return;
  Object.assign(I18N.ar, {
    smUpdAlert: 'نبّهني لما يبقى فيه تحديث', smUpdCheck: 'ابحث عن تحديث', smUpdLatest: 'عندك آخر نسخة', smUpdFail: 'معرفتش أتأكد. اتأكد من النت وجرّب تاني.',
    smUpdNew: (v) => `فيه نسخة أحدث: ${v}. تحب تفتح صفحة التحميل؟`, smUpdOpen: 'افتح الصفحة', smCancel: 'مش دلوقتي',
    smMin: 'صغّر البرنامج وأنا بلعب', smMinHint: 'بيرجع تلقائي لما تقفل اللعبة.',
    smData: 'افتح فولدر بيانات البرنامج', smDataFail: 'معرفتش أفتح الفولدر.',
    smReset: 'رجّع الإعدادات زي أول مرة', smResetMsg: 'الإعدادات هترجع زي أول مرة. فولدرات الألعاب ومسارات المشغّلات والسيفات والألعاب بتفضل زي ما هي.', smResetOk: 'رجّع', smResetDone: 'رجّعت الإعدادات',
  });
  Object.assign(I18N.en, {
    smUpdAlert: 'Tell me when an update is out', smUpdCheck: 'Check for updates', smUpdLatest: 'You have the latest version', smUpdFail: 'Could not check. Check your internet and try again.',
    smUpdNew: (v) => `A newer version is out: ${v}. Open the download page?`, smUpdOpen: 'Open the page', smCancel: 'Not now',
    smMin: 'Minimize the app while I play', smMinHint: 'It comes back by itself when you close the game.',
    smData: 'Open the app data folder', smDataFail: 'Could not open the folder.',
    smReset: 'Reset settings to first run', smResetMsg: 'Settings go back to first-run values. Game folders, emulator paths, saves and games stay as they are.', smResetOk: 'Reset', smResetDone: 'Settings reset',
  });
  const T = (k, ...a) => { const v = I18N[(GH.state && GH.state.settings && GH.state.settings.lang) || 'ar'][k]; return typeof v === 'function' ? v(...a) : v; };
  GH.registerSettingsSection('general', () => {
    const st = (GH.state && GH.state.settings) || {};
    return {
      html: `<label class="toggle"><input type="checkbox" data-sm-upd ${st.updateAlert !== false ? 'checked' : ''}> ${GH.esc(T('smUpdAlert'))}</label>
        <label class="toggle"><input type="checkbox" data-sm-min ${st.minimizeOnLaunch !== false ? 'checked' : ''}> ${GH.esc(T('smMin'))}</label>
        <p class="hint">${GH.esc(T('smMinHint'))}</p>
        <div class="sb-main"><button class="btn ghost sm" data-sm-check>${GH.esc(T('smUpdCheck'))}</button><button class="btn ghost sm" data-sm-data>${GH.esc(T('smData'))}</button><button class="btn ghost sm" data-sm-reset>${GH.esc(T('smReset'))}</button></div>`,
      bind(root) {
        const q = (s) => root.querySelector(s);
        q('[data-sm-upd]').onchange = (e) => GH.patchSettings({ updateAlert: e.target.checked });
        q('[data-sm-min]').onchange = (e) => GH.patchSettings({ minimizeOnLaunch: e.target.checked });
        q('[data-sm-check]').onclick = async () => {
          let r = null; try { r = await window.api.invoke('update:check', true); } catch { r = null; }
          if (!r || !r.ok) return GH.toast(T('smUpdFail'));
          if (!r.update) return GH.toast(T('smUpdLatest'));
          const go = await GH.dialog.confirm({ title: T('smUpdCheck'), message: T('smUpdNew', r.latest), ok: T('smUpdOpen'), cancel: T('smCancel') });
          if (go) window.api.invoke('update:open');
        };
        q('[data-sm-data]').onclick = async () => { const r = await window.api.invoke('app:open-data'); if (!r || !r.ok) GH.toast(T('smDataFail')); };
        q('[data-sm-reset]').onclick = async () => {
          const ok = await GH.dialog.confirm({ title: T('smReset'), message: T('smResetMsg'), ok: T('smResetOk'), cancel: T('smCancel'), danger: true });
          if (!ok) return;
          await window.api.invoke('settings:reset');
          await GH.patchSettings({});
          GH.toast(T('smResetDone'));
        };
      },
    };
  });
})();
