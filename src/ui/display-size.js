// Automatic UI size + the global bidi pass. The Settings slider was removed with the declutter;
// the scale engine stays: screens taller than 1080 CSS px get a larger root, and TV mode multiplies it.
(() => {
  if (!window.GH) return;
  const html = document.documentElement; let size = 100;
  const clamp = (n) => Math.min(160, Math.max(80, Math.round(Number(n) / 10) * 10 || 100));
  // Automatic size: screens taller than 1080 CSS px get a larger root (capped), so text is not tiny on 1440p/4K monitors and TVs.
  const auto = () => { const h = (window.screen && window.screen.height) || 1080; return Math.min(1.5, Math.max(1, Math.round(h / 1080 * 20) / 20)); };
  function apply() { const tv = html.getAttribute('data-ui-scale') === 'tv'; html.style.setProperty('--ds-ui-scale', String((size / 100) * auto() * (tv ? 1.25 : 1))); }
  new MutationObserver(apply).observe(html, { attributes: true, attributeFilter: ['data-ui-scale'] });
  function load() { const d = (GH.state && GH.state.settings && GH.state.settings.display) || {}; size = clamp(d.uiSize || 100); apply(); }
  GH.onRender(() => { if (!load.done && GH.state) { load.done = true; load(); } });
  GH.uiSize = { get: () => size, set(n) { size = clamp(n); apply(); return GH.patchSettings({ display: { uiSize: size } }); } };
})();

// ---- Global bidi pass (QA) -------------------------------------------------
// VOICE rule 8: Latin words (RetroArch, BIOS, exe, F11, sizes, licenses) inside Arabic
// copy must sit in a <bdi> isolate, or the bidi algorithm can fling them to the wrong
// side of the sentence. Strings enter the DOM through many modules (some shared, some
// escaped with GH.esc so they cannot carry markup), so one DOM pass owns this globally:
// every text node that mixes Arabic and Latin gets each Latin run wrapped in
// <bdi dir="ltr">. Pure-Arabic and pure-Latin nodes are untouched, as is anything
// already inside a bdi or a dir="ltr" subtree. Runs on first render, on every
// GH.onRender, and on later DOM insertions (toasts, dialogs, lazy lists).
(() => {
  if (!window.GH) return;
  const AR = /[\u0600-\u06FF]/, HAS_LAT = /[A-Za-z]/;
  const LATRUN = /[A-Za-z0-9©®™&+\-.\/_()]*[A-Za-z][A-Za-z0-9©®™&+\-.\/_() ]*[A-Za-z0-9©®™&+\-.\/_)]|[A-Za-z]/g;
  const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT', 'OPTION', 'SELECT', 'BDI', 'CODE', 'PRE']);
  const skipSubtree = (el) => {
    for (let n = el; n; n = n.parentElement) {
      if (SKIP_TAGS.has(n.tagName)) return true;
      if (n.getAttribute && n.getAttribute('dir') === 'ltr') return true;
    }
    return false;
  };
  const wrapNode = (node) => {
    const txt = node.nodeValue;
    if (!txt || !AR.test(txt) || !HAS_LAT.test(txt)) return;
    const parent = node.parentElement;
    if (!parent || skipSubtree(parent)) return;
    const frag = document.createDocumentFragment();
    let last = 0, m, changed = false;
    LATRUN.lastIndex = 0;
    while ((m = LATRUN.exec(txt))) {
      const run = m[0].trim();
      if (!run || !HAS_LAT.test(run)) continue;
      const start = m.index + (m[0].length - m[0].trimStart().length);
      const end = m.index + m[0].trimEnd().length;
      if (start > last) frag.appendChild(document.createTextNode(txt.slice(last, start)));
      const bdi = document.createElement('bdi');
      bdi.setAttribute('dir', 'ltr');
      bdi.textContent = txt.slice(start, end);
      frag.appendChild(bdi);
      last = end; changed = true;
    }
    if (!changed) return;
    if (last < txt.length) frag.appendChild(document.createTextNode(txt.slice(last)));
    parent.replaceChild(frag, node);
  };
  const walk = (root) => {
    if (!root) return;
    const base = root.nodeType === 1 ? root : (root.parentElement || document.body);
    if (skipSubtree(base)) return;
    const w = document.createTreeWalker(base, NodeFilter.SHOW_TEXT);
    let n, batch = [];
    while ((n = w.nextNode())) batch.push(n);
    for (const t of batch) wrapNode(t);
  };
  const safeWalk = (root) => { try { walk(root || document.body); } catch (e) { /* never break the app over bidi */ } };
  if (document.body) safeWalk(document.body);
  else document.addEventListener('DOMContentLoaded', () => safeWalk(document.body));
  // the shell and views render async after first paint; catch them with a few retries
  for (const ms of [50, 200, 600, 1500]) setTimeout(() => safeWalk(document.body), ms);
  GH.onRender(() => safeWalk(document.getElementById('content') || document.body));
  new MutationObserver((muts) => {
    for (const mu of muts) {
      for (const ad of mu.addedNodes) {
        if (ad.nodeType === 1 && !skipSubtree(ad)) safeWalk(ad);
        else if (ad.nodeType === 3) safeWalk(ad.parentElement || document.body);
      }
    }
  }).observe(document.documentElement, { childList: true, subtree: true });
  GH.isolateBidi = walk; // exposed for tests and the QA hook
})();
