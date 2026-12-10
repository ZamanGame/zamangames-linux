// Settings section: the app log. Open the folder, copy the last lines, save one file to send.
(() => {
  Object.assign(I18N.ar, {
    lgTitle: 'السجلات', lgEvents: 'اللي حصل في البرنامج', lgEmpty: 'لسه مفيش حاجة مسجّلة.', lgTech: (n) => `+ ${n} سطر تفاصيل تقنية (في الملف الأصلي)`, lgMore: 'اقرا آخر 120 سطر بس. الملف الأصلي فيه كل حاجة.',
    lgHint: 'ملف نصي بالتاريخ والوقت المحلي فيه اللي حصل في البرنامج (تشغيل الألعاب، التحميلات، الدراع، الأخطاء). مفيهوش أسماء ملفاتك ولا اسم المستخدم. الحد الأقصى 5 MB.',
    lgOpen: 'افتح فولدر السجلات', lgCopy: 'انسخ آخر سجل', lgSave: 'احفظ ملف واحد للإرسال', lgClean: 'امسح السجلات القديمة',
    lgSize: (n, m) => `الحجم الحالي ${n} MB من ${m} MB`, lgCopied: 'اتنسخ آخر 200 سطر', lgSaved: 'اتحفظ الملف وفتحتلك مكانه. ابعته كده', lgCleaned: 'اتمسحت السجلات القديمة', lgFail: 'معرفتش أكمل',
  });
  Object.assign(I18N.en, {
    lgTitle: 'Logs', lgEvents: 'What happened in the app', lgEmpty: 'Nothing recorded yet.', lgTech: (n) => `+ ${n} technical lines (in the original file)`, lgMore: 'Showing the last 120 entries. The original file has everything.',
    lgHint: 'A plain text file with local date and time of what happened in the app (game launches, downloads, controller, errors). It has no file names and no user name. Maximum 5 MB.',
    lgOpen: 'Open logs folder', lgCopy: 'Copy latest log', lgSave: 'Save one file to send', lgClean: 'Delete old logs',
    lgSize: (n, m) => `Current size ${n} MB of ${m} MB`, lgCopied: 'Copied the last 200 lines', lgSaved: 'File saved and its folder opened. Send that file', lgCleaned: 'Old logs deleted', lgFail: 'Could not finish',
  });
  const lang = () => ((GH.state && GH.state.settings) || {}).lang || 'ar';
  const T = (k, ...a) => { const v = I18N[lang()][k]; return typeof v === 'function' ? v(...a) : v; };
  const inv = (ch, a) => window.api.invoke('logs:' + ch, a || {});

  GH.registerSettingsSection('advanced', () => ({
    html: `<h3>${T('lgTitle')}</h3><div class="hint">${T('lgHint')}</div>
      <div class="lg-events"><div class="lg-events-h">${T('lgEvents')}</div><div id="lgList" class="lg-list"><div class="hint">…</div></div><div id="lgFoot" class="hint"></div></div>
      <div class="hint" id="lgSize"></div>
      <div class="sb-main"><button class="btn" id="lgOpen">${T('lgOpen')}</button><button class="btn ghost" id="lgCopy">${T('lgCopy')}</button><button class="btn ghost" id="lgSave">${T('lgSave')}</button><button class="btn ghost" id="lgClean">${T('lgClean')}</button></div>`,
    bind(d) {
      const size = async () => { const r = await inv('status'); const el = d.querySelector('#lgSize'); if (el && r && r.ok) el.innerHTML = `<bdi dir="ltr">${T('lgSize', r.size, r.maxMb)}</bdi>`; };
      d.querySelector('#lgOpen').onclick = async () => { const r = await inv('open'); if (!r.ok) GH.toast(T('lgFail')); };
      d.querySelector('#lgCopy').onclick = async () => {
        const r = await inv('tail');
        if (!r.ok) return GH.toast(T('lgFail'));
        try { await navigator.clipboard.writeText(r.text); GH.toast(T('lgCopied')); } catch (e) { GH.toast(T('lgFail')); }
      };
      d.querySelector('#lgSave').onclick = async () => { const r = await inv('export'); GH.toast(r.ok ? T('lgSaved') : T('lgFail')); };
      d.querySelector('#lgClean').onclick = async () => { const r = await inv('clearOld'); GH.toast(r.ok ? T('lgCleaned') : T('lgFail')); size(); };
      size();
      // The readable list: one row per event, repeats counted, warnings and errors marked.
      inv('view').then((r) => {
        const box = d.querySelector('#lgList');
        if (!box || !r || !r.ok) return;
        if (!r.entries.length) { box.innerHTML = `<div class="hint">${T('lgEmpty')}</div>`; return; }
        box.innerHTML = r.entries.map((e) => `<div class="lg-row lg-${e.level}">
            <span class="lg-t" dir="ltr">${e.t.slice(11, 19)}</span>
            <span class="lg-x">${GH.esc(e.text)}${e.count > 1 ? ` <span class="lg-n">×${e.count}</span>` : ''}</span>
          </div>`).join('');
        const foot = d.querySelector('#lgFoot');
        if (foot) foot.innerHTML = (r.technical ? `<div class="lg-tech">${T('lgTech', r.technical)}</div>` : '') + `<div class="hint">${T('lgMore')}</div>`;
      });
    },
  }));
})();
