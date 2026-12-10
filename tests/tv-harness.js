// Browser harness for TV mode: loads src/index.html in system Chrome (puppeteer-core) with a mocked preload `api`.
// No Electron needed. Usage from tests/screenshots: const h = await require('./tv-harness').launch({ w:1920, h:1080 }).
// Set CHROME_PATH to override the browser binary.
const path = require('path');
const { SYSTEMS, EMULATORS } = require('../src/systems');
const SRC = path.join(__dirname, '..', 'src');
const names = {
  atari: ['Combat', 'Pitfall', 'River Raid', 'Space Invaders', 'Adventure', 'Yars Revenge', 'Breakout', 'Centipede', 'Asteroids', 'Defender', 'Frogger', 'Kaboom'],
  genesis: ['Sonic The Hedgehog', 'Streets of Rage 2', 'Mortal Kombat 3', 'Aladdin', 'Golden Axe', 'Contra Hard Corps', 'Ecco the Dolphin', 'Gunstar Heroes'],
  ps1: ['Crash Bandicoot', 'Tekken 3', 'Metal Gear Solid', 'Gran Turismo 2', 'Spyro the Dragon'],
  ps2: ['God of War', 'Pro Evolution Soccer 6', 'Shadow of the Colossus', 'GTA San Andreas'],
  psp: ['Tekken Dark Resurrection', 'Ridge Racer', 'Daxter'],
  switch: ['Mario Kart 8 Deluxe', 'Hollow Knight', 'Celeste'],
};
function demoState(extra) {
  const systems = SYSTEMS.filter(s => names[s.id]).map(({ pattern, ...s }) => s);
  const games = []; let n = 0;
  for (const s of systems) for (const t of names[s.id]) games.push({ id: s.id + ':' + t, title: t, system: s.id, seconds: (n * 977) % 40000, last: n % 4 === 0 ? 1.7e12 + n * 1e6 : 0, fav: n % 7 === 0, path: '/x/' + t, n: n++ });
  return Object.assign({ settings: { lang: 'en', systems: {}, needsSeen: true, f3: { wizardDone: true } }, games, systems, emulators: EMULATORS, emuStatus: {}, bios: {}, version: 'test' }, extra || {});
}
async function launch(o) {
  o = o || {};
  const puppeteer = require(process.env.PUPPETEER_PATH || 'puppeteer-core');
  const browser = await puppeteer.launch({ executablePath: chromePath(), headless: 'new', args: ['--no-sandbox', '--allow-file-access-from-files'] });
  const page = await browser.newPage();
  await page.setViewport({ width: o.w || 1920, height: o.h || 1080, deviceScaleFactor: 1 });
  const state = demoState(o.state); state.settings.lang = o.lang || 'en';
  await page.evaluateOnNewDocument((st) => {
    window.__S = st; window.__calls = [];
    window.__handlers = {};
    window.api = { on(ch, fn) { (window.__handlers[ch] = window.__handlers[ch] || []).push(fn); }, invoke: async (ch, ...a) => {
      window.__calls.push([ch, ...a]);
      if (ch === 'state' || ch === 'scan') return window.__S;
      if (ch === 'settings:patch') { const p = a[0] || {}; for (const k of Object.keys(p)) window.__S.settings[k] = (p[k] && typeof p[k] === 'object' && !Array.isArray(p[k]) && typeof window.__S.settings[k] === 'object') ? Object.assign({}, window.__S.settings[k], p[k]) : p[k]; return window.__S; }
      if (ch === 'game:patch') { const g = window.__S.games.find(x => x.id === a[0]); if (g) Object.assign(g, a[1]); return window.__S; }
      if (ch === 'doctor:run') return { ok: true, items: [] };
      return null; } };
    // injected pad lives in GH.input.inject; the real one is hidden
  }, state);
  const emit = (ch, payload) => page.evaluate((c, pl) => { for (const fn of (window.__handlers[c] || [])) { try { fn(pl); } catch (e) { /* a listener that throws must not stop the rest */ } } }, ch, payload);

  const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto('file://' + path.join(SRC, 'index.html'));
  await page.waitForFunction('window.GH && GH.state && GH.input && GH.bigPicture', { timeout: 15000 });
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const api = { page, browser, errors, sleep, emit,
    ev: (f, ...a) => page.evaluate(f, ...a),
    pad: async (...b) => { await page.evaluate(x => GH.input.inject({ buttons: x }), b); await sleep(60); await page.evaluate(() => GH.input.inject(null)); await sleep(60); },
    padAxis: async (axes, ms) => { await page.evaluate(x => GH.input.inject({ axes: x }), axes); await sleep(ms); await page.evaluate(() => GH.input.inject(null)); await sleep(60); },
    shot: async (file) => { await sleep(500); await page.screenshot({ path: file }); },
    close: () => browser.close() };
  await sleep(400);
  return api;
}
function chromePath() {
  const fs = require('fs');
  return [process.env.CHROME_PATH, '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'].find(p => p && fs.existsSync(p));
}
// true when a browser test can run here (puppeteer-core and a Chrome are both present); tests skip otherwise.
function available() { try { require(process.env.PUPPETEER_PATH || 'puppeteer-core'); return !!chromePath(); } catch (e) { return false; } }
module.exports = { launch, demoState, available, chromePath };
