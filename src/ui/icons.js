// Zaman Games - U3 icon pack. Generated from src/assets/icons/ (see LICENSE.md there, CC0 original art).
// API: GH.icon(name, {size, cls, color}) -> inline SVG string. GH.sysIcon(systemId, opts) -> system glyph (falls back to generic gamepad).
// UI icons: clock, folder, gamepad, grid, home, play, refresh, search, settings, star, tag, tv. System icons: atari, emulator, gba, gc, genesis, nes, ps1, ps2, psp, snes, switch, wii.
// Also auto-upgrades the launcher's emoji glyphs (brand, nav, buttons, card stars, cover-less art) via GH.onRender - no edits to app.js needed.
(function () {
  const ICONS = {
  "clock": {
    "vb": "0 0 24 24",
    "body": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 7v5l3.5 2\"/>"
  },
  "close": {
    "vb": "0 0 24 24",
    "body": "<path d=\"M6 6l12 12M18 6 6 18\"/>"
  },
  "folder": {
    "vb": "0 0 24 24",
    "body": "<path d=\"M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z\"/>"
  },
  "gamepad": {
    "vb": "0 0 24 24",
    "body": "<path d=\"M7.5 7h9a4.5 4.5 0 0 1 4.4 5.4l-.8 3.9a2.8 2.8 0 0 1-5 1.2L13.7 16h-3.4l-1.4 1.5a2.8 2.8 0 0 1-5-1.2l-.8-3.9A4.5 4.5 0 0 1 7.5 7Z\"/><path d=\"M7.8 10.2v3.2M6.2 11.8h3.2\"/><circle cx=\"15.4\" cy=\"10.6\" r=\".4\" fill=\"currentColor\"/><circle cx=\"17.6\" cy=\"12.8\" r=\".4\" fill=\"currentColor\"/>"
  },
  "grid": {
    "vb": "0 0 24 24",
    "body": "<rect x=\"3\" y=\"3\" width=\"7\" height=\"7\" rx=\"1.5\"/><rect x=\"14\" y=\"3\" width=\"7\" height=\"7\" rx=\"1.5\"/><rect x=\"3\" y=\"14\" width=\"7\" height=\"7\" rx=\"1.5\"/><rect x=\"14\" y=\"14\" width=\"7\" height=\"7\" rx=\"1.5\"/>"
  },
  "home": {
    "vb": "0 0 24 24",
    "body": "<path d=\"m3 9.5 9-7 9 7V20a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z\"/><path d=\"M9 22v-8h6v8\"/>"
  },
  "play": {
    "vb": "0 0 24 24",
    "body": "<path d=\"M8 5.4v13.2a1 1 0 0 0 1.52.85l10.8-6.6a1 1 0 0 0 0-1.7L9.52 4.55A1 1 0 0 0 8 5.4Z\" fill=\"currentColor\"/>"
  },
  "refresh": {
    "vb": "0 0 24 24",
    "body": "<path d=\"M21 12a9 9 0 1 1-2.64-6.36\"/><path d=\"M21 3v6h-6\"/>"
  },
  "search": {
    "vb": "0 0 24 24",
    "body": "<circle cx=\"11\" cy=\"11\" r=\"7\"/><path d=\"m21 21-4.35-4.35\"/>"
  },
  "settings": {
    "vb": "0 0 24 24",
    "body": "<circle cx=\"12\" cy=\"12\" r=\"3.2\"/><path d=\"M12 2.8v2.6M12 18.6v2.6M4.9 4.9l1.9 1.9M17.2 17.2l1.9 1.9M2.8 12h2.6M18.6 12h2.6M4.9 19.1l1.9-1.9M17.2 6.8l1.9-1.9\"/>"
  },
  "star": {
    "vb": "0 0 24 24",
    "body": "<path d=\"m12 3.6 2.57 5.2 5.73.84-4.15 4.05.98 5.72L12 16.9l-5.13 2.7.98-5.71-4.15-4.05 5.73-.84Z\"/>"
  },
  "tag": {
    "vb": "0 0 24 24",
    "body": "<path d=\"M20.6 13.4 11 3.8H4.5v6.5l9.6 9.6a2 2 0 0 0 2.8 0l3.7-3.7a2 2 0 0 0 0-2.8Z\"/><circle cx=\"8\" cy=\"7.3\" r=\".5\" fill=\"currentColor\"/>"
  },
  "tv": {
    "vb": "0 0 24 24",
    "body": "<rect x=\"2.5\" y=\"4\" width=\"19\" height=\"13\" rx=\"2\"/><path d=\"M8 21h8M12 17v4\"/>"
  },
  "sys:atari": {
    "vb": "0 0 48 48",
    "body": "<rect x=\"8\" y=\"31\" width=\"32\" height=\"10\" rx=\"4.5\"/><circle cx=\"14.5\" cy=\"36\" r=\"2.2\" opacity=\".45\"/><rect x=\"22.2\" y=\"15\" width=\"3.6\" height=\"17\" rx=\"1.8\"/><circle cx=\"24\" cy=\"12\" r=\"6.5\"/>"
  },
  "sys:emulator": {
    "vb": "0 0 48 48",
    "body": "<path d=\"M17 12h14c6 0 10.5 5 11.5 11.6l.9 6c.6 4-2.2 7.4-6.2 7.4-2 0-3.9-1-5.1-2.7l-2.7-4H18.6l-2.7 4c-1.2 1.7-3.1 2.7-5.1 2.7-4 0-6.8-3.4-6.2-7.4l.9-6C6.5 17 11 12 17 12Z\"/><rect x=\"13\" y=\"22.4\" width=\"9\" height=\"3.2\" rx=\"1.2\" opacity=\".45\"/><rect x=\"15.9\" y=\"19.5\" width=\"3.2\" height=\"9\" rx=\"1.2\" opacity=\".45\"/><circle cx=\"34\" cy=\"21.5\" r=\"2.2\" opacity=\".45\"/><circle cx=\"38.5\" cy=\"26\" r=\"2.2\" opacity=\".45\"/>"
  },
  "sys:ds": {
    "vb": "0 0 48 48",
    "body": "<rect x=\"9\" y=\"4\" width=\"30\" height=\"17\" rx=\"3\"/><rect x=\"9\" y=\"25\" width=\"30\" height=\"17\" rx=\"3\"/><rect x=\"13\" y=\"8\" width=\"22\" height=\"9\" rx=\"1\" opacity=\".4\"/><rect x=\"16\" y=\"29\" width=\"16\" height=\"9\" rx=\"1\" opacity=\".4\"/>"
  },
  "sys:3ds": {
    "vb": "0 0 48 48",
    "body": "<path d=\"M8 8h32a3 3 0 0 1 3 3v8H5v-8a3 3 0 0 1 3-3Z\"/><path d=\"M5 22h38v14a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3Z\"/><rect x=\"11\" y=\"26\" width=\"18\" height=\"9\" rx=\"1\" opacity=\".4\"/><circle cx=\"36\" cy=\"30.5\" r=\"3\" opacity=\".45\"/>"
  },
  "sys:dc": {
    "vb": "0 0 48 48",
    "body": "<rect x=\"6\" y=\"10\" width=\"36\" height=\"28\" rx=\"6\"/><circle cx=\"24\" cy=\"24\" r=\"9\" opacity=\".4\"/><circle cx=\"24\" cy=\"24\" r=\"3\"/>"
  },
  "sys:gba": {
    "vb": "0 0 48 48",
    "body": "<rect x=\"3\" y=\"14\" width=\"42\" height=\"20\" rx=\"10\"/><rect x=\"17\" y=\"18\" width=\"14\" height=\"12\" rx=\"1.5\" opacity=\".4\"/><rect x=\"7.5\" y=\"23\" width=\"6\" height=\"2.2\" rx=\"1\" opacity=\".45\"/><rect x=\"9.4\" y=\"21.1\" width=\"2.2\" height=\"6\" rx=\"1\" opacity=\".45\"/><circle cx=\"36\" cy=\"22\" r=\"2\" opacity=\".45\"/><circle cx=\"40\" cy=\"26\" r=\"2\" opacity=\".45\"/>"
  },
  "sys:gb": {
    "vb": "0 0 48 48",
    "body": "<rect x=\"12\" y=\"4\" width=\"24\" height=\"40\" rx=\"3\"/><rect x=\"16\" y=\"8\" width=\"16\" height=\"14\" rx=\"1.5\" opacity=\".4\"/><rect x=\"17\" y=\"28\" width=\"8\" height=\"2.4\" rx=\"1\" opacity=\".45\"/><rect x=\"19.8\" y=\"25.2\" width=\"2.4\" height=\"8\" rx=\"1\" opacity=\".45\"/><circle cx=\"31\" cy=\"31\" r=\"2.2\" opacity=\".45\"/>"
  },
  "sys:gbc": {
    "vb": "0 0 48 48",
    "body": "<rect x=\"12\" y=\"4\" width=\"24\" height=\"40\" rx=\"3\"/><rect x=\"16\" y=\"8\" width=\"16\" height=\"14\" rx=\"1.5\" opacity=\".4\"/><rect x=\"17\" y=\"28\" width=\"8\" height=\"2.4\" rx=\"1\" opacity=\".45\"/><rect x=\"19.8\" y=\"25.2\" width=\"2.4\" height=\"8\" rx=\"1\" opacity=\".45\"/><circle cx=\"31\" cy=\"31\" r=\"2.2\" opacity=\".45\"/>"
  },
  "sys:mastersystem": {
    "vb": "0 0 48 48",
    "body": "<rect x=\"3\" y=\"18\" width=\"42\" height=\"14\" rx=\"2\"/><rect x=\"28\" y=\"12\" width=\"12\" height=\"6\" rx=\"1\" opacity=\".45\"/><rect x=\"8\" y=\"24\" width=\"12\" height=\"2.4\" rx=\"1\" opacity=\".45\"/>"
  },
  "sys:genesis": {
    "vb": "0 0 48 48",
    "body": "<rect x=\"4\" y=\"16\" width=\"40\" height=\"16\" rx=\"8\"/><rect x=\"10\" y=\"22.2\" width=\"9\" height=\"3.6\" rx=\"1.2\" opacity=\".45\"/><rect x=\"12.7\" y=\"19.5\" width=\"3.6\" height=\"9\" rx=\"1.2\" opacity=\".45\"/><circle cx=\"29.5\" cy=\"24\" r=\"2.2\" opacity=\".45\"/><circle cx=\"35\" cy=\"24\" r=\"2.2\" opacity=\".45\"/><circle cx=\"40.5\" cy=\"24\" r=\"2.2\" opacity=\".45\"/>"
  },
  "sys:nes": {
    "vb": "0 0 48 48",
    "body": "<rect x=\"5\" y=\"14\" width=\"38\" height=\"20\" rx=\"2\"/><rect x=\"9\" y=\"18.5\" width=\"21\" height=\"3\" rx=\"1\" opacity=\".4\"/><rect x=\"9\" y=\"24.5\" width=\"21\" height=\"1.6\" opacity=\".3\"/><rect x=\"9\" y=\"28\" width=\"21\" height=\"1.6\" opacity=\".3\"/><circle cx=\"35.5\" cy=\"25\" r=\"2\" opacity=\".45\"/><circle cx=\"35.5\" cy=\"30\" r=\"2\" opacity=\".45\"/>"
  },
  "sys:ps1": {
    "vb": "0 0 48 48",
    "body": "<rect x=\"6\" y=\"15\" width=\"36\" height=\"16\" rx=\"2.5\"/><circle cx=\"24\" cy=\"23\" r=\"7\" opacity=\".35\"/><circle cx=\"24\" cy=\"23\" r=\"2.6\" opacity=\".5\"/><rect x=\"8.5\" y=\"18\" width=\"4\" height=\"1.6\" rx=\".8\" opacity=\".4\"/>"
  },
  "sys:ps2": {
    "vb": "0 0 48 48",
    "body": "<rect x=\"17\" y=\"5\" width=\"14\" height=\"34\" rx=\"2\"/><rect x=\"20.5\" y=\"9\" width=\"1.6\" height=\"26\" opacity=\".4\"/><rect x=\"24\" y=\"9\" width=\"1.6\" height=\"26\" opacity=\".4\"/><rect x=\"27.5\" y=\"9\" width=\"1.6\" height=\"26\" opacity=\".4\"/><rect x=\"11\" y=\"40\" width=\"26\" height=\"3\" rx=\"1.5\"/>"
  },
  "sys:ps3": {
    "vb": "0 0 48 48",
    "body": "<path d=\"M10 8h28a2 2 0 0 1 2 2v28a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2Z\" opacity=\".25\"/><path d=\"M17 15h12a4 4 0 0 1 0 8h-6M17 15M29 23a5 5 0 0 1 0 10H17\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>"
  },
  "sys:psp": {
    "vb": "0 0 48 48",
    "body": "<rect x=\"3\" y=\"15\" width=\"42\" height=\"18\" rx=\"9\"/><rect x=\"16.5\" y=\"19\" width=\"15\" height=\"10\" rx=\"1.5\" opacity=\".4\"/><rect x=\"7.5\" y=\"23\" width=\"6\" height=\"2.2\" rx=\"1\" opacity=\".45\"/><rect x=\"9.4\" y=\"21.1\" width=\"2.2\" height=\"6\" rx=\"1\" opacity=\".45\"/><circle cx=\"36.5\" cy=\"21.5\" r=\"1.6\" opacity=\".45\"/><circle cx=\"39.5\" cy=\"25\" r=\"1.6\" opacity=\".45\"/><circle cx=\"36.5\" cy=\"28\" r=\"1.6\" opacity=\".45\"/>"
  },
  "sys:snes": {
    "vb": "0 0 48 48",
    "body": "<rect x=\"4\" y=\"15\" width=\"40\" height=\"18\" rx=\"9\"/><rect x=\"8.5\" y=\"23\" width=\"8\" height=\"3\" rx=\"1.2\" opacity=\".45\"/><rect x=\"11\" y=\"20.5\" width=\"3\" height=\"8\" rx=\"1.2\" opacity=\".45\"/><circle cx=\"32\" cy=\"20.5\" r=\"2\" opacity=\".45\"/><circle cx=\"36.5\" cy=\"24\" r=\"2\" opacity=\".45\"/><circle cx=\"32\" cy=\"27.5\" r=\"2\" opacity=\".45\"/><circle cx=\"27.5\" cy=\"24\" r=\"2\" opacity=\".45\"/>"
  },
  "sys:n64": {
    "vb": "0 0 48 48",
    "body": "<path d=\"M24 5 43 15.5v17L24 43 5 32.5v-17Z\"/><path d=\"M24 24 5 15.5M24 24l19-8.5M24 24v19\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.5\" opacity=\".45\"/>"
  },
  "sys:xbox360": {
    "vb": "0 0 48 48",
    "body": "<circle cx=\"24\" cy=\"24\" r=\"18\"/><path d=\"M15.5 15.5l17 17M32.5 15.5l-17 17\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"4\" stroke-linecap=\"round\" opacity=\".45\"/>"
  },
  "sys:gamecube": {
    "vb": "0 0 48 48",
    "body": "<path d=\"M24 6 41 15.5v17L24 42 7 32.5v-17Z\"/><path d=\"M24 24 7 15.5M24 24l17-8.5M24 24v18\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" opacity=\".45\"/>"
  },
  "sys:wii": {
    "vb": "0 0 48 48",
    "body": "<rect x=\"15\" y=\"4\" width=\"18\" height=\"40\" rx=\"5\"/><circle cx=\"24\" cy=\"15\" r=\"3.5\" opacity=\".45\"/><rect x=\"19\" y=\"24\" width=\"10\" height=\"3\" rx=\"1.2\" opacity=\".45\"/>"
  },
  "sys:saturn": {
    "vb": "0 0 48 48",
    "body": "<circle cx=\"24\" cy=\"24\" r=\"11\"/><ellipse cx=\"24\" cy=\"24\" rx=\"21\" ry=\"6.5\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"3\" opacity=\".45\" transform=\"rotate(-20 24 24)\"/>"
  },
  "sys:switch": {
    "vb": "0 0 48 48",
    "body": "<rect x=\"6\" y=\"10\" width=\"7.5\" height=\"28\" rx=\"3.75\"/><rect x=\"34.5\" y=\"10\" width=\"7.5\" height=\"28\" rx=\"3.75\"/><rect x=\"16\" y=\"12\" width=\"16\" height=\"24\" rx=\"2\"/><rect x=\"18.5\" y=\"14.5\" width=\"11\" height=\"19\" rx=\"1\" opacity=\".35\"/><circle cx=\"9.75\" cy=\"17\" r=\"2\" opacity=\".45\"/><circle cx=\"38.25\" cy=\"31\" r=\"2\" opacity=\".45\"/>"
  },
};
  function icon(name, opts) {
    opts = opts || {};
    let def = ICONS[name];
    if (!def && String(name).startsWith('sys:')) def = ICONS['sys:emulator'];
    if (!def) return '';
    const size = opts.size || 18;
    const body = opts.fill ? def.body.replace('<path', '<path fill="currentColor"') : def.body;
    return '<svg class="gh-ic' + (opts.cls ? ' ' + opts.cls : '') + '" width="' + size + '" height="' + size +
      '" viewBox="' + def.vb + '" aria-hidden="true" focusable="false" style="width:' + (size / 16) + 'rem;height:' + (size / 16) + 'rem;vertical-align:-0.18em;flex:none' +
      (opts.color ? ';color:' + opts.color : '') + '">' + body + '</svg>';
  }
  const sysIcon = (id, opts) => icon('sys:' + id, opts);
  if (typeof module !== 'undefined') module.exports = { ICONS, icon, sysIcon };
  if (typeof window === 'undefined' || !window.GH) return;
  const GH = window.GH;
  GH.icon = icon; GH.sysIcon = sysIcon;
  // ---- auto-enhancement (idempotent within one render; DOM is rebuilt each render) ----
  let lastCard = null;
  document.addEventListener('click', (e) => { const c = e.target.closest && e.target.closest('.card'); if (c) lastCard = c.dataset.id; }, true);
  const swapLeading = (el, emoji, svg) => {
    if (!el || el.querySelector('.gh-ic')) return;
    const txt = el.textContent.trimStart();
    if (!txt.startsWith(emoji)) return;
    el.innerHTML = svg + '&nbsp;' + GH.esc(txt.slice(emoji.length).trim());
  };
  function artIcon(art, sysId) {
    if (!art || art.querySelector('.gh-art-ic')) return;
    const s = document.createElement('span');
    s.className = 'gh-art-ic';
    s.style.cssText = 'position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none;opacity:.3;color:#fff';
    s.innerHTML = sysIcon(sysId, { size: 72 });
    art.insertBefore(s, art.firstChild);
  }
  function enhance() {
    const $ = (s, r) => (r || document).querySelector(s);
    const $$ = (s, r) => [...(r || document).querySelectorAll(s)];
    // brand logo
    const logo = $('.brand .logo');
    if (logo && !logo.querySelector('.gh-ic')) logo.innerHTML = icon('gamepad', { size: 24, color: 'var(--accent2)' });
    // top/side buttons
    swapLeading($('#btnSettings'), '\u2699', icon('settings', { size: 16 }));
    swapLeading($('#btnBp'), '\uD83D\uDDA5', icon('tv', { size: 16 }));
    swapLeading($('#btnScan'), '\u27F3', icon('refresh', { size: 15 }));
    // nav emoji (core views only)
    const navMap = { '\u{1F3E0}': 'home', '\u{1F3B2}': 'grid', '\u{2B50}': 'star', '\u2605': 'star', '\u{1F5C2}': 'folder', '\u25C6': 'grid', '\u{1F9EA}': 'tag' };
    $$('#nav .navbtn > span:first-child').forEach(sp => {
      const name = navMap[sp.textContent.trim()];
      if (name && !sp.querySelector('.gh-ic')) sp.innerHTML = icon(name, { size: 16 });
    });
    // gamepad hint + empty state
    swapLeading($('.padhint'), '\u{1F3AE}', icon('gamepad', { size: 14 }));
    const big = $('.empty .big');
    if (big && !big.querySelector('.gh-ic') && /\u{1F579}/u.test(big.textContent)) big.innerHTML = icon('gamepad', { size: 56, color: 'var(--accent)' });
    // section headings
    $$('#content h2').forEach(h => {
      const txt = h.textContent.trimStart();
      const lead = txt.startsWith('\u{26EF}') ? 'play' : txt.startsWith('\u{2B50}') ? 'star' : null;
      if (lead && !h.querySelector('.gh-ic')) h.innerHTML = icon(lead, { size: 16, color: 'var(--accent2)' }) + ' ' + GH.esc(txt.slice(2).trim());
    });
    // card stars + cover-less art system glyph
    const games = (GH.state && GH.state.games) || [];
    $$('.card').forEach(card => {
      const g = games.find(x => x.id === card.dataset.id);
      const star = card.querySelector('.star');
      if (star && !star.querySelector('.gh-ic')) {
        const on = star.classList.contains('on');
        star.innerHTML = icon('star', { size: 15 });
        if (on) { const p = star.querySelector('path'); if (p) p.setAttribute('fill', 'currentColor'); }
      }
      if (g && !g.cover) artIcon(card.querySelector('.art'), g.system);
    });
    // detail modal art
    if (lastCard) {
      const g = games.find(x => x.id === lastCard);
      const art = $('#modal .dlg .art');
      if (g && !g.cover && art) artIcon(art, g.system);
    }
  }
  GH.onRender(enhance);
  const modalEl = document.getElementById('modal');
  if (modalEl) new MutationObserver(() => enhance()).observe(modalEl, { attributes: true, attributeFilter: ['class'] });
})();
