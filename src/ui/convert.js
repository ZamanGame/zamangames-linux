// CHD converter: one clean row inside Settings (advanced tab) that opens the converter in a
// dialog - pick one of the user's own disc images (ISO/CUE/GDI/BIN), convert it to CHD with the
// pinned official chdman, and add the result to the library. Advanced choice (CD vs DVD) sits
// collapsed under a details row. Never touches BIOS files; the source image is never modified.
(() => {
  const L = {
    ar: {
      title: 'تحويل الأقراص إلى CHD', hint: 'CHD صيغة بتصغّر صور الأقراص وبتشتغل ممتاز مع أغلب المشغّلات. اختار صورة قرص من عندك (ISO أو CUE أو GDI) وحوّلها بضغطة واحدة. الملف الأصلي بيفضل زي ما هو.',
      needTool: 'أداة التحويل (chdman)', needToolSteps: 'أداة التحويل الرسمية بتاعة مشروع MAME. بنزّلها من الإصدار الرسمي وبأتأكد منها قبل التركيب.',
      inst: 'نزّل أداة التحويل', instBusy: 'بنزّل الأداة…', retry: 'جرّب تاني',
      steps: { find: 'بدوّر على آخر نسخة', download: 'بنزّلها…', unpack: 'بفكّها' },
      pick: 'اختار ملف', convert: 'حوّل الملف', cancel: 'إلغاء', converting: 'بحوّل…', done: 'خلّصنا',
      addedToLib: 'الملف الجديد اتضاف للمكتبة لوحده.', notInLib: 'الملف الجديد مش جوه فولدر ألعابك، فهيظهر في المكتبة لما تحطه جواها وتعمل «شوف ألعابي».',
      outIs: 'الملف الجديد:', inSize: 'حجم الملف:',
      modeIs: { createcd: 'قرص CD', createdvd: 'قرص DVD' },
      adv: 'خيارات متقدمة', advMode: 'نوع القرص (التلقائي كويس في الغالب):', advAuto: 'تلقائي', advCd: 'CD', advDvd: 'DVD',
      err: { no_chdman: 'أداة التحويل مش مركّبة. جيبها من فوق الأول.', no_input: 'الملف مش موجود. اختاره تاني.', bad_type: 'الصيغة دي مش مدعومة. اختار ISO أو CUE أو GDI.', busy: 'في تحويل شغال دلوقتي.', cancelled: 'التحويل اتلغى.', spawn: 'مقدرتش أشغّل أداة التحويل. جرّب تاني.', chdman_failed: 'أداة التحويل فشلت مع الملف ده. ممكن يكون بايظ أو صيغته مش مظبوطة.', empty_output: 'التحويل ما طلّعش ملف. جرّب تاني.', def: 'حصلت مشكلة. جرّب تاني.' },
      biosNote: 'الأداة دي لتحويل الألعاب بس. ملفات BIOS مالهاش مكان هنا.', openRow: 'افتح',
      appTitle: 'محوّل ألعاب زمان', appDesc: 'برنامجنا الكامل للتحويل: طابور ملفات، فك أرشيفات، أغلفة ألعاب، وفحص CHD — بشاشة مخصصة لوحده.',
      appInstall: 'ثبّت المحوّل', appInstalling: 'بيتحط…', appOpen: 'افتح المحوّل', appOpened: 'اتفتح في ويندوز.',
      appSoon: 'أول إصدار من المحوّل لسه هيتنشر قريب.', appVer: 'الإصدار',
      quickTitle: 'تحويل سريع من هنا',
    },
    en: {
      title: 'Convert discs to CHD', hint: 'CHD shrinks disc images and works great with most emulators. Pick one of your own disc images (ISO, CUE or GDI) and convert it in one click. The original file stays untouched.',
      needTool: 'Conversion tool (chdman)', needToolSteps: 'The official conversion tool from the MAME project. Fetched from the official release and verified before install.',
      inst: 'Get it for me', instBusy: 'Getting it…', retry: 'Try again',
      steps: { find: 'Finding the latest version', download: 'Downloading', unpack: 'Unpacking' },
      pick: 'Pick a file', convert: 'Convert', cancel: 'Cancel', converting: 'Converting…', done: 'Done',
      addedToLib: 'The new file was added to your library automatically.', notInLib: 'The new file is not inside your games folders, so it will show up in the library once you move it there and refresh.',
      outIs: 'New file:', inSize: 'File size:',
      modeIs: { createcd: 'CD disc', createdvd: 'DVD disc' },
      adv: 'Advanced options', advMode: 'Disc type (automatic is usually right):', advAuto: 'Automatic', advCd: 'CD', advDvd: 'DVD',
      err: { no_chdman: 'The conversion tool is not installed. Get it above first.', no_input: 'The file is missing. Pick it again.', bad_type: 'That format is not supported. Pick an ISO, CUE or GDI.', busy: 'A conversion is already running.', cancelled: 'Conversion cancelled.', spawn: 'Could not start the conversion tool. Try again.', chdman_failed: 'The tool failed on this file. It may be damaged or mislabeled.', empty_output: 'The conversion produced no file. Try again.', def: 'Something went wrong. Try again.' },
      biosNote: 'This tool is for games only. BIOS files do not belong here.', openRow: 'Open',
      appTitle: 'Zaman Games Converter', appDesc: 'Our full converter app: a file queue, archive extraction, box art and CHD verification, in its own dedicated window.',
      appInstall: 'Install the Converter', appInstalling: 'Installing…', appOpen: 'Open the Converter', appOpened: 'Opened on Windows.',
      appSoon: 'The first Converter release is coming soon.', appVer: 'Version',
      quickTitle: 'Quick convert right here',
    },
  };
  const lang = () => (GH.state && GH.state.settings && GH.state.settings.lang) === 'en' ? 'en' : 'ar';
  const T = () => L[lang()];
  const fmtSize = (n) => { if (!n) return ''; const u = ['MB', 'GB']; let v = n / 1048576, i = 0; while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; } return v.toFixed(v >= 100 ? 0 : 1) + ' ' + u[i]; };

  let sel = null; // { input, size, mode, out } after a successful pick
  let modeOv = ''; // '' | 'createcd' | 'createdvd' (advanced override)
  let busy = false;

  async function chdmanInstalled() { try { const st = await GH.invoke('zg:convert-status'); return !!(st && st.chdman); } catch { return false; } }
  async function cvtAppStatus() { try { return await GH.invoke('zg:cvtapp-status'); } catch { return null; } }

  function appCardHtml(st) {
    const t = T();
    if (!st) return '';
    let action;
    if (st.pending) action = `<p class="hint">${GH.esc(t.appSoon)}</p>`;
    else if (st.installed) action = `<button class="btn" data-cvtapp-open>${GH.esc(t.appOpen)}</button><p class="needs-note cvtapp-ok hint" hidden></p>`;
    else action = `<button class="btn" data-cvtapp-install>${GH.esc(t.appInstall)}</button>
      <div class="needs-prog cvtapp-prog" hidden><div class="needs-bar"><i></i></div><p class="needs-pl"></p></div><p class="needs-err cvtapp-err" hidden></p>`;
    return `<div class="needs-inst cvt-app"><h3>${GH.esc(t.appTitle)}${st.version ? ` <span class="hint">${GH.esc(t.appVer)} ${GH.esc(st.version)}</span>` : ''}</h3>
      <p class="hint">${GH.esc(t.appDesc)}</p>${action}</div>`;
  }

  function cardHtml(hasTool, appSt) {
    const t = T();
    const appCard = appCardHtml(appSt);
    if (!hasTool) return `${appCard}<div class="needs-inst cnv-tool"><h3>${GH.esc(t.needTool)}</h3><p class="hint">${GH.esc(t.needToolSteps)}</p>
      <button class="btn" data-cnv-install>${GH.esc(t.inst)}</button>
      <div class="needs-prog cnv-prog" hidden><div class="needs-bar"><i></i></div><p class="needs-pl"></p></div><p class="needs-err cnv-err" hidden></p></div>`;
    const file = sel ? `<div class="cnv-file">
        <p><strong>${GH.esc(sel.input.split(/[\\/]/).pop())}</strong></p>
        <p class="hint">${GH.esc(t.inSize)} ${GH.esc(fmtSize(sel.size))} · ${GH.esc((t.modeIs[effMode()] || t.modeIs.createcd))}</p>
        <p class="hint">${GH.esc(t.outIs)} ${GH.esc(sel.out || '')}</p></div>` : '';
    return `${appCard}<div class="cnv-main">
      <h3 style="margin-top:0">${GH.esc(t.quickTitle)}</h3>
      ${file}
      <div class="cnv-btns">
        <button class="btn ghost" data-cnv-pick ${busy ? 'disabled' : ''}>${GH.esc(t.pick)}</button>
        <button class="btn" data-cnv-go ${!sel || busy ? 'disabled' : ''}>${GH.esc(busy ? t.converting : t.convert)}</button>
        <button class="btn ghost sm" data-cnv-cancel ${busy ? '' : 'hidden'}>${GH.esc(t.cancel)}</button>
      </div>
      <div class="needs-prog cnv-prog" ${busy ? '' : 'hidden'}><div class="needs-bar"><i style="width:0%"></i></div><p class="needs-pl"></p></div>
      <p class="needs-err cnv-err" hidden></p><p class="needs-note cnv-ok" hidden></p>
      <details class="adv"><summary>${GH.esc(t.adv)}</summary>
        <p class="hint">${GH.esc(t.advMode)}</p>
        <label class="cnv-r"><input type="radio" name="cnv-mode" value="" ${modeOv === '' ? 'checked' : ''}> ${GH.esc(t.advAuto)}</label>
        <label class="cnv-r"><input type="radio" name="cnv-mode" value="createcd" ${modeOv === 'createcd' ? 'checked' : ''}> ${GH.esc(t.advCd)}</label>
        <label class="cnv-r"><input type="radio" name="cnv-mode" value="createdvd" ${modeOv === 'createdvd' ? 'checked' : ''}> ${GH.esc(t.advDvd)}</label>
      </details>
      <p class="hint">${GH.esc(t.biosNote)}</p></div>`;
  }

  const effMode = () => modeOv || (sel && sel.mode) || 'createcd';

  function wire(root, rerun) {
    const t = T();
    const inst = root.querySelector('[data-cnv-install]');
    if (inst) inst.onclick = async () => {
      const box = inst.closest('.cnv-tool'), prog = box.querySelector('.cnv-prog'), bar = prog.querySelector('.needs-bar i'), pl = prog.querySelector('.needs-pl'), err = box.querySelector('.cnv-err');
      inst.disabled = true; inst.textContent = t.instBusy; err.hidden = true; prog.hidden = false;
      const timer = setInterval(async () => {
        try { const st = await GH.invoke('zg:emu-status', 'chdman'); bar.style.width = (st.pct || 0) + '%'; pl.textContent = (t.steps[st.step] || '') + (st.step === 'download' ? ' ' + (st.pct || 0) + '%' : ''); } catch { /* poll */ }
      }, 400);
      let r; try { r = await GH.invoke('zg:emu-install', 'chdman'); } catch { r = { ok: false }; }
      clearInterval(timer);
      if (r && r.ok) { await rerun(); return; }
      inst.disabled = false; inst.textContent = t.retry; prog.hidden = true;
      err.textContent = t.err.def; err.hidden = false;
    };
    const appInst = root.querySelector('[data-cvtapp-install]');
    if (appInst) appInst.onclick = async () => {
      const box = appInst.closest('.cvt-app'), prog = box.querySelector('.cvtapp-prog'), bar = prog.querySelector('.needs-bar i'), pl = prog.querySelector('.needs-pl'), err = box.querySelector('.cvtapp-err');
      appInst.disabled = true; appInst.textContent = t.appInstalling; err.hidden = true; prog.hidden = false;
      const timer = setInterval(async () => {
        try { const st = await GH.invoke('zg:emu-status', 'zamanconverter'); bar.style.width = (st.pct || 0) + '%'; pl.textContent = (t.steps[st.step] || '') + (st.step === 'download' ? ' ' + (st.pct || 0) + '%' : ''); } catch { /* poll */ }
      }, 400);
      let r; try { r = await GH.invoke('zg:emu-install', 'zamanconverter'); } catch { r = { ok: false }; }
      clearInterval(timer);
      if (r && r.ok) { await rerun(); return; }
      appInst.disabled = false; appInst.textContent = t.retry; prog.hidden = true;
      err.textContent = t.err.def; err.hidden = false;
    };
    const appOpen = root.querySelector('[data-cvtapp-open]');
    if (appOpen) appOpen.onclick = async () => {
      let r; try { r = await GH.invoke('zg:cvtapp-launch'); } catch { r = { ok: false }; }
      const ok = root.querySelector('.cvtapp-ok');
      if (ok && r && r.ok) { ok.textContent = t.appOpened; ok.hidden = false; }
    };
    const pick = root.querySelector('[data-cnv-pick]');
    if (pick) pick.onclick = async () => {
      let r; try { r = await GH.invoke('zg:convert-pick'); } catch { r = { ok: false }; }
      if (r && r.ok) { sel = { input: r.input, size: r.size, mode: r.mode, out: r.out }; await rerun(); }
    };
    root.querySelectorAll('input[name="cnv-mode"]').forEach((rb) => { rb.onchange = () => { modeOv = rb.value; }; });
    const go = root.querySelector('[data-cnv-go]');
    if (go) go.onclick = async () => {
      if (!sel) return;
      busy = true; await rerun();
      const bar = root.querySelector('.cnv-prog .needs-bar i');
      const err = root.querySelector('.cnv-err'), ok = root.querySelector('.cnv-ok');
      let r; try { r = await GH.invoke('zg:convert-start', { input: sel.input, mode: modeOv || undefined }); } catch { r = { ok: false, error: 'def' }; }
      busy = false;
      if (r && r.ok) { sel = { input: sel.input, size: sel.size, mode: effMode(), out: r.out }; await rerun(); const ok2 = root.querySelector('.cnv-ok'); if (ok2) { ok2.textContent = t.done + '. ' + (r.rescanned ? t.addedToLib : t.notInLib); ok2.hidden = false; const o = root.querySelector('.cnv-file'); if (o) { const p = document.createElement('p'); p.className = 'hint'; p.textContent = t.outIs + ' ' + r.out; o.appendChild(p); } } try { await GH.refresh(); } catch { /* optional */ } return; }
      await rerun();
      const err2 = root.querySelector('.cnv-err'); if (err2) { err2.textContent = (t.err[r && r.error] || t.err.def) + (r && r.reason ? ' (' + r.reason + ')' : ''); err2.hidden = false; }
    };
    const cancel = root.querySelector('[data-cnv-cancel]');
    if (cancel) cancel.onclick = () => { GH.invoke('zg:convert-cancel').catch(() => {}); };
    if (window.api && window.api.on && !wire._sub) {
      wire._sub = true;
      window.api.on('zg:convert-progress', (o) => {
        const bar = document.querySelector('.cnv-prog .needs-bar i'); if (bar && o && typeof o.pct === 'number') bar.style.width = o.pct + '%';
      });
    }
  }

  function openDialog() {
    const t = T();
    const dlg = GH.dialog.open({
      title: t.title, size: 'lg', cls: 'zcnv-dlg',
      body: `<div class="zg-needs zg-convert"><p class="hint">${GH.esc(t.hint)}</p><div data-cnv-body>…</div></div>`,
      onClose: () => { sel = null; modeOv = ''; try { GH.invoke('zg:convert-cancel'); } catch { /* not running */ } },
    });
    const body = dlg.el.querySelector('[data-cnv-body]');
    const run = async () => { if (!dlg.el.isConnected) return; body.innerHTML = cardHtml(await chdmanInstalled(), await cvtAppStatus()); wire(body, run); };
    run();
  }

  GH.registerSettingsSection('advanced', () => ({
    html: `<div class="frow cnv-row"><div class="lbl">${GH.esc(T().title)}</div><button type="button" class="btn ghost sm" data-cnv-open>${GH.esc(T().openRow)}</button></div>`,
    bind(root) { const b = root.querySelector('[data-cnv-open]'); if (b) b.onclick = openDialog; },
  }));
})();
