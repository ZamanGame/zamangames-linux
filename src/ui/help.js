// Help / walkthrough page (sidebar entry "مساعدة"). Plain Egyptian Arabic, no emoji, no links to anywhere that gives out BIOS or games.
(() => {
  const esc = GH.esc;
  Object.assign(I18N.ar, {
    hlpNav: 'مساعدة', hlpTitle: 'إزاي تستخدم ألعاب زمان',
    hlpIntro: 'خطوات بسيطة. ابدأ من الأولى وأنا معاك لحد ما ألعابك تظهر قدامك.',
    hlpRunH: '1. تشغيل البرنامج',
    hlpRun: ['فك ضغط الملف في أي مكان على جهازك (مثلاً على الدرايف D).', 'دوس مرتين على «ZamanGames.exe» أو على الاختصار لو ركّبت النسخة العادية.', 'أول مرة هتظهرلك شاشة ترحيب. تقدر تعديها وترجع لها من هنا في أي وقت.'],
    hlpGamesH: '2. تضيف ألعابك',
    hlpGames: ['اعمل فولدر اسمه Games، وجواه فولدر لكل جهاز، زي PS2. أو دوس «اعمل فولدرات الألعاب» وأنا أعملهم.', 'انسخ ألعابك اللي بتملكها جوه فولدر الجهاز بتاعها.', 'افتح الإعدادات، واختار فولدر الألعاب لكل جهاز.', 'دوس «حدّث المكتبة». الألعاب هتظهر لوحدها.'],
    hlpFilesH: '3. تضيف الملفات اللي الأجهزة محتاجاها',
    hlpFiles: ['بعض الأجهزة (زي بلايستيشن) محتاجة ملف BIOS. ده الملف اللي بيشغّل الجهاز القديم، ولازم تطلّعه من جهازك إنت.', 'حط الملف في فولدر مخصوص، واختاره من الإعدادات جنب اسم الجهاز.', 'هقولك «موجود» أو «مش موجود» لكل ملف. مببعتش الملفات لأي حد ومبنزّلهاش.', 'بلايستيشن 3 كمان محتاجة ملف تشغيل (فيرموير) رسمي من سوني. الشرح موجود في الإعدادات.'],
    hlpOpenWiz: 'ورّيني خطوات البداية', hlpOpenSet: 'الإعدادات', hlpScan: 'حدّث المكتبة',
    hlpMakeTree: 'اعمل فولدرات الألعاب', hlpMade: 'جهّزتهم هنا:', hlpMakeFail: 'مقدرتش أجهّزهم. اعملهم بإيدك زي الخطوات اللي فوق.',
    noGamesHelp: 'ورّيني إزاي',
  });
  Object.assign(I18N.en, {
    hlpNav: 'Help', hlpTitle: 'How to use Zaman Games', hlpIntro: 'Simple steps. Start with the first and keep going until your games show up.',
    hlpRunH: '1. Start the app',
    hlpRun: ['Unzip the file anywhere on your PC.', 'Double-click Zaman Games.exe, or the shortcut if you used the Setup version.', 'A welcome screen shows the first time. You can skip it and come back here any time.'],
    hlpGamesH: '2. Add your games',
    hlpGames: ['Make a folder called Games with one folder per system inside, like PS2.', 'Copy the games you own into the folder of their system.', 'Open Settings and choose the games folder for each system.', 'Press Refresh library. Your games appear.'],
    hlpFilesH: '3. Add the files the systems need',
    hlpFiles: ['Some systems (like PlayStation) need a BIOS file. It must come from your own console.', 'Put it in its own folder and pick that folder in Settings next to the system name.', 'The app shows Found or Missing for each file. It never uploads or downloads them.', 'PlayStation 3 also needs the official firmware file from Sony. The steps are in Settings.'],
    hlpOpenWiz: 'Open the getting started steps', hlpOpenSet: 'Open Settings', hlpScan: 'Refresh library',
    hlpMakeTree: 'Create the games folder', hlpMade: 'Created at:', hlpMakeFail: 'Could not create the folder. Make it yourself as the steps above show.',
    noGamesHelp: 'Open the guide',
  });
  const t = (k) => GH.t(k);
  const bidi = (x) => esc(x).replace(/\.?[A-Za-z][A-Za-z0-9.+\-]*(?: [A-Za-z0-9][A-Za-z0-9.+\-]*)*/g, (m) => '<bdi dir="ltr">' + m + '</bdi>');
  const list = (k) => { const a = I18N[GH.state.settings.lang === 'en' ? 'en' : 'ar'][k] || []; return `<ol class="hlp-steps">${a.map(x => `<li>${bidi(x)}</li>`).join('')}</ol>`; };
  const render = () => `<div class="hlp"><h2>${esc(t('hlpTitle'))}</h2><p class="hint">${esc(t('hlpIntro'))}</p>
    <section class="hlp-sec"><h3>${esc(t('hlpRunH'))}</h3>${list('hlpRun')}</section>
    <section class="hlp-sec"><h3>${esc(t('hlpGamesH'))}</h3>${list('hlpGames')}<div class="hlp-act"><button class="btn" data-hlp="maketree">${esc(t('hlpMakeTree'))}</button><button class="btn ghost" data-hlp="settings">${esc(t('hlpOpenSet'))}</button><button class="btn ghost" data-hlp="scan">${esc(t('hlpScan'))}</button></div><div class="hlp-msg" data-hlp-msg hidden></div></section>
    <section class="hlp-sec"><h3>${esc(t('hlpFilesH'))}</h3>${list('hlpFiles')}</section>
    <div class="hlp-act"><button class="btn ghost" data-hlp="wizard">${esc(t('hlpOpenWiz'))}</button></div></div>`;
  const bind = (root) => root.querySelectorAll('[data-hlp]').forEach(b => b.onclick = async () => {
    const a = b.dataset.hlp;
    if (a === 'settings') GH.go('settings');
    else if (a === 'wizard') GH.f3 && GH.f3.openWizard();
    else if (a === 'scan') { const s = document.getElementById('btnScan'); if (s) s.click(); }
    else if (a === 'maketree') {
      const msg = root.querySelector('[data-hlp-msg]');
      b.disabled = true;
      let r = null, err = null;
      try { r = await GH.invoke('zg:makeGamesTree', (GH.f3 && GH.f3.devices && GH.f3.devices.chosen()) || undefined); } catch (e) { err = e; }
      b.disabled = false;
      if (!msg) return;
      const path = r && (typeof r === 'string' ? r : (r.path || r.dir || r.folder));
      const failed = err || !r || (r && r.ok === false) || (r && r.error) || !path;
      msg.hidden = false;
      msg.className = 'hlp-msg ' + (failed ? 'bad' : 'ok');
      msg.innerHTML = failed
        ? esc(t('hlpMakeFail')) + (r && r.error && typeof r.error === 'string' ? ' ' + esc(r.error) : '')
        : esc(t('hlpMade')) + ' <span dir="ltr">' + esc(path) + '</span>';
    }
  });
  GH.registerView({ id: 'help', icon: '?', label: (tt) => tt('hlpNav'), render, bind });
})();
