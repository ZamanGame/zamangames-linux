// Zaman Games - flat placeholder covers (Helper A).
// One place for cover art: a real cover image slot when the game has one,
// otherwise a flat tile with the title's first letter. The tile color is a
// deterministic muted hue per title (user request, 1.3.3: identical-looking
// cards were the library's weakness). Still flat solid colors: no gradients,
// no stripes, no glows. Lightness stays 26-34% so the light initial keeps
// comfortable contrast on every hue.
// Pure helpers are exported for node --test; the browser side hangs the same
// api on GH.covers (GH.fileUrl is resolved lazily at call time).
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined' && window.GH) window.GH.covers = api;
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  const hash = (s) => { let h = 0; for (const c of String(s || '')) h = (h * 31 + c.codePointAt(0)) >>> 0; return h; };

  // h: 0-360, s/l: 0-100 -> #rrggbb. Pure, for tests.
  function hslHex(h, s, l) {
    const sn = s / 100, ln = l / 100;
    const c = (1 - Math.abs(2 * ln - 1)) * sn, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = ln - c / 2;
    const seg = Math.floor(((h % 360) + 360) % 360 / 60) % 6;
    const [r, g, b] = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][seg];
    return '#' + [r, g, b].map(v => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('');
  }

  // Deterministic muted color per title: 24 spaced hues x 3 lightness steps.
  // variant (0..7, stored per game when the user shuffles) re-seeds the pick.
  function placeholderColor(title, variant) {
    const h = hash(variant ? String(title) + '#' + variant : title);
    const hue = (h % 24) * 15;
    const light = 26 + (Math.floor(h / 24) % 3) * 4; // 26 / 30 / 34
    return hslHex(hue, 42, light);
  }
  // The game's stored color variant (settings.f2.covv), 0 when never shuffled.
  function variantOf(g) {
    const G = gh();
    const covv = G && G.state && G.state.settings && G.state.settings.f2 && G.state.settings.f2.covv;
    return (g && covv && covv[g.id]) || 0;
  }

  // The title's first letter/initial (Arabic or Latin, upper-cased for Latin).
  function initial(title) {
    const clean = String(title || '').replace(/[^\p{L}\p{N} ]/gu, '').trim();
    const ch = [...clean][0];
    return ch ? ch.toUpperCase() : '';
  }

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const gh = () => (typeof window !== 'undefined' && window.GH) || null;
  const coverUrl = (g) => {
    if (!g || !g.cover) return null;
    const G = gh();
    return G && G.fileUrl ? G.fileUrl(g.cover) : g.cover;
  };

  // Style string for background-based slots. Cover -> background-image; otherwise a flat
  // tile in the title's hue with a flat band in the system's color along the bottom, so a
  // game without a cover still reads as its console at a glance. Hard stops: still flat.
  function artStyle(g, sys) {
    const url = coverUrl(g);
    if (url) return `background-image:url('${url}')`;
    const base = placeholderColor(g && g.title, variantOf(g));
    const band = sys && sys.color ? `background-image:linear-gradient(to top, color-mix(in srgb, ${sys.color} 55%, transparent) 0 22%, transparent 22%);` : '';
    return `${band}background-color:${base}`;
  }

  // HTML slot: <img> (object-fit cover, rem sized, sharp at 2x/4x) when the
  // game has a cover; otherwise the flat navy tile with the initial inside.
  // opts: { w, h (rem numbers), cls }
  function slot(g, o) {
    o = o || {};
    const w = o.w || 10;
    const h = o.h || Math.round((w * 4 / 3) * 100) / 100;
    const size = `width:${w}rem;height:${h}rem;`;
    const url = coverUrl(g);
    if (url) return `<img class="zcov ${esc(o.cls || '')}" style="${size}" src="${esc(url)}" alt="" loading="lazy" draggable="false">`;
    const sys = o.sys;
    const band = sys && sys.color ? `background-image:linear-gradient(to top, color-mix(in srgb, ${sys.color} 55%, transparent) 0 22%, transparent 22%);` : '';
    return `<span class="zcov zcov-ph ${esc(o.cls || '')}" style="${size}${band}background-color:${placeholderColor(g && g.title, variantOf(g))}"><span class="zcov-init">${esc(initial(g && g.title))}</span></span>`;
  }

  // Hero backdrop fit, from the art's real pixel size. Box art from the cover sources
  // tops out around 512 px wide; stretching that across a full screen is what made the
  // hero look blurry. Below the fill threshold the hero draws the art at its real height
  // over the system gradient instead (ps-home reads this once per cover, after measuring).
  const HERO_FILL_MIN_W = 1100;
  function heroFit(naturalWidth) { return Number(naturalWidth) >= HERO_FILL_MIN_W ? 'fill' : 'natural'; }

  return { placeholderColor, initial, artStyle, slot, esc, hslHex, coverUrl, heroFit, HERO_FILL_MIN_W };
});
