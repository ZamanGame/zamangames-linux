// Screenshot hook for TV mode (1080p and 4K). No Electron: real index.html in Chrome with a mocked api.
// Run: npm i --no-save puppeteer-core && TV_SHOTS=/tmp/tv-shots node tests/tv-shots.js
const fs = require('fs'), path = require('path');
const H = require('./tv-harness');
const OUT = process.env.TV_SHOTS || '/tmp/tv-shots';
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const only = process.env.TV_ONLY; for (const [tag, w, h] of [['1080p', 1920, 1080], ['4k', 3840, 2160]].filter(t => !only || t[0] === only)) {
    for (const lang of ['en', 'ar']) {
      const x = await H.launch({ w, h, lang });
      const S = async (n) => { console.log(tag, lang, n); await x.shot(path.join(OUT, `tv-${tag}-${lang}-${n}.png`)); };
      await x.ev(() => document.getElementById('btnBp').click()); await x.sleep(800);
      await x.pad(13); await x.pad(13); await S('1-shelves');
      await x.pad(5); await S('2-page-jump');
      await x.pad(12); await x.pad(12); await x.pad(12); await x.pad(12); await S('3-header-focus');
      await x.pad(15); await S('4-needs-button');
      await x.pad(13); await x.pad(8); await x.sleep(300); await S('5-keyboard');
      await x.pad(1); await x.pad(1);
      await x.ev(() => { GH.dialog.confirm({ title: GH.state.settings.lang === 'ar' ? 'تمام؟' : 'Sure?', message: GH.state.settings.lang === 'ar' ? 'تحب أكمّل؟' : 'Want me to go on?' }); }); await x.sleep(400); await S('6-dialog');
      await x.pad(1); await x.sleep(300);
      await x.ev((id) => GH.input.inject({ id, buttons: [10] }), '8BitDo Pro 2 (STANDARD GAMEPAD Vendor: 2dc8 Product: 6003)'); await x.sleep(400); await S('7-generic-hints');
      await x.ev(() => GH.input.inject(null));
      if (lang === 'en') { await x.ev(() => { if (document.body.classList.contains('bp')) document.getElementById('btnBp').click(); }); await x.sleep(500); await x.ev(() => GH.go('needs')); await x.sleep(700); await x.ev(() => document.querySelector('#content button')?.focus()); await S('8-needs-page'); }
      await x.close();
    }
  }
})();
