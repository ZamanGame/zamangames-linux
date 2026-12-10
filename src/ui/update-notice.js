// Update notifier + one-click updater. The read-only version check runs quietly
// (at most every 12h, silent when offline). Everything after that is the user's
// explicit choice: a click opens a plain consent dialog, only then does the app
// download the Setup zip from the public releases page; the exe's SHA-256 must
// match the published sidecar or it is deleted; and the install itself waits
// for a second explicit confirmation. "Later" dismisses that version only.
if (typeof window !== 'undefined' && window.GH) (() => {
  const GH = window.GH;

  Object.assign(I18N.ar, {
    upNew: 'فيه نسخة أحدث من ألعاب زمان:',
    upGet: 'حمّلها من الموقع',
    upDl: 'حمّلها هنا',
    upLater: 'بعدين',
    upDlTitle: 'تحميل التحديث',
    upDlBody: 'هنحمّل ملف التثبيت من صفحة إصدارات ألعاب زمان على GitHub. مفيش أي بيانات بتتبعت من جهازك. بعد التحميل بنتأكد إن الملف سليم عن طريق البصمة، وبعدين بنسألك تاني قبل التثبيت.',
    upDlSize: (mb) => `حجم التحميل: ${num(mb)} ميجا`,
    upDlGo: 'حمّل',
    upCancel: 'إلغاء',
    upBusyDl: 'بيحمّل التحديث…',
    upBusyVerify: 'بيتأكد من البصمة…',
    upReadyTitle: 'التحديث جاهز',
    upReadyBody: 'التحديث اتحمّل واتأكدنا إنه سليم. لو ثبّت دلوقتي، التطبيق هيتقفل والتثبيت هيكمّل لوحده، ومن غير ما تفقد أي حاجة من ألعابك أو إعداداتك.',
    upInstall: 'ثبّت دلوقتي',
    upErr: 'التحميل ما كملش. جرّب تاني أو حمّلها من الموقع.',
    upErrNet: 'التحميل ما كملش بسبب النت. اتأكد من الاتصال وجرّب تاني.',
    upErrNoAssets: 'النسخة دي مش بتقدر تتحدّث لوحدها. حمّل آخر نسخة من موقع ألعاب زمان مرة واحدة وفكّها مكان القديمة، وبعدها التحديث التلقائي هيشتغل.',
    upErrReason: 'السبب', upErrManual: 'حمّل من الموقع',
    upErrVerify: 'ملف التحديث وصل غلط والتحقق رفضه، فاتمسح. حمّل النسخة من الموقع بدل كده.',
    upWinOnly: 'التثبيت من جوّه التطبيق شغال على ويندوز بس.',
    upErrDisk: 'مفيش مساحة كفاية على الهارد للتحديث (محتاج حوالي 1 جيجا فاضي). فضّي مساحة وجرّب تاني.',
    upErrPerm: 'الويندوز أو برنامج الحماية منع الكتابة. جرّب تقفل برامج الحماية لحظة، أو شغّل التطبيق من فولدر مش جوه Program Files.',
    upErrBroken: 'ملف التحديث وصل ناقص أو بايظ. حمّل النسخة من الموقع بدل كده.',
    upErrSpawn: 'ما قدرناش نبدأ التثبيت. اقفل التطبيق وافتحه تاني وجرّب، أو حمّل النسخة من الموقع.',
    upRolled: 'آخر تحديث ما اشتغلش: النسخة اللي شغالة دلوقتي هي القديمة. السبب في اللوج، وتقدر تحمّل النسخة الجديدة من الموقع.',
  });
  Object.assign(I18N.en, {
    upNew: 'A newer version of Zaman Games is out:',
    upGet: 'Get it from the site',
    upDl: 'Download it here',
    upLater: 'Later',
    upDlTitle: 'Download the update',
    upDlBody: 'We will download the installer from the Zaman Games releases page on GitHub. Nothing is sent from your device. After the download we verify the file checksum, then we ask you again before installing.',
    upDlSize: (mb) => `Download size: ${mb} MB`,
    upDlGo: 'Download',
    upCancel: 'Cancel',
    upBusyDl: 'Downloading the update…',
    upBusyVerify: 'Verifying the checksum…',
    upReadyTitle: 'Update ready',
    upReadyBody: 'The update downloaded and its checksum matches. If you install now, the app closes and the installer finishes on its own, keeping your games and settings.',
    upInstall: 'Install now',
    upErr: 'The download did not finish. Try again or get it from the site.',
    upErrNet: 'The download did not finish because of the connection. Check your internet and try again.',
    upErrNoAssets: 'This build cannot update itself. Download the latest version once from the Zaman Games site and unzip it over the old one; after that, auto-update works.',
    upErrReason: 'Reason', upErrManual: 'Download from the site',
    upErrDisk: 'Not enough free disk space for the update (about 1 GB needed).',
    upErrPerm: 'Windows or your antivirus blocked writing. Try running from a folder outside Program Files.',
    upErrBroken: 'The update file arrived incomplete or damaged. Download it from the site instead.',
    upErrSpawn: 'Could not start the install. Restart the app and try again, or download from the site.',
    upRolled: 'The last update did not take: the version running now is the old one. The reason is in the log, and you can download the new build from the site.',
    upErrVerify: 'The update file arrived damaged and failed verification, so it was deleted. Get the release from the site instead.',
    upWinOnly: 'In-app install works on Windows only.',
  });

  const LS = 'zg.update.dismissed';
  let info = null;
  let dl = { state: 'idle', pct: 0 };

  const dismissed = () => { try { return localStorage.getItem(LS); } catch { return null; } };
  const T = (k) => I18N[(GH.state && GH.state.settings.lang) || 'ar'][k];
  const num = (n) => window.ZGUx.numAr(n, ((GH.state || {}).settings || {}).lang);

  function paint() {
    const old = document.getElementById('updBanner');
    if (old) old.remove();
    if (!info || !info.update || dismissed() === info.latest || (GH.state && GH.state.settings && GH.state.settings.updateAlert === false)) return;
    if (GH.dialog.count() > 0) return; // never cover an open dialog; the next render paints it
    const bar = document.createElement('div');
    bar.id = 'updBanner';
    bar.className = 'upd-banner';
    const busy = dl.state === 'downloading' || dl.state === 'verifying';
    bar.innerHTML = busy
      ? `<span class="upd-text">${GH.esc(dl.state === 'downloading' ? T('upBusyDl') : T('upBusyVerify'))} <bdi dir="ltr">${num(dl.pct)}%</bdi></span>
        <button class="btn ghost sm" id="updCancel">${GH.esc(T('upCancel'))}</button>`
      : `<span class="upd-text">${GH.esc(T('upNew'))} <bdi dir="ltr">${GH.esc(info.latest)}</bdi></span>
        <button class="btn sm" id="updDl">${GH.esc(T('upDl'))}</button>
        <button class="btn ghost sm" id="updGet">${GH.esc(T('upGet'))}</button>
        <button class="btn ghost sm" id="updLater">${GH.esc(T('upLater'))}</button>`;
    document.body.appendChild(bar);
    const q = (s) => bar.querySelector(s);
    if (busy) {
      q('#updCancel').onclick = () => window.api.invoke('update:dl:cancel');
    } else {
      q('#updDl').onclick = showConsent;
      q('#updGet').onclick = () => window.api.invoke('update:open');
      q('#updLater').onclick = () => { try { localStorage.setItem(LS, info.latest); } catch {} bar.remove(); };
    }
  }

  // Explicit click -> plain-language consent -> only then any download.
  function showConsent() {
    GH.dialog.open({
      title: T('upDlTitle'),
      size: 'md',
      body: `<p class="upd-consent">${GH.esc(T('upDlBody'))}</p>${info && info.zipSize ? `<p class="upd-consent upd-size">${GH.esc(T('upDlSize')(Math.round(info.zipSize / 1048576)))}</p>` : ''}`,
      actions: [
        {
          id: 'go', label: T('upDlGo'), primary: true, onClick: async () => {
            const r = await window.api.invoke('update:dl:start');
            if (r && !r.ok && r.error === 'busy') return false; // already running; keep dialog out of the way
            return true;
          },
        },
        { id: 'cancel', label: T('upCancel'), variant: 'ghost' },
      ],
    });
  }

  function showReady(version) {
    GH.dialog.open({
      title: T('upReadyTitle'),
      size: 'md',
      body: `<p class="upd-consent">${GH.esc(T('upReadyBody'))} <bdi dir="ltr">${GH.esc(version)}</bdi></p>`,
      actions: [
        {
          id: 'install', label: T('upInstall'), primary: true, onClick: async () => {
            const r = await window.api.invoke('update:dl:install');
            if (r && !r.ok && r.error === 'windows_only') { GH.toast(T('upWinOnly')); return true; }
            return true;
          },
        },
        { id: 'later', label: T('upLater'), variant: 'ghost' },
      ],
    });
  }

  if (window.api && window.api.on) window.api.on('update:dl-progress', (o) => {
    dl = { state: o.state, pct: o.pct || 0 };
    if (o.state === 'ready') { paint(); showReady(o.version || (info && info.latest) || ''); return; }
    if (o.state === 'error') {
      paint();
      // Say what to do, per failure: connection vs missing release asset vs failed verification.
      const code = String(o.error || '');
      const key = code === 'no_assets' ? 'upErrNoAssets'
        : (code === 'hash_mismatch' || code === 'hash_sources_disagree' || code === 'bad_sidecar') ? 'upErrVerify'
        : /ENOSPC/.test(code) ? 'upErrDisk'
        : /EPERM|EACCES|EBUSY|EROFS/.test(code) ? 'upErrPerm'
        : (code.startsWith('http_') || code === 'too_many_redirects' || code === 'blocked_host' || code === 'incomplete' || /ECONN|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|fetch failed|terminated|aborted|reset/i.test(code)) ? 'upErrNet'
        : (code === 'no_exe' || code === 'too_big' || /zip|corrupt|invalid|end of central/i.test(code)) ? 'upErrBroken'
        : (code === 'spawn_failed') ? 'upErrSpawn'
        : 'upErr';
      // Say exactly why (the code), and always offer the manual download.
      GH.dialog.open({
        title: T('upDlTitle'), size: 'md',
        body: `<p class="upd-consent">${GH.esc(T(key))}</p><p class="upd-consent">${GH.esc(T('upErrReason'))}: <bdi dir="ltr">${GH.esc(code || 'unknown')}</bdi></p>`,
        actions: [
          { id: 'manual', label: T('upErrManual'), primary: true, onClick: async () => { try { await window.api.invoke('update:open'); } catch { /* none */ } return true; } },
          { id: 'close', label: T('upLater'), variant: 'ghost' },
        ],
      });
      return;
    }
    paint();
  });

  async function refresh() {
    try {
      const r = await window.api.invoke('update:check');
      info = r && r.ok && r.update ? r : null;
    } catch { info = null; }
    paint();
  }

  GH.onRender(paint);
  setTimeout(refresh, 8000); // after startup settles; offline fails silent

  // Post-update verification (main/update-verify.js): say it once when the build that is running is not
  // the one the last verified download was for. The log has the exact reason.
  setTimeout(async () => {
    try {
      const v = await window.api.invoke('update:verify');
      if (v && v.rolledBack) GH.toast(T('upRolled'));
    } catch { /* nothing to say */ }
  }, 9000);

  // QA hooks: paint the real banner from a fake check / progress result.
  GH.updateNotice = {
    preview: (r) => { info = r; paint(); },
    progress: (o) => { dl = { state: o.state, pct: o.pct || 0 }; paint(); if (o.state === 'ready') showReady(o.version || '9.9.9'); },
  };
})();
