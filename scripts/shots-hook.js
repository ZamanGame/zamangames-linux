// Test hook: drives the UI and writes screenshots. Used with GH_TEST_HOOK (dev only).
const fs = require('fs');
const out = process.env.GH_SHOTS || '/tmp/shots';
module.exports = async (win, app) => {
  fs.mkdirSync(out, { recursive: true });
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  const js = (c) => win.webContents.executeJavaScript(c);
  const shot = async (n) => { await wait(600); fs.writeFileSync(`${out}/${n}.png`, (await win.webContents.capturePage()).toPNG()); };
  await wait(1200);
  await js(`document.querySelector('[data-view=all]').click()`); await wait(300);
  // favorites
  await js(`document.querySelectorAll('[data-fav]').forEach((b,i)=>{ if([0,3,7,12].includes(i)) b.click(); })`); await wait(500);
  await shot('02-library');
  await js(`document.querySelector('[data-view=genesis]').click()`); await shot('03-genesis');
  await js(`document.querySelector('.card').click()`); await shot('04-detail');
  const r = await js(`api.invoke('launch', document.querySelector('.card') ? '' : '')`); // noop probe
  await js(`document.getElementById('mClose').click(); document.querySelector('[data-view=ps1]').click()`); await wait(300);
  await js(`document.querySelector('.card').click()`); await wait(300);
  await js(`document.getElementById('mPlay').click()`); await wait(800);
  await shot('05-launched');
  await wait(7500);
  await js(`document.querySelector('[data-view=home]').click()`); await shot('01-home');
  await js(`document.getElementById('btnSettings').click()`); await shot('06-settings');
  await js(`document.querySelector('[data-preview=ps1]').click()`); await shot('08-preview'); await js(`document.getElementById('mClose').click()`);
  await js(`document.getElementById('setLang').value='en'; document.getElementById('setLang').dispatchEvent(new Event('change',{bubbles:true}))`); await wait(500);
  await js(`document.querySelector('[data-view=all]').click()`); await shot('07-english');
  app.exit(0);
};
