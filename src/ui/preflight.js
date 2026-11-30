// OWNER: G2 — pre-launch check dialog. Loaded after app.js; uses only window.GH.
// Shows a blocking dialog with every problem (in the current language, each with a fix hint)
// before a game launches, and launches only when the check comes back clean.
// The integrator routes Play through GH.preflight.launch(gameId) (see docs/archive/G2-PREFLIGHT.md).
// Dialog chrome (overlay/backdrop) moves to the shared GH.dialog component when it lands;
// show()/showFailure() only build content + buttons, one accent button per screen.
(() => {
  Object.assign(I18N.ar, {
    g2Title: 'فحص قبل التشغيل',
    g2Intro: 'في حاجات لازم تتظبط قبل ما اللعبة تشتغل:',
    g2Fix: 'الحل',
    g2Settings: 'افتح الإعدادات',
    g2Cancel: 'إلغاء',
    g2Recheck: 'جرّب تاني',
    g2EmuFix: 'ثبّت {name}',
    g2EmuFail: 'التثبيت ماتمّش. جرّب تاني.',
    g2FailTitle: 'اللعبة ماشتغلتش',
    g2FailText: 'الفحص كان تمام بس المشغّل قفل بمشكلة. جرّب تاني، ولو فضلت كده انسخ اللوج وابعته لنا.',
    g2Copy: 'انسخ اللوج',
    g2Copied: 'اتنسخ',
    g2Retry: 'جرّب تاني',
    g2Close: 'اقفل',
    g2BiosFix: 'ركّب من فولدر BIOS وشغّل',
    g2FwFix: 'تثبيت فيرموير PS3',
    g2FwTitle: 'تثبيت فيرموير PS3',
    g2FwS1: 'ننزّل الفيرموير من سوني', g2FwS2: 'نتأكد إن الملف سليم', g2FwS3: 'نثبّته جوه المشغّل', g2FwS4: 'خلص',
    g2FwT_wait: 'بنجهّز تنزيل الفيرموير الرسمي من سوني...', g2FwT_download: 'بننزّل فيرموير PS3 الرسمي من سوني. سيب الشاشة مفتوحة.', g2FwE_changed: 'ملف سوني اتغيّر. دوس «اختار الفيرموير» لو نازّله عندك.', g2FwE_moved: 'ملف سوني مش موجود دلوقتي. دوس «اختار الفيرموير» لو نازّله عندك.', g2FwE_network: 'النت قطع أثناء التنزيل. جرّب تاني.', g2FwE_http: 'سيرفر سوني مارضيش يبعت الملف. جرّب بعد شوية.',
    g2FwT_check: 'وصل الملف. بنتأكد إنه فيرموير PS3 سليم...',
    g2FwT_install: 'بنثبّت الفيرموير جوه المشغّل. ممكن ياخد كام دقيقة، سيب الشاشة مفتوحة.',
    g2FwT_done: 'الفيرموير اتثبّت. بنشغّل اللعبة.',
    g2FwT_error: 'الفيرموير ماتثبتش.',
    g2FwE_too_small: 'الملف ده صغير ومش فيرموير كامل. نزّله تاني من صفحة سوني.',
    g2FwE_bad_header: 'الملف ده مش فيرموير PS3. نزّل PS3UPDAT.PUP من صفحة سوني.',
    g2FwE_not_pup: 'لازم الملف يكون PS3UPDAT.PUP.',
    g2FwE_timeout: 'الملف ماوصلش في الوقت المناسب. دوس «افتح صفحة سوني» وجرّب تاني.',
    g2FwE_other: 'حصلت مشكلة وإحنا بنثبّت. جرّب تاني.',
    g2FwOpen: 'افتح صفحة سوني', g2FwPick: 'اختار الفيرموير',
    g2FwWait: 'فتحت صفحة سوني الرسمية في المتصفح. نزّل تحديث النظام، وأول ما الملف يوصل فولدر Downloads هثبّته وأشغّل اللعبة على طول من غير أي خطوة تانية.',
    g2FwFail: 'الفيرموير ماتثبتش. جرّب تاني.',
    g2FwNoOpen: 'ماقدرتش أفتح المتصفح. افتح الصفحة دي بنفسك ونزّل التحديث، وأنا مستني الملف في Downloads: {url}',
    g2BiosOpen: 'افتح فولدر BIOS',
    g2BiosHint: 'حط ملفات BIOS بتاعتك في الفولدر ده (بأي ترتيب) واضغط الزرار: البرنامج هيعرفها ويركّبها ويشغّل اللعبة.',
    g2CoreFix: 'ركّب الكور وشغّل',
    g2CoreFail: 'الكور مركّبش. جرّب تاني، أو نزّله من RetroArch نفسه.',
    g2DlTitle: 'بنجهّز اللعبة',
    g2DlLine: 'بنزّل المشغّل {name}... {pct}%',
    g2DlUnpack: 'بنفك ضغط {name}...',
    g2DlCancel: 'إلغاء',
    g2DlFail: 'التحميل ما تمّش. جرّب تاني.',
    g2CoreDlLine: 'بنزّل الكور {name}... {pct}%',
    g2CoreDlFail: 'الكور مانزّلش. جرّب تاني.',
    g2CoreAv: 'الكور اتمسح بعد ما اتركّب. غالبًا برنامج الحماية (Windows Defender) شالُه. استثنِ فولدر ألعاب زمان من الحماية وجرّب تاني.',
    g2CoreDisk: 'مفيش مساحة كفاية على الهارد. فضّي مساحة وجرّب تاني.',
    g2CorePerm: 'الويندوز منع الكتابة في فولدر الكورات. جرّب تشغّل التطبيق من D: أو من فولدر مش جوه Program Files.',
    g2CoreWhy: 'سبب الفشل:',
    g2CoreOffline: 'مفيش نت أو النت واقف. اتأكد من الاتصال وجرّب تاني.',
    g2CoreHttp: 'موقع تحميل الكورات (libretro) مش بيرد دلوقتي. استنى شوية وجرّب تاني.',
    g2CoreHash: 'الملف اللي نزل مش مطابق للأصلي (ناقص أو اتبدّل في السكة)، فمارضيناش نركّبه. جرّب تاني، ولو اتكرر يبقى برنامج الحماية أو النت بيعدّل الملف.',
    g2CoreSteps: 'لو برنامج الحماية هو السبب: فك حظر الـ zip (كليك يمين، خصائص، Unblock)، أو انقل الفولدر لـ D:\\ZamanGames، أو استثنيه من Windows Defender.',
    g2CoreRetry: 'جرّب تاني', g2CoreCopyCmd: 'انسخ أمر الاستثناء', g2CoreCopied: 'اتنسخ. افتح PowerShell كأدمن والصقه.', g2CoreSave: 'احفظ التقرير',
    g2Ps3First: 'أول تشغيل لأي لعبة PS3 بياخد كام دقيقة تجهيز (مرة واحدة بس لكل لعبة). وصّل الشاحن وسيبه يخلّص، ومن المرة الجاية هتفتح على طول.',
    g2Ps3Rpcn: 'الأونلاين بيشتغل عن طريق RPCN (مجاني) ولسه تجريبي عندنا — مجربناهوش على جهاز حقيقي، فمش متأكدين إنه هيوصل. لو حابب تجرب: اعمل حساب RPCN مجاني مرة واحدة من تطبيق RPCS3 العادي (RPCN > Account > Create Account) وانسخ ملف rpcn.yml في فولدر system/rpcs3/config جوّه RetroArch.',
  });
  Object.assign(I18N.en, {
    g2Title: 'Pre-launch check',
    g2Intro: 'Fix these problems before the game can start:',
    g2Fix: 'Fix',
    g2Settings: 'Open settings',
    g2Cancel: 'Cancel',
    g2CoreOffline: 'No internet connection. Check it and try again.',
    g2CoreHttp: 'The libretro core download server is not answering right now. Wait a bit and try again.',
    g2CoreHash: 'The downloaded file did not match the original, so it was not installed. Try again; if it repeats, antivirus or the network is altering the file.',
    g2CoreSteps: 'If antivirus is the cause: unblock the zip (right click, Properties, Unblock), move the folder to D:\\ZamanGames, or exclude it in Windows Defender.',
    g2CoreRetry: 'Try again', g2CoreCopyCmd: 'Copy exclusion command', g2CoreCopied: 'Copied. Open PowerShell as admin and paste it.', g2CoreSave: 'Save report',
    g2Recheck: 'Try again',
    g2EmuFix: 'Install {name}',
    g2EmuFail: 'The install did not finish. Try again.',
    g2FailTitle: 'The game did not start',
    g2FailText: 'The check passed but the emulator reported a failure. Try again; if it keeps happening, copy the log and send it to us.',
    g2Copy: 'Copy log',
    g2Copied: 'Copied',
    g2Retry: 'Try again',
    g2Close: 'Close',
    g2BiosFix: 'Install from the BIOS folder and play',
    g2FwFix: 'Install PS3 firmware',
    g2FwTitle: 'Install PS3 firmware',
    g2FwS1: 'Download the firmware from Sony', g2FwS2: 'Check the file', g2FwS3: 'Install it into the emulator', g2FwS4: 'Done',
    g2FwT_wait: 'Getting ready to download the official firmware from Sony...', g2FwT_download: 'Downloading the official PS3 firmware from Sony. Keep this window open.', g2FwE_changed: 'Sony\'s file has changed. Press "Choose firmware" if you have it.', g2FwE_moved: 'Sony\'s file is not available right now. Press "Choose firmware" if you have it.', g2FwE_network: 'The connection dropped while downloading. Try again.', g2FwE_http: 'Sony\'s server refused the download. Try again later.',
    g2FwT_check: 'The file arrived. Checking it is a valid PS3 firmware...',
    g2FwT_install: 'Installing the firmware into the emulator. It can take a few minutes, keep this window open.',
    g2FwT_done: 'Firmware installed. Starting the game.',
    g2FwT_error: 'The firmware was not installed.',
    g2FwE_too_small: 'That file is too small to be the full firmware. Download it again from Sony.',
    g2FwE_bad_header: 'That file is not PS3 firmware. Download PS3UPDAT.PUP from Sony.',
    g2FwE_not_pup: 'The file must be PS3UPDAT.PUP.',
    g2FwE_timeout: 'The file did not arrive in time. Press "Open Sony page" and try again.',
    g2FwE_other: 'Something went wrong while installing. Try again.',
    g2FwOpen: 'Open Sony page', g2FwPick: 'Choose firmware',
    g2FwWait: 'The official PlayStation page opened in your browser. Download the system software update; the moment it lands in Downloads the app installs it and starts the game, no other step.',
    g2FwFail: 'The firmware did not install. Try again.',
    g2FwNoOpen: 'Could not open the browser. Open this page yourself and download the update; the app is watching Downloads: {url}',
    g2BiosOpen: 'Open the BIOS folder',
    g2BiosHint: 'Drop your BIOS files into this folder (any layout) and press the button: the app recognizes, installs and starts the game.',
    g2CoreFix: 'Install the core and play',
    g2CoreFail: 'The core could not be installed. Try again, or install it from RetroArch itself.',
    g2DlTitle: 'Getting the game ready',
    g2DlLine: 'Downloading the emulator {name}... {pct}%',
    g2DlUnpack: 'Unpacking {name}...',
    g2DlCancel: 'Cancel',
    g2DlFail: 'The download did not finish. Try again.',
    g2CoreDlLine: 'Downloading the core {name}... {pct}%',
    g2CoreDlFail: 'The core could not be downloaded. Try again.',
    g2CoreAv: 'The core was deleted right after it was installed. Your antivirus (Windows Defender) most likely removed it. Exclude the Zaman Games folder from scanning and try again.',
    g2CoreDisk: 'Not enough free disk space. Free some space and try again.',
    g2CorePerm: 'Windows blocked writing to the cores folder. Run the app from D: or any folder outside Program Files.',
    g2CoreWhy: 'Reason:',
    g2Ps3First: 'The first launch of any PS3 game takes a few minutes to compile (once per game). Plug in the charger and let it finish; later launches start right away.',
    g2Ps3Rpcn: 'Online play goes through RPCN (free) and is still experimental here: we have not verified it on real hardware, so it may not connect. To try: create a free RPCN account once in standalone RPCS3 (RPCN > Account > Create Account), then copy rpcn.yml into the RetroArch system/rpcs3/config folder.',
  });

  const lang = () => (GH.state && GH.state.settings && GH.state.settings.lang) || 'en';
  const L = (p) => (p.messages && (p.messages[lang()] || p.messages.en)) || { text: p.code, fix: '' };
  let dlg = null;
  const close = () => { if (dlg) { const d = dlg; dlg = null; d.close(null); } };

  // Renders the blocking dialog. problems come from main/preflight.js via the g2:preflight channel.
  // ONE accent button per screen: the re-check action; settings and cancel stay ghost.
  function show(gameId, problems) {
    if (!GH.dialog) return;
    const items = (problems || []).map(p => {
      const l = L(p);
      return `<div class="g2-prob" data-code="${GH.esc(p.code)}">
        <div class="g2-prob-text"><i class="g2-dot"></i>${GH.esc(l.text)}</div>
        ${p.path ? `<div class="g2-prob-path" dir="ltr">${GH.esc(p.path)}</div>` : ''}
        <div class="g2-prob-fix"><b>${GH.esc(GH.t('g2Fix'))}:</b> ${GH.esc(l.fix)}</div>
      </div>`;
    }).join('');
    // Missing BIOS gets a one-click path: open the drop-in folder, or install from it and play.
    const biosProb = (problems || []).some(p => /bios/.test(String(p.code || '')));
    // A missing RetroArch core is fixable in place: one click restores the pinned dll and starts the game.
    const coreProb = (problems || []).find(p => p.fixAction === 'core_restore');
    // Missing PS3 firmware gets the same one-click path as BIOS: pick the PUP, RPCS3 installs it, play.
    const fwProb = (problems || []).some(p => p.fixAction === 'ps3fw_import');
    // A bundled emulator (v1.0.4+) repairs itself offline: one button re-seeds the bundled copy.
    const emuProb = (problems || []).find(p => p.fixAction === 'emu_restore');
    close();
    dlg = GH.dialog.open({
      title: GH.t('g2Title'), size: 'lg', cls: 'g2-dlg', dismissible: true,
      body: `<p class="ds-p g2-intro">${GH.esc(GH.t('g2Intro'))}</p><div class="g2-list">${items}</div>`
        + (biosProb ? `<p class="ds-p g2-intro">${GH.esc(GH.t('g2BiosHint'))}</p>` : ''),
      actions: fwProb ? [
        { id: 'fwfix', label: GH.t('g2FwFix'), primary: true, onClick: () => { fwDialog(gameId); return false; } },
        { id: 'cancel', label: GH.t('g2Cancel'), variant: 'ghost' },
      ] : emuProb ? [
        { id: 'emufix', label: GH.t('g2EmuFix').split('{name}').join(emuProb.name || 'RetroArch'), primary: true, onClick: async () => {
          const r = await GH.invoke('zg:emu-restore', emuProb.emuId || 'retroarch').catch(() => null);
          if (r && r.ok) { launch(gameId); return false; }
          if (GH.toast) GH.toast(GH.t('g2EmuFail'));
          return false;
        } },
        { id: 'cancel', label: GH.t('g2Cancel'), variant: 'ghost' },
      ] : coreProb ? [
        { id: 'corefix', label: GH.t('g2CoreFix'), primary: true, onClick: async () => {
          const r = await GH.restoreCoreAsk(coreProb.name).catch(() => null);
          if (r && r.declined) return false;
          if (r && r.ok) { launch(gameId); return false; }
          lastErr = (r && r.error) || 'unknown';
          whyDialog();
          show(gameId, problems); return false;
        } },
        { id: 'settings', label: GH.t('g2Settings'), variant: 'ghost', onClick: () => { GH.go('settings'); } },
        { id: 'cancel', label: GH.t('g2Cancel'), variant: 'ghost' },
      ] : biosProb ? [
        { id: 'biosfix', label: GH.t('g2BiosFix'), primary: true, onClick: async () => {
          try { await GH.invoke('zg:bios-auto-import'); } catch (e) { /* scan is best effort */ }
          launch(gameId); return false;
        } },
        { id: 'biosopen', label: GH.t('g2BiosOpen'), variant: 'ghost', onClick: async () => { try { await GH.invoke('zg:bios-open-dropdir'); } catch (e) { /* ignore */ } return false; } },
        { id: 'cancel', label: GH.t('g2Cancel'), variant: 'ghost' },
      ] : [
        { id: 'recheck', label: GH.t('g2Recheck'), primary: true, onClick: () => { launch(gameId); return false; } },
        { id: 'settings', label: GH.t('g2Settings'), variant: 'ghost', onClick: () => { GH.go('settings'); } },
        { id: 'cancel', label: GH.t('g2Cancel'), variant: 'ghost' },
      ],
      onClose: () => { dlg = null; },
    });
  }

  // Failure card: the check was clean but the emulator failed to start the game.
  // Copy log + retry. ONE accent button: retry.
  function showFailure(gameId, res) {
    if (!GH.dialog) return;
    const log = JSON.stringify(res || {}, null, 2);
    close();
    dlg = GH.dialog.open({
      title: GH.t('g2FailTitle'), size: 'lg', cls: 'g2-dlg', dismissible: true,
      body: `<div class="g2-fail">
        <div class="g2-fail-title"><i class="g2-dot"></i>${GH.esc(GH.t('g2FailTitle'))}</div>
        <div class="g2-fail-text">${GH.esc(GH.t('g2FailText'))}</div>
        <pre class="g2-fail-log" dir="ltr">${GH.esc(log)}</pre>
      </div>`,
      actions: [
        { id: 'retry', label: GH.t('g2Retry'), primary: true, onClick: () => { launch(gameId); return false; } },
        { id: 'copy', label: GH.t('g2Copy'), variant: 'ghost', onClick: async (d) => {
          try { await navigator.clipboard.writeText(log); } catch (e) { /* clipboard unavailable */ }
          d.setActions([
            { id: 'retry', label: GH.t('g2Retry'), primary: true, onClick: () => { launch(gameId); return false; } },
            { id: 'copy', label: GH.t('g2Copied'), variant: 'ghost', disabled: true, onClick: () => false },
            { id: 'close', label: GH.t('g2Close'), variant: 'ghost' },
          ]);
          return false;
        } },
        { id: 'close', label: GH.t('g2Close'), variant: 'ghost' },
      ],
      onClose: () => { dlg = null; },
    });
  }

  async function check(gameId) {
    const r = await GH.invoke('g2:preflight', gameId);
    return (r && r.ok) ? [] : ((r && r.problems) || [{ code: (r && r.error) || 'unknown_system', messages: null }]);
  }

  // Auto-install a missing emulator with a live progress dialog (cancel stops the download).
  // The user's click on Play is the consent click; the download is the app's own SHA-256-checked catalog.
  function installWithProgress(emuId, emuName) {
    return new Promise((resolve) => {
      let settled = false;
      const finish = (ok, d) => { if (settled) return; settled = true; clearInterval(iv); if (d) d.close(ok ? 'ok' : 'cancel'); resolve(ok); };
      const fill = (tpl) => tpl.split('{name}').join(emuName || '').split('{pct}').join('0');
      const d = GH.dialog.open({
        title: GH.t('g2DlTitle'), size: 'sm', cls: 'g2-dlg', dismissible: false,
        body: `<p class="ds-p g2-dl-line">${GH.esc(fill(GH.t('g2DlLine')))}</p><div class="needs-bar"><i style="width:0%"></i></div>`,
        actions: [{ id: 'cancel', label: GH.t('g2DlCancel'), variant: 'ghost', onClick: () => { GH.invoke('zg:emu-cancel', emuId).catch(() => {}); finish(false, d); } }],
        onClose: () => finish(false),
      });
      GH.invoke('zg:emu-install', emuId).then((r) => finish(!!(r && r.ok), d)).catch(() => finish(false, d));
      const iv = setInterval(async () => {
        const st = await GH.invoke('zg:emu-status', emuId).catch(() => null);
        if (!st || settled) return;
        const line = d.body.querySelector('.g2-dl-line');
        if (line) line.textContent = st.step === 'unpack' ? GH.t('g2DlUnpack').split('{name}').join(emuName || '') : GH.t('g2DlLine').split('{name}').join(emuName || '').split('{pct}').join(String(st.pct || 0));
        const bar = d.body.querySelector('.needs-bar i');
        if (bar) bar.style.width = (st.pct || 0) + '%';
      }, 500);
    });
  }

  // One-click core install with a live progress dialog when a download is needed (the shipped
  // zip path finishes so fast the dialog never appears; the buildbot fallback shows progress).
  let lastErr = '', lastKind = '';
  // Cores of any size install without asking; progress and errors are shown by the install dialog.
  GH.launchGame = (id, opts) => GH.invoke('launch', id, opts);
  GH.restoreCoreAsk = (name) => GH.invoke('zg:core-restore', name);
  const coreWhy = () => {
    const e = String(lastErr || '');
    if (e === 'removed_after_install') return GH.t('g2CoreAv');
    if (/ENOSPC/.test(e)) return GH.t('g2CoreDisk');
    if (/EPERM|EACCES|EBUSY/.test(e)) return GH.t('g2CorePerm');
    if (lastKind === 'offline') return GH.t('g2CoreOffline');
    if (lastKind === 'http') return GH.t('g2CoreHttp');
    if (lastKind === 'hash') return GH.t('g2CoreHash');
    return GH.t('g2CoreDlFail') + ' ' + GH.t('g2CoreWhy') + ' ' + (e || 'unknown');
  };
  const whyDialog = () => {
    if (GH.dialog && GH.dialog.open) GH.dialog.open({ title: GH.t('g2Title'), size: 'md', dismissible: true,
      body: `<p class="ds-p">${GH.esc(coreWhy())}</p>` + (/removed_after|av|perm|hash/.test(lastKind + lastErr) ? `<p class="ds-p">${GH.esc(GH.t('g2CoreSteps'))}</p>` : ''),
      actions: [
        { id: 'retry', label: GH.t('g2CoreRetry'), primary: true, onClick: () => { if (GH.retryCore) GH.retryCore(); } },
        { id: 'cmd', label: GH.t('g2CoreCopyCmd'), variant: 'ghost', onClick: () => {
          GH.invoke('zg:core-report', { pathOnly: true }).then((r) => {
            const dir = (r && r.dir) || '';
            const c = 'Add-MpPreference -ExclusionPath "' + dir + '"';
            try { navigator.clipboard.writeText(c); } catch { /* clipboard may be blocked */ }
            if (GH.toast) GH.toast(GH.t('g2CoreCopied'));
          }).catch(() => {});
          return false; } },
        { id: 'save', label: GH.t('g2CoreSave'), variant: 'ghost', onClick: () => { GH.invoke('zg:core-report').catch(() => {}); return false; } },
      ] });
    else if (GH.toast) GH.toast(coreWhy());
  };
  // In-app firmware dialog: 4 steps (download from Sony, check, install, done) with a bar and plain Arabic text.
  // The app never downloads the file: the browser does, the app only watches Downloads or takes a picked file.
  // RPCS3 reports no percentage while it installs, so the bar is stepwise (25 / 50 / 75 / 100) and animates in step 3.
  function fwDialog(gameId) {
    const STEPS = { wait: 1, download: 1, check: 2, install: 3, done: 4 };
    let dlPct = 0;
    const PCT = { 1: 12, 2: 40, 3: 70, 4: 100 };
    let cur = 'wait', errCode = '', busy = false, closed = false, launched = false;
    const errText = (c) => GH.t('g2FwE_' + String(c || 'other').replace(/-/g, '_')) || GH.t('g2FwE_other');
    const html = () => {
      const n = STEPS[cur] || 1; const err = cur === 'error';
      const list = [1, 2, 3, 4].map((i) => `<li class="fw-step${i < n || cur === 'done' ? ' ok' : ''}${i === n && !err ? ' now' : ''}${err && i === (STEPS[errStep] || 1) ? ' bad' : ''}"><i></i>${GH.esc(GH.t('g2FwS' + i))}</li>`).join('');
      const txt = err ? GH.t('g2FwT_error') + ' ' + errText(errCode) : (cur === 'download' ? GH.t('g2FwT_download') + ' ' + dlPct + '%' : GH.t('g2FwT_' + cur));
      const pct = err ? PCT[STEPS[errStep] || 1] : (cur === 'download' ? Math.max(4, Math.round(dlPct * 0.36)) : PCT[n]);
      return `<ol class="fw-steps">${list}</ol><p class="ds-p fw-line">${GH.esc(txt)}</p><div class="needs-bar fw-bar${cur === 'install' ? ' busy' : ''}"><i style="width:${pct}%"></i></div>`;
    };
    let errStep = 'wait';
    const d = GH.dialog.open({ title: GH.t('g2FwTitle'), size: 'md', cls: 'g2-dlg fw-dlg', dismissible: true, body: html(),
      actions: [
        { id: 'pick', label: GH.t('g2FwPick'), primary: true, onClick: () => { pick(); return false; } },
        { id: 'cancel', label: GH.t('g2Cancel'), variant: 'ghost', onClick: () => { GH.invoke('ps3fw:cancel-download').catch(() => {}); } },
      ],
      onClose: () => { closed = true; } });
    const draw = () => { try { d.setBody(html()); } catch { /* closed */ } };
    const onStep = (o) => {
      if (!o || !o.step || closed) return;
      if (o.step === 'error') { errStep = cur === 'error' ? errStep : cur; errCode = o.code || 'other'; cur = 'error'; busy = false; }
      else { cur = o.step; errCode = ''; if (o.step === 'download') dlPct = o.pct || 0; }
      draw();
      if (o.step === 'done' && !launched) { launched = true; setTimeout(() => { try { d.close('ok'); } catch { /* closed */ } close(); launch(gameId); }, 900); }
    };
    try { window.api.on('ps3fw:step', (o) => onStep(o)); } catch { /* no events: the result below still updates the dialog */ }
    GH.fwStepTest = onStep;
    const finish = (r) => {
      busy = false;
      if (r && r.ok) return onStep({ step: 'done' });
      if (r && r.code === 'canceled') return;
      onStep({ step: 'error', code: (r && r.code) || 'other' });
    };
    function start(reopen) {
      if (busy && !reopen) return;
      busy = true; cur = 'wait'; errCode = ''; draw();
      GH.invoke('ps3fw:download').then(finish).catch(() => finish({ ok: false, code: 'other' }));
    }
    function pick() { if (busy) return; GH.invoke('ps3fw:import').then(finish).catch(() => finish({ ok: false, code: 'other' })); }
    start(false);
  }
  GH.fwDialog = fwDialog;
  function coreInstallWithProgress(coreName) {
    return new Promise((resolve) => {
      let settled = false, d = null, iv = null;
      const finish = (ok) => { if (settled) return; settled = true; if (iv) clearInterval(iv); if (d) d.close(ok ? 'ok' : 'cancel'); resolve(ok); };
      const short = String(coreName || '').replace(/_libretro\.dll$/i, '');
      const invokeDone = GH.restoreCoreAsk(coreName).then((r) => { if (r && r.declined) { lastErr = 'cancelled'; return finish(false); } lastErr = (r && r.error) || 'unknown'; lastKind = (r && r.kind) || ''; finish(!!(r && r.ok)); }).catch(() => { lastErr = 'ipc_failed'; finish(false); });
      iv = setInterval(async () => {
        const st = await GH.invoke('zg:core-status', coreName).catch(() => null);
        if (!st || settled) return;
        if (st.state === 'working' && !d) {
          // Download path: open the progress dialog (cancel aborts the download).
          d = GH.dialog.open({
            title: GH.t('g2DlTitle'), size: 'sm', cls: 'g2-dlg', dismissible: false,
            body: `<p class="ds-p g2-dl-line">${GH.esc(GH.t('g2CoreDlLine').split('{name}').join(short).split('{pct}').join('0'))}</p><div class="needs-bar"><i style="width:0%"></i></div>`,
            actions: [{ id: 'cancel', label: GH.t('g2DlCancel'), variant: 'ghost', onClick: () => { GH.invoke('zg:core-cancel', coreName).catch(() => {}); } }],
            onClose: () => { if (!settled) { GH.invoke('zg:core-cancel', coreName).catch(() => {}); finish(false); } },
          });
        }
        if (d) {
          const line = d.body.querySelector('.g2-dl-line');
          if (line) line.textContent = GH.t('g2CoreDlLine').split('{name}').join(short).split('{pct}').join(String(st.pct || 0));
          const bar = d.body.querySelector('.needs-bar i');
          if (bar) bar.style.width = (st.pct || 0) + '%';
        }
      }, 400);
      return invokeDone;
    });
  }

  // Drop-in replacement for Play: checks first, launches only when clean. Returns the raw IPC result.
  async function launch(gameId, depth) {
    depth = depth || 0;
    GH.retryCore = () => { launch(gameId); };
    let r = await GH.invoke('g2:preflight', gameId);
    // Repair what the app owns before showing anything, even when other problems (firmware, BIOS) are
    // also on the list: missing cores install one-click (shipped pin first, official buildbot download
    // as fallback, both SHA-256 checked); a missing emulator auto-downloads with progress. Then the
    // check runs again and only what still needs the user reaches the dialog.
    if (r && !r.ok && depth < 3) {
      const fixes = (r.problems || []).filter(p => p.fixAction === 'core_restore' || p.fixAction === 'emulator_install');
      if (fixes.length) {
        for (const p of fixes) {
          if (p.fixAction === 'core_restore') {
            const okCore = await coreInstallWithProgress(p.name);
            if (!okCore) { show(gameId, (await GH.invoke('g2:preflight', gameId).catch(() => null))?.problems || r.problems); whyDialog(); return r; }
          } else {
            const okInst = await installWithProgress(p.emuId, p.name);
            if (!okInst) { show(gameId, (await GH.invoke('g2:preflight', gameId).catch(() => null))?.problems || r.problems); return r; }
          }
        }
        return launch(gameId, depth + 1);
      }
    }
    if (r && r.ok) {
      const res = await GH.launchGame(gameId);
      if (res && res.declined) { close(); return res; }
      if (!res || !res.ok) {
        // Firmware turned out missing at spawn time (e.g. it was removed between check and
        // launch): show the import dialog instead of the generic failure card.
        if (res && res.error === 'firmware_missing') {
          const r2 = await GH.invoke('g2:preflight', gameId).catch(() => null);
          show(gameId, (r2 && r2.problems) || [{ code: 'firmware_missing', fixAction: 'ps3fw_import', messages: null }]);
          return res;
        }
        showFailure(gameId, res);
        return res;
      }
      close();
      if (GH.dialog && GH.dialog.closeAll) GH.dialog.closeAll(); // the game window is up: the detail card must not stay open behind it
      GH.toast(GH.t('started'));
      // First-ever PS3 launch from the app: RPCS3 compiles the game's modules once (slow on
      // a laptop, every later start is fast), so say so instead of looking hung. One-time
      // hint, remembered in localStorage like the other UI flags.
      try {
        const g = ((GH.state && GH.state.games) || []).find((x) => x.id === gameId);
        if (g && g.system === 'ps3' && !window.localStorage.getItem('zgPs3FirstHint')) {
          window.localStorage.setItem('zgPs3FirstHint', '1');
          GH.toast(GH.t('g2Ps3First'));
        }
        // One-time online hint when his RPCN account file is not in place yet (main flags it).
        if (res && res.ps3OnlineHint && !window.localStorage.getItem('zgPs3RpcnHint')) {
          window.localStorage.setItem('zgPs3RpcnHint', '1');
          GH.toast(GH.t('g2Ps3Rpcn'));
        }
      } catch (e) { /* the hint is best effort */ }
      await GH.refresh();
      return res;
    }
    show(gameId, (r && r.problems) || []);
    return r;
  }

  GH.preflight = { check, launch, show, showFailure, close };
})();
