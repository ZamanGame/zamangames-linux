// OWNER: helper G. Settings section: automatic backup of the user's own saves, with a restore button.
// Uses only window.GH, window.api and the savesBackup:* channels. Strings in both languages live here.
(() => {
  Object.assign(I18N.ar, {
    sbTitle: 'نسخة احتياطية للسيفات',
    sbHint: 'بنسخ سيفاتك وحالات الحفظ من المشغّلات اللي عندي، في فولدر عادي تقدر تنقله على فلاشة. مبلمسش حاجة في المشغّل نفسه.',
    sbAuto: 'انسخ لوحدي بعد ما تقفل اللعبة', sbWeekly: 'انسخ لوحدك مرة كل أسبوع (حتى لو مالعبتش)', sbKeep: 'كام نسخة أحتفظ بيها', sbNow: 'انسخ السيفات دلوقتي', sbOpen: 'افتح الفولدر', sbPick: 'غيّر الفولدر',
    sbFolder: 'الفولدر', sbNone: 'لسه معنديش نسخة. اضغط "انسخ دلوقتي" بعد ما تلعب.', sbNoEmu: 'مش لاقي سيفات عند أي مشغّل لسه.',
    sbRestore: 'استرجع', sbDel: 'امسح', sbDelOld: (n) => `امسح الأقدم من ${n} يوم`, sbDelAll: 'امسح كل النسخ', sbDelDays: 'يوم',
    sbDelAllMsg: 'هتتمسح كل النسخ الاحتياطية للسيفات من الفولدر ده. السيفات الأصلية عند المشغّلات مش هتتأثر.', sbDelOneMsg: 'تمسح النسخة دي؟ السيفات الأصلية مش هتتأثر.', sbDelOldMsg: (n) => `هتتمسح كل النسخ الأقدم من ${n} يوم.`, sbDeleted: (n) => (n === 0 ? 'مفيش نسخ تتمسح' : n === 1 ? 'اتمسحت نسخة' : n === 2 ? 'اتمسحت نسختين' : `اتمسحت ${n} نسخ`), sbConfirm: 'امسح', sbCancel: 'إلغاء', sbSizeMb: (n) => `${n}\u00a0MB`,
    sbSection: 'مسح النسخ', sbSure: 'أكيد؟ اضغط تاني', sbFound: 'لاقيت سيفات عند', sbUnsure: 'مش متأكد من مكان بعضها', sbFiles: (n) => (n === 1 ? 'ملف' : n === 2 ? 'ملفين' : n <= 10 ? `${n} ملفات` : `${n} ملف`),
    sbDone: (n) => `نسخت ${n} من السيفات`, sbSame: 'مفيش جديد من آخر نسخة', sbRestored: (n) => `رجّعت ${n}. قبلها خدت نسخة من الحالي احتياطي`,
    sbMore: 'إعدادات النسخ وكل النسخ القديمة', sbRunning: 'قفل اللعبة الأول وبعدين رجّع', sbFail: 'معرفتش أكمل. تحب تختار فولدر تاني؟', sbKindAuto: 'تلقائي', sbKindManual: 'يدوي', sbKindPre: 'قبل الاسترجاع', sbKindWeekly: 'أسبوعي',
  });
  Object.assign(I18N.en, {
    sbTitle: 'Save backup',
    sbHint: 'Copies your own saves and save states from the emulators found on this PC into a plain folder you can move to a stick. Emulator folders are never changed by a backup.',
    sbAuto: 'Back up automatically after a game closes', sbWeekly: 'Back up once a week on its own (even without playing)', sbKeep: 'Copies to keep', sbNow: 'Back up now', sbOpen: 'Open folder', sbPick: 'Change folder',
    sbFolder: 'Folder', sbNone: 'No backup yet. Press "Back up now" after you play.', sbNoEmu: 'No emulator saves found yet.',
    sbRestore: 'Restore', sbDel: 'Delete', sbDelOld: (n) => `Delete older than ${n} days`, sbDelAll: 'Delete all copies', sbDelDays: 'days',
    sbDelAllMsg: 'All save backups in this folder will be deleted. The original saves in the emulators are not touched.', sbDelOneMsg: 'Delete this copy? The original saves are not touched.', sbDelOldMsg: (n) => `All copies older than ${n} days will be deleted.`, sbDeleted: (n) => `Deleted ${n}`, sbConfirm: 'Delete', sbCancel: 'Cancel', sbSizeMb: (n) => `${n}\u00a0MB`,
    sbSection: 'Delete copies', sbSure: 'Sure? Press again', sbFound: 'Saves found for', sbUnsure: 'Location of some is not confirmed', sbFiles: (n) => `${n} file${n === 1 ? '' : 's'}`,
    sbDone: (n) => `Backed up ${n}`, sbSame: 'Nothing new since the last copy', sbRestored: (n) => `Restored ${n}. I copied the current saves first`,
    sbMore: 'Options and older copies', sbRunning: 'Close the game first, then restore', sbFail: 'Could not finish. Pick another folder?', sbKindAuto: 'Automatic', sbKindManual: 'Manual', sbKindPre: 'Before restore', sbKindWeekly: 'Weekly',
  });

  const KIND = { auto: 'sbKindAuto', manual: 'sbKindManual', 'pre-restore': 'sbKindPre', weekly: 'sbKindWeekly' };
  const emuName = (id) => (((GH.state && GH.state.emulators) || window.EMULATORS || []).find((e) => e.id === id) || {}).name || id;
  const lang = () => ((GH.state && GH.state.settings) || {}).lang || 'ar';
  const inv = (ch, a) => window.api.invoke('savesBackup:' + ch, a || {});
  const fmtAt = (iso) => { try { return new Date(iso).toLocaleString(lang() === 'en' ? 'en-GB' : 'ar-EG-u-nu-latn', { dateStyle: 'medium', timeStyle: 'short' }); } catch { return iso || ''; } };
  const T = (k, ...a) => { const v = I18N[lang()][k]; return typeof v === 'function' ? v(...a) : v; };

  function body(st) {
    const E = GH.esc;
    const ids = Object.keys(st.found || {});
    const unsure = ids.some((id) => st.found[id].some((l) => !l.sure));
    const found = ids.length
      ? `<div class="hint">${T('sbFound')}: ${ids.map((i) => `<bdi>${E(emuName(i))}</bdi>`).join('، ')}${unsure ? `. ${T('sbUnsure')}` : ''}</div>`
      : `<div class="hint">${T('sbNoEmu')}</div>`;
    const mb = (x) => T('sbSizeMb', (Math.max(0.1, (x || 0) / 1048576)).toFixed(1));
    const rows = (st.snapshots || []).slice(0, 8).map((s) => `<div class="sb-row">
      <div class="sb-info"><div class="sb-when">${E(fmtAt(s.at))}</div><div class="hint">${T(KIND[s.kind] || 'sbKindAuto')} · ${E(T('sbFiles', s.files))} · <bdi dir="ltr">${E(mb(s.bytes))}</bdi> · ${s.emus.map((i) => `<bdi>${E(emuName(i))}</bdi>`).join('، ')}</div></div>
      <div class="sb-acts"><button class="btn ghost sm" data-sb-restore="${E(s.id)}">${T('sbRestore')}</button><button class="btn ghost sm sb-del" data-sb-del="${E(s.id)}">${T('sbDel')}</button></div></div>`).join('');
    const days = Number(st.__days) || 30;
    const delBlock = (st.snapshots || []).length ? `<div class="sb-del-block"><div class="sb-sub">${T('sbSection')}</div>
      <div class="sb-line sb-nowrap"><button class="btn ghost sm" id="sbDelOld">${E(T('sbDelOld', days))}</button><input type="number" id="sbDays" class="sb-num" min="1" max="3650" value="${days}" aria-label="${T('sbDelDays')}"><span class="hint">${T('sbDelDays')}</span></div>
      <div class="sb-line"><button class="btn ghost sm sb-del" id="sbDelAll">${T('sbDelAll')}</button></div></div>` : '';
    // Simplicity pass: one button up front; schedules, folder choice and old copies folded away.
    return `<div class="hint sb-folder">${T('sbFolder')}: <bdi dir="ltr">${E(st.root)}</bdi></div>${found}
      <div class="sb-main"><button class="btn" id="sbNow">${T('sbNow')}</button><button class="btn ghost" id="sbOpen">${T('sbOpen')}</button></div>
      <details class="adv"><summary>${T('sbMore')}</summary>
      <label class="sb-check"><input type="checkbox" id="sbAuto" ${st.config.enabled ? 'checked' : ''}> ${T('sbAuto')}</label>
      <label class="sb-check"><input type="checkbox" id="sbWeekly" ${st.config.weekly ? 'checked' : ''}> ${T('sbWeekly')}</label>
      <div class="sb-line"><span>${T('sbKeep')}</span><input type="number" id="sbKeep" class="sb-num" min="2" max="50" value="${st.config.keep}"></div>
      <div class="sb-line"><button class="btn ghost sm" id="sbPick">${T('sbPick')}</button></div>
      <div class="sb-list">${rows || `<div class="hint">${T('sbNone')}</div>`}</div>${delBlock}</details>`;
  }

  const ERR = { emulator_running: 'sbRunning' };

  GH.registerSettingsSection('backup', () => ({
    html: `<h3>${T('sbTitle')}</h3><div class="hint">${T('sbHint')}</div><div id="sbBody"></div>`,
    bind(d) {
      const box = d.querySelector('#sbBody');
      let armed = null, armTimer = 0;
      let days = 30;
      const paint = (st) => { const open = box.querySelector('details') && box.querySelector('details').open; st.__days = days; box.innerHTML = body(st); const dd = box.querySelector('details'); if (dd && open) dd.open = true; wire(st); };
      const afterDel = (r) => { if (!r.ok) GH.toast(T('sbFail')); else GH.toast(T('sbDeleted', r.removed)); if (r.status) paint(r.status); };
      const refresh = async () => { const st = await inv('status'); if (st && st.ok) paint(st); };
      const wire = () => {
        box.querySelector('#sbAuto').onchange = async (e) => { const r = await inv('config', { enabled: e.target.checked }); if (r.ok) paint(r.status); };
        box.querySelector('#sbWeekly').onchange = async (e) => { const r = await inv('config', { weekly: e.target.checked }); if (r.ok) paint(r.status); };
        box.querySelector('#sbKeep').onchange = async (e) => { const r = await inv('config', { keep: Number(e.target.value) }); if (r.ok) paint(r.status); };
        box.querySelector('#sbOpen').onclick = () => inv('open');
        const dl = box.querySelector('#sbDays'); if (dl) dl.onchange = () => { days = Math.max(1, Math.min(3650, Math.floor(Number(dl.value)) || 30)); const bt = box.querySelector('#sbDelOld'); if (bt) bt.textContent = T('sbDelOld', days); };
        const confirmDel = (message) => GH.dialog.confirm({ title: T('sbDel'), message, ok: T('sbConfirm'), cancel: T('sbCancel'), danger: true });
        const dOld = box.querySelector('#sbDelOld'); if (dOld) dOld.onclick = async () => { if (await confirmDel(T('sbDelOldMsg', days))) afterDel(await inv('remove', { olderThanDays: days })); };
        const dAll = box.querySelector('#sbDelAll'); if (dAll) dAll.onclick = async () => { if (await confirmDel(T('sbDelAllMsg'))) afterDel(await inv('remove', { all: true })); };
        box.querySelectorAll('[data-sb-del]').forEach((b) => { b.onclick = async () => { if (await confirmDel(T('sbDelOneMsg'))) afterDel(await inv('remove', { id: b.dataset.sbDel })); }; });
        box.querySelector('#sbPick').onclick = async () => { const r = await inv('pickDir'); if (r.ok) paint(r.status); };
        box.querySelector('#sbNow').onclick = async () => {
          const r = await inv('run');
          if (!r.ok) GH.toast(T('sbFail')); else if (r.skipped) GH.toast(r.skipped === 'no_saves' ? T('sbNoEmu') : T('sbSame')); else GH.toast(T('sbDone', T('sbFiles', r.files)));
          if (r.status) paint(r.status);
        };
        box.querySelectorAll('[data-sb-restore]').forEach((b) => {
          b.onclick = async () => {
            const id = b.dataset.sbRestore;
            if (armed !== id) { // second press confirms, TV-friendly (no dialog)
              armed = id; b.textContent = T('sbSure'); b.classList.remove('ghost'); clearTimeout(armTimer);
              armTimer = setTimeout(() => { armed = null; b.textContent = T('sbRestore'); b.classList.add('ghost'); }, 5000);
              return;
            }
            armed = null; clearTimeout(armTimer);
            const r = await inv('restore', { id });
            if (!r.ok) GH.toast(T(ERR[r.error] || 'sbFail')); else GH.toast(T('sbRestored', T('sbFiles', r.files)));
            if (r.status) paint(r.status);
          };
        });
      };
      refresh();
    },
  }));
})();
