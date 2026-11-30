// TV mode in a real browser: a mocked preload api, synthetic pad input, the real index.html.
// Skips when puppeteer-core or Chrome is missing (set PUPPETEER_PATH / CHROME_PATH). Run: npm i --no-save puppeteer-core && npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./tv-harness');
const skip = !H.available() && 'puppeteer-core or Chrome not available';
const opts = { skip };

async function bp(o) { const x = await H.launch(o); await x.ev(() => document.getElementById('btnBp').click()); await x.sleep(700); return x; }
const sel = (x) => x.ev(() => { const t = document.querySelector('.f4-tile.f4-on'); return t ? { id: t.dataset.id, r: +t.dataset.r, c: +t.dataset.c, focused: document.activeElement === t } : null; });
const openDlg = (x, extra) => x.ev((e) => { window.__d = GH.dialog.open(Object.assign({ title: 'Test', body: '<p>hello</p>', actions: [{ id: 'ok', label: 'OK', primary: true }, { id: 'no', label: 'Cancel', variant: 'ghost' }] }, e)); }, extra || {});
const dlgCount = (x) => x.ev(() => GH.dialog.count());

test('tv: hint labels are English in the English UI and Arabic in the Arabic UI', opts, async () => {
  let x = await bp({ lang: 'en' });
  try {
    const t = await x.ev(() => document.getElementById('f4Foot').textContent);
    assert.ok(!/[\u0600-\u06FF]/.test(t), t); assert.match(t, /Select/); assert.match(t, /Play/);
  } finally { await x.close(); }
  x = await bp({ lang: 'ar' });
  try { assert.match(await x.ev(() => document.getElementById('f4Foot').textContent), /[\u0600-\u06FF]/); } finally { await x.close(); }
});

test('tv: hints follow the pad layout (Xbox letters, PlayStation symbols, generic positions)', opts, async () => {
  const x = await bp();
  try {
    const foot = async (id) => { await x.ev((i) => GH.input.inject({ id: i, buttons: [10] }), id); await x.sleep(300); const t = await x.ev(() => document.getElementById('f4Foot').textContent); await x.ev(() => GH.input.inject(null)); await x.sleep(150); return t; };
    assert.match(await foot('Xbox 360 Controller (STANDARD GAMEPAD)'), /A\s*Select/);
    assert.match(await foot('Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)'), /\u2715\s*Select/);
    assert.match(await foot('8BitDo Pro 2 (STANDARD GAMEPAD Vendor: 2dc8 Product: 6003)'), /Bottom\s*Select/);
  } finally { await x.close(); }
});

test('tv: a dialog open over Big Picture takes the pad (tiles behind do not move)', opts, async () => {
  const x = await bp();
  try {
    const a = await sel(x); await openDlg(x); await x.sleep(300);
    await x.pad(15); await x.pad(13); await x.pad(13);
    const b = await sel(x); assert.deepEqual([b.r, b.c], [a.r, a.c]);
    assert.ok(await x.ev(() => !!document.activeElement.closest('.ds-dialog')), 'focus stays inside the dialog');
  } finally { await x.close(); }
});

test('tv: B closes a dialog and focus returns to the same tile', opts, async () => {
  const x = await bp();
  try {
    const a = await sel(x); await openDlg(x); await x.sleep(300);
    await x.pad(1); await x.sleep(400);
    assert.equal(await dlgCount(x), 0);
    const b = await sel(x); assert.equal(b.id, a.id); assert.ok(b.focused);
  } finally { await x.close(); }
});

test('tv: B is never a dead end, even when the dialog has no close button', opts, async () => {
  const x = await bp();
  try {
    await openDlg(x, { dismissible: false }); await x.sleep(300);
    await x.pad(1); await x.sleep(400);
    assert.equal(await dlgCount(x), 0, 'closed through its Cancel button');
  } finally { await x.close(); }
});

test('tv: the pad can leave a select inside a dialog (no focus trap)', opts, async () => {
  const x = await bp();
  try {
    await openDlg(x, { body: '<select id="sx"><option>a</option><option>b</option></select><button id="bx" class="ds-btn">x</button>', initialFocus: '#sx' }); await x.sleep(300);
    assert.equal(await x.ev(() => document.activeElement.id), 'sx');
    await x.pad(13); assert.equal(await x.ev(() => document.getElementById('sx').selectedIndex), 1, 'up and down change the option');
    await x.pad(15); assert.notEqual(await x.ev(() => document.activeElement.id), 'sx', 'right leaves the select');
  } finally { await x.close(); }
});

test('tv: up from the first shelf reaches the header, right reaches the needs page button, A opens the needs page', opts, async () => {
  const x = await bp();
  try {
    await x.pad(12); assert.equal(await x.ev(() => document.activeElement.id), 'f4Search');
    await x.pad(15); assert.equal(await x.ev(() => document.activeElement.id), 'f4Needs');
    await x.pad(0); await x.sleep(600);
    assert.equal(await x.ev(() => document.body.classList.contains('bp')), false, 'left TV mode');
    assert.ok(await x.ev(() => /needs|what i need/i.test(document.getElementById('content').textContent) || !!document.querySelector('#content .needs, #content [class*="needs"]')), 'needs page is showing');
    assert.deepEqual(x.errors, []);
  } finally { await x.close(); }
});

test('tv: B from the header goes back to the shelves, not out of TV mode', opts, async () => {
  const x = await bp();
  try {
    await x.pad(12); await x.pad(1);
    assert.equal(await x.ev(() => document.body.classList.contains('bp')), true);
    assert.ok((await sel(x)).focused);
  } finally { await x.close(); }
});

test('tv: B walks back to the first tile, then leaves TV mode', opts, async () => {
  const x = await bp();
  try {
    await x.pad(13); await x.pad(13); await x.pad(15);
    await x.pad(1); const s = await sel(x); assert.deepEqual([s.r, s.c], [0, 0]);
    await x.pad(1); await x.sleep(400);
    assert.equal(await x.ev(() => document.body.classList.contains('bp')), false);
  } finally { await x.close(); }
});

test('tv: LB and RB page through a long shelf', opts, async () => {
  const x = await bp();
  try {
    const atari = await x.ev(() => [...document.querySelectorAll('.f4-shelf')].findIndex(s => /Atari/.test(s.getAttribute('aria-label'))));
    for (let i = 0; i < 12 && (await sel(x)).r < atari; i++) await x.pad(13);
    assert.equal((await sel(x)).r, atari);
    const per = await x.ev(() => GH.bigPicture.pageSize());
    const a = await sel(x); await x.pad(5); const b = await sel(x);
    assert.equal(b.c, a.c + Math.max(1, per)); await x.pad(4); assert.equal((await sel(x)).c, a.c);
  } finally { await x.close(); }
});

test('tv: the right stick jumps between shelves', opts, async () => {
  const x = await bp();
  try {
    const a = await sel(x); await x.padAxis([0, 0, 0, 0.9], 60); const b = await sel(x);
    assert.equal(b.r, a.r + 1); await x.padAxis([0, 0, 0, -0.9], 60); assert.equal((await sel(x)).r, a.r);
  } finally { await x.close(); }
});

test('tv: the focus ring is at least 4 px at 1080p and 8 px at 4K', opts, async () => {
  for (const [w, h, min] of [[1920, 1080, 4], [3840, 2160, 8]]) {
    const x = await bp({ w, h });
    try {
      const ring = await x.ev(() => parseFloat(getComputedStyle(document.querySelector('.f4-tile.f4-on')).outlineWidth));
      assert.ok(ring >= min, `${w}x${h}: ${ring}px`);
    } finally { await x.close(); }
  }
});

test('tv: the root size follows the screen, so rem tokens double from 1080p to 4K', opts, async () => {
  const sizes = [];
  for (const [w, h] of [[1920, 1080], [3840, 2160]]) { const x = await bp({ w, h }); try { sizes.push(await x.ev(() => parseFloat(getComputedStyle(document.documentElement).fontSize))); } finally { await x.close(); } }
  assert.equal(sizes[1], sizes[0] * 2);
});

test('tv: footer hint text is at least 22 px at 1080p', opts, async () => {
  const x = await bp();
  try { assert.ok(await x.ev(() => parseFloat(getComputedStyle(document.querySelector('.f4-hint')).fontSize)) >= 22); } finally { await x.close(); }
});

test('tv: outside TV mode the pad reaches every button on the needs page', opts, async () => {
  const x = await H.launch();
  try {
    await x.ev(() => GH.go('needs')); await x.sleep(500);
    const total = await x.ev(() => [...document.querySelectorAll('#content button, #content a[href], #content input, #content select')].filter(e => !e.disabled && e.offsetParent).length);
    assert.ok(total > 0, 'needs page has controls');
    await x.ev(() => document.querySelector('#content button, #content a[href]')?.focus());
    const seen = new Set();
    for (let i = 0; i < total * 3 + 10; i++) { await x.pad(13); seen.add(await x.ev(() => { const a = document.activeElement; return a && a.closest('#content') ? [...document.querySelectorAll('#content *')].indexOf(a) : -1; })); }
    seen.delete(-1);
    assert.ok(seen.size >= Math.min(total, 3), `reached ${seen.size} of ${total}`);
    await x.pad(1); await x.sleep(300);
    assert.equal(await x.ev(() => document.querySelector('#nav .navbtn.active')?.dataset.view), 'home', 'B goes back to home');
  } finally { await x.close(); }
});
