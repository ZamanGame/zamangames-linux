// F4 E2E: run with  GH_USERDATA=<dir> GH_TEST_HOOK=$PWD/tests/f4-e2e-hook.js xvfb-run -a electron --no-sandbox .
// Needs fake data from scripts/demo-data.js (node scripts/demo-data.js /tmp/gh-demo; GH_USERDATA=/tmp/gh-demo/userdata).
// Drives Big Picture with synthetic gamepad + real key events, asserts behaviour, writes screenshots to $F4_SHOTS (default /tmp/f4-shots).
const fs = require('fs'), path = require('path');
const OUT = process.env.F4_SHOTS || '/tmp/f4-shots';
module.exports = async (win, app) => {
  fs.mkdirSync(OUT, { recursive: true });
  const wc = win.webContents; const sleep = ms => new Promise(r => setTimeout(r, ms));
  const js = c => wc.executeJavaScript(c);
  const results = []; const check = (name, ok, extra) => { results.push({ name, ok: !!ok }); console.log(ok ? 'PASS' : 'FAIL', name, extra === undefined ? '' : JSON.stringify(extra)); };
  const shot = async (n) => { await sleep(500); const img = await wc.capturePage(); fs.writeFileSync(path.join(OUT, n + '.png'), img.toPNG()); };
  const pad = async (...btns) => { await js(`GH.input.inject({buttons:${JSON.stringify(btns)}})`); await sleep(90); await js('GH.input.inject(null)'); await sleep(90); };
  const key = async (keyCode) => { wc.sendInputEvent({ type: 'keyDown', keyCode }); wc.sendInputEvent({ type: 'keyUp', keyCode }); await sleep(120); };
  const sel = () => js(`(()=>{const t=document.querySelector('.f4-tile.f4-on');if(!t)return null;const r=t.getBoundingClientRect();return {id:t.dataset.id,r:+t.dataset.r,c:+t.dataset.c,left:r.left,top:r.top,focused:document.activeElement===t}})()`);
  const modal = () => js(`!document.getElementById('modal').classList.contains('hidden')`);
  const setSize = async (w, h) => { win.setFullScreen(false); win.setContentSize(w, h); await sleep(400); };
  try {
    await sleep(1500);
    await js(`(async()=>{for(const g of GH.state.games.filter(g=>g.fav)) await GH.invoke('game:patch',g.id,{fav:false}); await GH.refresh();})()`); await sleep(300);
    await js(`GH.patchSettings({lang:'en'})`); await sleep(400);
    await setSize(1920, 1080);
    await js(`document.getElementById('btnBp').click()`); await sleep(700);
    check('overlay visible', await js(`!!document.getElementById('f4bp') && !document.getElementById('f4bp').classList.contains('f4-hidden')`));
    const shelfCount = await js(`document.querySelectorAll('.f4-shelf').length`);
    check('one shelf per system (>=6)', shelfCount >= 6, shelfCount);
    check('GH.bigPicture hook present', await js(`typeof GH.bigPicture.isActive==='function'`));
    await sleep(300); await shot('bp-en-1920x1080');
    // keyboard LTR: ArrowRight moves visually right
    let a = await sel(); await key('Right'); let b = await sel();
    check('LTR ArrowRight moves right', b.left > a.left && b.c === a.c + 1, [a.left, b.left]);
    await key('Down'); let c = await sel(); check('ArrowDown goes to next shelf', c.r === b.r + 1, c);
    await key('Up');
    // gamepad: down, A opens detail, B closes + focus returns
    a = await sel(); await pad(13); b = await sel(); check('pad D-pad down', b.r === a.r + 1);
    await pad(0); check('pad A opens details', await modal());
    await shot('bp-en-detail');
    await pad(14); await pad(1); check('pad B closes dialog (no focus trap)', !(await modal()));
    await sleep(150); b = await sel(); check('focus returns to the same tile', b && b.focused, b);
    // Tab/Esc: keyboard-only open+close
    await key('Return'); check('Enter opens details', await modal()); await key('Escape'); check('Esc closes dialog', !(await modal()));
    // favorite via pad Y
    const id = (await sel()).id; const before = await js(`GH.state.games.find(g=>g.id==='${id}').fav`);
    await pad(3); await sleep(300); const after = await js(`GH.state.games.find(g=>g.id==='${id}').fav`);
    check('pad Y toggles favorite', before !== after);
    // pad-only search keyboard: Share/View (8) opens OSK, type with D-pad + A
    await pad(8); check('pad View opens on-screen keyboard', await js(`!!document.querySelector('.f4-osk')`));
    await shot('bp-en-osk');
    await pad(15); await pad(0); // second key of first row ("2")... then use letters row
    await pad(13); await pad(0);  // q row, 2nd key "w"? selects key under cursor
    const qv = await js(`document.querySelector('#f4Search span').textContent`);
    check('OSK typing via controller', qv.length >= 1 && qv !== 'Search games...', qv);
    await pad(1); await sleep(100); check('pad B closes OSK', !(await js(`!!document.querySelector('.f4-osk')`)));
    await pad(1); await sleep(200); // clears query
    check('second B clears search', (await js(`document.querySelector('.f4-shelf')?.getAttribute('aria-label')`)) !== 'Search results');
    // physical keyboard typing into OSK
    await key('/'); await js(`document.dispatchEvent(new Event('x'))`);
    for (const ch of ['s', 'o', 'n']) { wc.sendInputEvent({ type: 'char', keyCode: ch }); wc.sendInputEvent({ type: 'keyDown', keyCode: ch.toUpperCase() }); wc.sendInputEvent({ type: 'keyUp', keyCode: ch.toUpperCase() }); await sleep(100); }
    const q2 = await js(`document.querySelector('#f4Search span').textContent`);
    const hits = await js(`[...document.querySelectorAll('.f4-tile')].map(t=>t.getAttribute('aria-label'))`);
    check('physical keys type in search, results filter', /son/i.test(q2) && hits.length >= 1 && hits.every(h => /son/i.test(h)), [q2, hits.length]);
    await shot('bp-en-search');
    await key('Escape'); await key('Escape');
    // LB/RB jump shelves
    a = await sel(); await pad(5); b = await sel(); check('RB jumps to next shelf', b.r === a.r + 1 && b.c === 0, b);
    // Arabic + RTL
    await js(`GH.patchSettings({lang:'ar'})`); await sleep(700);
    check('RTL document', await js(`document.documentElement.dir==='rtl' && document.getElementById('f4bp').dir==='rtl'`));
    await js(`GH.input.inject(null)`);
    a = await sel(); await key('Left'); b = await sel();
    check('RTL ArrowLeft moves visually left (next tile)', b.left < a.left && b.c === a.c + 1, [a.left, b.left, a.c, b.c]);
    await key('Right'); b = await sel(); check('RTL ArrowRight moves visually right', b.left > (await Promise.resolve(a.left - 1)) && b.c === a.c, [b.left, b.c]);
    await pad(15); b = await sel(); check('RTL pad D-pad right moves visually right (previous index)', b.c === Math.max(0, a.c - 1), b);
    await shot('bp-ar-1920x1080');
    await js(`document.querySelector('.f4-tile.f4-on').click()`); await sleep(300); await shot('bp-ar-detail'); await key('Escape');
    // reduced motion
    await js(`GH.input.cfg.motion='reduce'; document.documentElement.classList.add('f4-reduce')`);
    check('reduced motion disables transition', await js(`getComputedStyle(document.querySelector('.f4-tile')).transitionDuration`) === '0s');
    await js(`GH.input.cfg.motion='auto'; document.documentElement.classList.remove('f4-reduce')`);
    // labels
    check('tiles have aria-labels', await js(`[...document.querySelectorAll('.f4-tile')].every(t=>t.getAttribute('aria-label'))`));
    // 1280x720
    await setSize(1280, 720); await sleep(500); await shot('bp-ar-1280x720');
    const fits = await js(`(()=>{const h=document.getElementById('f4Hero').getBoundingClientRect(), t=document.querySelector('.f4-tile.f4-on').getBoundingClientRect();return {heroBottom:h.bottom,tileTop:t.top,tileBottom:t.bottom,vh:innerHeight, tileVisible:t.top>=h.bottom-2 && t.bottom<=innerHeight+2}})()`);
    check('focused tile visible at 1280x720', fits.tileVisible, fits);
    await js(`GH.patchSettings({lang:'en'})`); await sleep(600); await shot('bp-en-1280x720');
    // exit: B at top level leaves Big Picture
    await pad(1); await sleep(300);
    check('B exits Big Picture and restores UI', await js(`!document.body.classList.contains('bp') && document.getElementById('f4bp').classList.contains('f4-hidden') && !document.getElementById('app').hasAttribute('inert')`));
    // normal UI via pad: dpad moves focus on cards, settings section exists
    await js(`GH.go('all')`); await sleep(300); await pad(14); await pad(15);
    check('normal UI: pad reaches cards', await js(`!!document.activeElement.closest('.card')`));
    await js(`GH.go('settings')`); await sleep(400);
    check('settings has controller/remap section', await js(`!!document.querySelector('.f4-panel') && document.querySelectorAll('[data-f4-remap]').length===8`));
    await js(`document.querySelector('.f4-panel').scrollIntoView()`); await shot('settings-f4-en');
    await js(`document.querySelector('[data-f4-remap=play]').click()`); await pad(7); await sleep(200);
    check('remap: play -> button 7', await js(`GH.input.cfg.map.play===7`));
    await js(`document.querySelector('#f4Reset').click()`); await sleep(300);
    check('remap reset', await js(`GH.input.cfg.map.play===2`));
  } catch (e) { console.log('FAIL exception', e && e.stack || e); results.push({ name: 'exception', ok: false }); }
  const bad = results.filter(r => !r.ok).length;
  console.log('F4_E2E_RESULT', results.length - bad + '/' + results.length, 'passed');
  app.exit(bad ? 1 : 0);
};
