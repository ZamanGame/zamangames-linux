// qa/run-matrix.js — Helper C. Electron test hook (GH_TEST_HOOK) for the QA matrix.
// Renders every screen and dialog at one window size (env SZ=WxH, optional DSF=device scale factor),
// runs qa/check.js page checks on each, drives real Tab / Shift+Tab / Escape through dialogs,
// exercises the controller routing (GH.input.press), and writes:
//   screenshots/<screen>-<tag>.png
//   qa/results/<screen>-<tag>.json
// Owns nothing outside qa/ and screenshots/. Reads src/ only.
'use strict';
const fs = require('fs');
const path = require('path');

const QA_DIR = __dirname;
const ROOT = path.dirname(QA_DIR);
const SHOTS = path.join(ROOT, 'screenshots');
const RESULTS = path.join(QA_DIR, 'results');
const { pageSource, scanSources } = require(path.join(QA_DIR, 'check.js'));

const s = (ms) => new Promise(r => setTimeout(r, ms));

// Screens: [id, setup JS run in the page, teardown JS]
const SCREENS = [
  { id: 'home', setup: `GH.go('home')` },
  { id: 'library', setup: `GH.go('library')` },
  { id: 'detail', setup: `GH.go('all'); GH.openModal(GH.state.games[0].id)`, dialog: '#modal .dlg', opener: `.card` },
  { id: 'settings', setup: `GH.go('settings')` },
  {
    id: 'graphics', setup: `GH.go('settings');
      (() => { const h = [...document.querySelectorAll('#content .panel h3')].find(x => /جودة|Graphics/.test(x.textContent)); if (h) h.closest('.panel').scrollIntoView({ block: 'start' }); })()` },
  { id: 'preflight', setup: `GH.go('all'); GH.preflight.launch(GH.state.games[0].id)`, dialog: '#modal .dlg', opener: `.card` },
  { id: 'needs', setup: `window.ZGNeeds.show()`, dialog: '#modal .needs-dlg' },
  { id: 'welcome', setup: `GH.f3.openWizard()`, dialog: '#f3-wizard' },
  { id: 'help', setup: `GH.go('help')` },
  { id: 'tv', setup: `document.documentElement.setAttribute('data-ui-scale','tv'); GH.go('home')`, teardown: `document.documentElement.removeAttribute('data-ui-scale')` },
  { id: 'bigpicture', setup: `if(!document.body.classList.contains('bp')) document.getElementById('btnBp').click()`, teardown: `if(document.body.classList.contains('bp')) document.getElementById('btnBp').click()` },
  { id: 'textview', setup: `GH.go('settings'); document.querySelector('[data-preview]') && document.querySelector('[data-preview]').click()`, dialog: '#modal .dlg', opener: `[data-preview]` },
  { id: 'padsetup', setup: `GH.go('settings'); document.querySelector('[data-c1open]') && document.querySelector('[data-c1open]').click()`, dialog: '#c1-setup', opener: `[data-c1open]` },
];

const RESET = `
  (() => { const m = document.getElementById('modal'); if (m) { m.classList.add('hidden'); m.innerHTML = ''; }
    if (GH.f3 && GH.f3.closeWizard) GH.f3.closeWizard();
    if (GH.preflight && GH.preflight.close) GH.preflight.close();
    const c1 = document.getElementById('c1-setup'); if (c1) c1.remove();
    document.documentElement.removeAttribute('data-ui-scale');
    if (document.body.classList.contains('bp')) document.getElementById('btnBp').click();
    GH.go('home'); })()`;

module.exports = async (win, app) => {
  const ev = (code) => win.webContents.executeJavaScript(code);
  const [W, H] = (process.env.SZ || '1366x768').split('x').map(Number);
  const DSF = process.env.DSF ? Number(process.env.DSF) : 0;
  const tag = (process.env.SZ || '1366x768') + (DSF ? '@' + DSF : '');
  fs.mkdirSync(SHOTS, { recursive: true });
  fs.mkdirSync(RESULTS, { recursive: true });

  // Size the window so the CSS viewport lands exactly on W x H (setContentSize speaks DIPs;
  // under --force-device-scale-factor physical px = DIP x factor, innerWidth stays in CSS px).
  win.setContentSize(W, H);
  await s(400);
  let info = JSON.parse(await ev(`JSON.stringify({w:innerWidth,h:innerHeight,dpr:devicePixelRatio})`));
  if (info.w !== W || info.h !== H) {
    win.setContentSize(Math.round(W * W / info.w), Math.round(H * H / info.h));
    await s(400);
    info = JSON.parse(await ev(`JSON.stringify({w:innerWidth,h:innerHeight,dpr:devicePixelRatio})`));
  }
  console.log('INFO', tag, JSON.stringify(info));
  await s(1200);

  // Deterministic state: Arabic, wizard dismissed, needs banner seen, fake ROM folders.
  const sy = {};
  for (const id of ['ps1', 'ps2', 'ps3', 'psp', 'genesis']) sy[id] = { romsDir: '/tmp/fakeg/' + id };
  await ev(`GH.patchSettings({lang:'ar',needsSeen:true,f3:{wizardDone:true},systems:${JSON.stringify(sy)}})`);
  await s(800);
  await ev(`GH.f3 && GH.f3.closeWizard()`);
  await ev(`document.getElementById('btnScan') && document.getElementById('btnScan').click()`);
  await s(2500);
  await ev(`(function(){const m=document.getElementById('modal'); if(m){m.classList.add('hidden'); m.innerHTML='';}})()`);

  const shot = async (name) => {
    await s(650);
    fs.writeFileSync(path.join(SHOTS, name + '-' + tag + '.png'), (await win.webContents.capturePage()).toPNG());
  };
  const runChecks = async (screenId, extra) => {
    await ev(`window.__QA_CTX = ${JSON.stringify(Object.assign({ screen: screenId, tag }, extra || {}))}`);
    const res = await ev(pageSource);
    fs.writeFileSync(path.join(RESULTS, screenId + '-' + tag + '.json'), JSON.stringify(res, null, 2));
    return res;
  };

  // Real key events (focus trap, Escape, Shift+Tab) go through Chromium's input pipeline.
  const key = async (keyCode, modifiers) => {
    const down = { type: 'keyDown', keyCode };
    const up = { type: 'keyUp', keyCode };
    if (modifiers) { down.modifiers = modifiers; up.modifiers = modifiers; }
    win.webContents.sendInputEvent(down);
    win.webContents.sendInputEvent(up);
    await s(120);
  };
  const focusState = (screen) => ev(`(() => {
    const ae = document.activeElement;
    // Scope to this screen's dialog; an inner content node (like #c1-setup) maps up to
    // its ds-dialog so the head/foot buttons count as inside. No global selector: an
    // unrelated open layer must not poison another dialog's probe.
    let dlg = document.querySelector('${screen.dialog}');
    if (dlg && !dlg.matches('.dlg, .needs-dlg, .f3-dlg, .ds-dialog')) dlg = dlg.closest('.ds-dialog') || dlg;
    const label = ae ? (ae.tagName.toLowerCase() + (ae.id ? '#' + ae.id : '') + (ae.className && typeof ae.className === 'string' ? '.' + ae.className.trim().split(/\\s+/).join('.') : '')) : '(none)';
    return JSON.stringify({ focus: label, inDialog: !!(dlg && ae && dlg.contains(ae)), dialogOpen: !!dlg, text: ae ? (ae.textContent || ae.value || '').trim().slice(0, 40) : '' });
  })()`).then(JSON.parse);

  const dialogReport = [];
  const checkDialog = async (screen, openerSel) => {
    const rec = { dialog: screen.id, tag };
    // focus the opener first so we can test focus-return later
    if (openerSel) await ev(`(() => { const o = document.querySelector('${openerSel}'); if (o) { o.scrollIntoView({block:'nearest'}); o.focus(); } })()`);
    const openerBefore = JSON.parse(await ev(`JSON.stringify(document.activeElement ? (document.activeElement.tagName + '#' + (document.activeElement.id||'') + '.' + (typeof document.activeElement.className==='string'?document.activeElement.className:'')) : 'body')`));
    await ev(screen.setup);
    await s(900);
    // 0) style probe + accent-button rule while the dialog is actually open
    const res = await runChecks(screen.id, { dialogSelector: screen.dialog, checkFocus: false, scope: 'dialog' });
    rec.probe = res.dialogProbe;
    rec.findings = res.findings.filter(f => f.check.startsWith('dlg-'));
    // 1) focus trap: Tab forward focusables+2 times, then Shift+Tab back
    const nF = await ev(`(() => { const d = document.querySelector('${screen.dialog}'); return d ? d.querySelectorAll('button,input,select,textarea,a[href],[tabindex]:not([tabindex="-1"])').length : 0; })()`);
    rec.focusables = nF;
    rec.trap = [];
    let trapped = true;
    for (let i = 0; i < nF + 2; i++) {
      await key('Tab');
      const st = await focusState(screen);
      rec.trap.push(st.focus);
      if (st.dialogOpen && !st.inDialog) trapped = false;
    }
    for (let i = 0; i < nF + 2; i++) {
      await key('Tab', ['shift']);
      const st = await focusState(screen);
      if (st.dialogOpen && !st.inDialog) trapped = false;
    }
    rec.trapOk = trapped;
    // 2) controller routing inside the dialog: move down, then B (back) must close it
    const cBefore = await focusState(screen);
    await ev(`GH.input && GH.input.press('down')`);
    await s(150);
    let cMid = await focusState(screen);
    if (cMid.focus === cBefore.focus) { // initial focus is the bottom-most primary action: down scrolls, up must move
      await ev(`GH.input && GH.input.press('up')`);
      await s(150);
      cMid = await focusState(screen);
    }
    rec.padMove = { before: cBefore.focus, after: cMid.focus, moved: cBefore.focus !== cMid.focus, stayedInDialog: cMid.inDialog };
    await ev(`GH.input && GH.input.press('back')`);
    await s(400);
    let st = await focusState(screen);
    rec.padBackCloses = !st.dialogOpen;
    if (st.dialogOpen) { await key('Escape'); await s(300); st = await focusState(screen); }
    // 3) Escape closes (dialog was reopened if pad-back already closed it)
    if (!st.dialogOpen) {
      await ev(screen.setup); await s(700);
      await key('Escape'); await s(400);
      st = await focusState(screen);
    }
    rec.escapeCloses = !st.dialogOpen;
    // 4) focus returns to the opener
    const after = JSON.parse(await ev(`JSON.stringify(document.activeElement ? (document.activeElement.tagName + '#' + (document.activeElement.id||'') + '.' + (typeof document.activeElement.className==='string'?document.activeElement.className:'')) : 'body')`));
    // Exact opener match is impossible when the view re-rendered under the dialog;
    // the real guarantee is that focus is not stranded on <body> after close.
    rec.focusReturn = { opener: openerBefore, after, returned: openerBefore === after, stranded: after === 'BODY#.' || after === 'body' };
    dialogReport.push(rec);
    await ev(RESET);
    await s(300);
  };

  // ---- main screen pass ----
  for (const screen of SCREENS) {
    await ev(RESET);
    await s(250);
    await ev(screen.setup);
    await s(900);
    if (screen.id === 'graphics') await s(400);
    await shot(screen.id);
    await runChecks(screen.id, screen.dialog ? { dialogSelector: screen.dialog, scope: 'dialog' } : {});
    if (screen.dialog) await checkDialog(screen, screen.opener);
    if (screen.teardown) { await ev(screen.teardown); await s(200); }
  }

  // ---- source scan (check c source part + banned declarations), once per run ----
  const srcFindings = scanSources(ROOT);
  fs.writeFileSync(path.join(RESULTS, 'source-scan-' + tag + '.json'), JSON.stringify(srcFindings, null, 2));
  fs.writeFileSync(path.join(RESULTS, 'dialogs-' + tag + '.json'), JSON.stringify(dialogReport, null, 2));

  console.log('MATRIX_DONE', tag, 'findings:', JSON.stringify(srcFindings.length));
  app.exit(0);
};
