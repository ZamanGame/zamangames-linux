// Declutter screenshots: home (sidebar) + settings, post-cleanup UI.
const fs = require('fs'), path = require('path');
const OUT = process.env.C1_SHOTS || '/tmp/dc-shots';
module.exports = async (win, app) => {
  fs.mkdirSync(OUT, { recursive: true });
  const wc = win.webContents; const sleep = ms => new Promise(r => setTimeout(r, ms));
  const js = c => wc.executeJavaScript(c);
  const shot = async (n) => { await sleep(500); const img = await wc.capturePage(); fs.writeFileSync(path.join(OUT, n + '.png'), img.toPNG()); };
  try {
    await sleep(2200);
    await js('window.PadSetup && PadSetup.isOpen() && PadSetup.close(true)'); await sleep(300);
    await shot('dc-home-sidebar');
    await js(`[...document.querySelectorAll('.navbtn')].find(b=>b.dataset.view==='library')?.click()`);
    await sleep(800);
    await shot('dc-library');
    await js(`[...document.querySelectorAll('.navbtn')].find(b=>b.dataset.view==='home')?.click()`);
    await sleep(700);
    await js(`(() => { const gs = (window.GH && GH.state && GH.state.games) || []; const g = gs.find(x=>x.system==='ps1') || gs[0]; if (g) GH.openModal(g.id); })()`);
    await sleep(1000);
    await js(`document.querySelector('.zg-gfx-game')?.scrollIntoView({block:'center'}) || ((document.querySelector('.ds-layer .ds-body')||document.documentElement).scrollTop = 99999)`);
    await sleep(400);
    await shot('dc-game-detail');
    await js(`document.querySelector('#btnSettings').click()`);
    await sleep(900);
    await shot('dc-settings');
    console.log('SHOTS DONE', fs.readdirSync(OUT).join(','));
  } catch (e) { console.log('HOOK ERR', e && e.message); }
  app.quit();
};
