// C1 E2E: run with  GH_USERDATA=<dir> GH_TEST_HOOK=$PWD/tests/c1-e2e-hook.js xvfb-run -a electron --no-sandbox .
// Needs fake data from scripts/demo-data.js (node scripts/demo-data.js /tmp/gh-demo; GH_USERDATA=/tmp/gh-demo/userdata).
// Drives the pad setup screen with a synthetic pad, asserts behavior, writes screenshots to $C1_SHOTS (default /tmp/c1-shots).
const fs = require('fs'), path = require('path');
const OUT = process.env.C1_SHOTS || '/tmp/c1-shots';
module.exports = async (win, app) => {
  fs.mkdirSync(OUT, { recursive: true });
  const wc = win.webContents; const sleep = ms => new Promise(r => setTimeout(r, ms));
  const js = c => wc.executeJavaScript(c);
  const results = []; const check = (name, ok, extra) => { results.push({ name, ok: !!ok }); console.log(ok ? 'PASS' : 'FAIL', name, extra === undefined ? '' : JSON.stringify(extra)); };
  const shot = async (n) => { await sleep(450); const img = await wc.capturePage(); fs.writeFileSync(path.join(OUT, n + '.png'), img.toPNG()); };
  const padJs = (id, mapping, pressed, axes) => `(()=>{const p=${JSON.stringify(pressed)};const b=Array.from({length:17},(_,i)=>({pressed:p.includes(i),value:p.includes(i)?1:0}));PadSetup.testInject({id:${JSON.stringify(id)},mapping:${JSON.stringify(mapping)},axes:${JSON.stringify(axes || [0, 0, 0, 0])},buttons:b});})()`;
  const DS4 = 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)';
  try {
    await sleep(2200); // first-run auto-open (demo data sets romsDir, so the F3 wizard stays away)
    check('first-run overlay opens on its own', await js('PadSetup.isOpen()'));
    await js(padJs(DS4, 'standard', [0, 12], [0.5, -0.5, 0, 0])); await sleep(250);
    check('DS4 detected and shown in status', await js(`document.querySelector('[data-c1status]').textContent.includes('054c')`));
    check('button 0 lights up in live test', await js(`document.querySelector('[data-c1b="0"]').classList.contains('on')`));
    await shot('c1-ar-firstrun-ds4');

    // remap capture: click "Change" on play, then press button 7
    await js(`document.querySelector('[data-c1remap="play"]').click()`);
    await js(padJs(DS4, 'standard', [], [0, 0, 0, 0])); await sleep(150); // release everything first
    await js(padJs(DS4, 'standard', [7], [0, 0, 0, 0])); await sleep(600);
    check('capture maps play to button 7', await js(`PadSetup.draft() && PadSetup.draft().play === 7`));
    check('capture moved the conflicting action off 7', await js(`Object.values(PadSetup.draft() || {}).filter(v=>v===7).length === 1`));
    await shot('c1-ar-remapped');
    await js(`document.querySelector('[data-c1save]').click()`); await sleep(300);
    check('save closes and persists to localStorage', await js(`!PadSetup.isOpen() && JSON.parse(localStorage.getItem('c1.pad')).map.play === 7`));
    check('map applied onto F4 input layer', await js(`GH.input.cfg.map.play === 7`));

    // non-standard mapping fallback: DS3 with mapping ''
    await js(padJs('PLAYSTATION(R)3 Controller (Vendor: 054c Product: 0268)', '', [], [0, 0, 0, 0]));
    await js('PadSetup.open(false)'); await sleep(350);
    check('DS3 non-standard resolves fallback profile', await js(`PadSetup.resolve().profile.id === 'dualshock3' && PadSetup.resolve().usingFallback`));
    check('non-standard warning banner visible', await js(`!!document.querySelector('.c1-warn')`));
    await shot('c1-ar-ds3-fallback');
    await js('PadSetup.close(true)'); await sleep(200);

    // English pass
    await js(`GH.patchSettings({lang:'en'})`); await sleep(600);
    await js('PadSetup.open(false)'); await sleep(350);
    await shot('c1-en-setup');
    await js('PadSetup.close(true)');

    // settings section
    await js(`GH.go('settings')`); await sleep(600);
    check('settings section present', await js(`!!document.querySelector('.c1-panel')`)); await js(`document.querySelector('.c1-panel').scrollIntoView({block:'center'})`); await sleep(300);
    await shot('c1-en-settings');
    await js(`GH.patchSettings({lang:'ar'})`); await sleep(300);
  } catch (e) { console.error('C1 E2E error', e); results.push({ name: 'fatal', ok: false }); }
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2));
  const failed = results.filter(r => !r.ok).length;
  console.log(`C1 E2E: ${results.length - failed}/${results.length} passed`);
  app.exit(failed ? 1 : 0);
};
