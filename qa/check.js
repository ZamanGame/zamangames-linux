// qa/check.js — Helper C. Automatic UI checks for the Zaman Games QA matrix.
// Two halves:
//   pageSource  - string evaluated INSIDE the page (executeJavaScript). Reads window.__QA_CTX.
//                 Implements checks (a)(b)(c-rem)(d)(e)(f)(g)(h)(i)(j) from BRIEF-C.md plus
//                 the dialog checks the parent asked for (style probe, accent buttons, overflow).
//   scanSources - Node-side scan of the CSS/JS/HTML sources for hardcoded px (check c source part)
//                 and banned-style declarations, with file:line evidence.
// Owns nothing outside qa/. Reads src/ only.
'use strict';

const pageSource = `(async () => {
  const ctx = window.__QA_CTX || {};
  const findings = [];
  const seen = new Map();
  const add = (check, severity, message, extra) => {
    const key = check + '|' + severity + '|' + message;
    if (seen.has(key)) { seen.get(key).count++; return; }
    const f = Object.assign({ check, severity, message, count: 1 }, extra || {});
    seen.set(key, f); findings.push(f);
  };
  const vw = window.innerWidth, vh = window.innerHeight, dpr = window.devicePixelRatio;
  const rootPx = parseFloat(getComputedStyle(document.documentElement).fontSize);

  const isVisible = (el) => {
    if (!(el instanceof Element)) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const sel = (el) => {
    if (!el || !el.tagName) return '(unknown)';
    const parts = [];
    let n = el;
    while (n && n.tagName && parts.length < 4) {
      let p = n.tagName.toLowerCase();
      if (n.id) { p += '#' + n.id; parts.unshift(p); break; }
      const cls = (n.className && typeof n.className === 'string') ? n.className.trim().split(/\\s+/).slice(0, 2).join('.') : '';
      if (cls) p += '.' + cls;
      const parent = n.parentElement;
      if (parent) {
        const same = [...parent.children].filter(c => c.tagName === n.tagName);
        if (same.length > 1) p += ':nth-of-type(' + (same.indexOf(n) + 1) + ')';
      }
      parts.unshift(p); n = parent;
    }
    return parts.join(' > ');
  };
  const textOf = (el) => {
    let s = '';
    for (const n of el.childNodes) if (n.nodeType === 3) s += n.textContent;
    return s;
  };
  // dialog-scoped runs only look inside the dialog (the page behind it is checked on its own screen)
  const scopeRoot = ctx.dialogSelector ? (document.querySelector(ctx.dialogSelector) || document.body) : document.body;
  const visibleTextEls = () => {
    const out = [];
    const walker = document.createTreeWalker(scopeRoot, NodeFilter.SHOW_ELEMENT);
    let n;
    while ((n = walker.nextNode())) {
      if (!isVisible(n)) continue;
      const t = textOf(n).trim();
      if (t) out.push({ el: n, text: t });
    }
    return out;
  };
  const clip = (s, n) => (s.length > n ? s.slice(0, n) + '…' : s);
  const parseColor = (str) => {
    const m = /rgba?\\(([^)]+)\\)/.exec(str || '');
    if (!m) return null;
    const p = m[1].split(',').map(x => parseFloat(x));
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  };
  const composite = (over, under) => ({
    r: over.r * over.a + under.r * (1 - over.a),
    g: over.g * over.a + under.g * (1 - over.a),
    b: over.b * over.a + under.b * (1 - over.a),
    a: over.a + under.a * (1 - over.a),
  });
  const PAGE_BG = { r: 2, g: 24, b: 63, a: 1 }; // --ds-bg fallback
  const effectiveBg = (el) => {
    const layers = [];
    let node = el, gradientBg = false;
    while (node && node !== document.documentElement) {
      const c = getComputedStyle(node);
      if (c.backgroundImage && c.backgroundImage.includes('gradient')) { gradientBg = true; break; }
      const col = parseColor(c.backgroundColor);
      if (col && col.a > 0.02) layers.push(col);
      node = node.parentElement;
    }
    if (gradientBg) return { bg: null, gradientBg: true };
    let bg = PAGE_BG;
    for (let i = layers.length - 1; i >= 0; i--) bg = composite(layers[i], bg);
    return { bg, gradientBg: false };
  };
  const luminance = ({ r, g, b }) => {
    const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const contrast = (fg, bg) => {
    const l1 = luminance(fg), l2 = luminance(bg);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  };
  // true when some ancestor clips horizontal overflow (rails, carousels, scroll containers)
  const isClippedX = (el) => {
    let n = el.parentElement;
    while (n && n !== document.body) {
      const o = getComputedStyle(n).overflowX;
      if (o === 'hidden' || o === 'auto' || o === 'scroll' || o === 'clip') return true;
      n = n.parentElement;
    }
    return false;
  };

  const all = [...scopeRoot.querySelectorAll('*')].filter(isVisible);
  const scopeNote = ctx.scope ? ' (scope: ' + ctx.scope + ')' : '';

  // ---- (a) horizontal overflow / clipping ----
  const de = document.documentElement;
  const docOver = Math.max(de.scrollWidth - de.clientWidth, document.body ? document.body.scrollWidth - de.clientWidth : 0);
  if (docOver > 1) add('a-overflow', 'fail', 'document is ' + docOver + 'px wider than the viewport' + scopeNote, { value: docOver });
  let overN = 0;
  for (const el of all) {
    if (overN >= 12) break;
    const r = el.getBoundingClientRect();
    if ((r.right > vw + 1 || r.left < -1) && !isClippedX(el)) {
      overN++;
      add('a-overflow', 'fail', sel(el) + ' sticks out horizontally and is not clipped by any ancestor (left ' + r.left.toFixed(1) + ', right ' + r.right.toFixed(1) + ', viewport ' + vw + ')' + scopeNote, { selector: sel(el) });
    }
  }

  const texts = visibleTextEls();

  // Big Picture exemption: while body.bp is up, the desk app behind the #f4bp overlay is fully
  // occluded, and the overlay is a 10-foot UI on tv.css's own vh-based root scale (tv.css is
  // exempt from the desk type scale in the source scan for the same reason). During Big Picture
  // the min-font and type-scale checks stand down, and contrast runs only on overlay elements.
  const bpOn = !!(document.body && document.body.classList.contains('bp'));
  const inBp = (el) => !!(el && el.closest && el.closest('#f4bp'));

  // ---- (b) no font under 12 CSS px (hard requirement measured at 1366) ----
  for (const { el } of texts) {
    if (bpOn) break; // 10-foot scale owns sizing while the overlay is up
    const fs = parseFloat(getComputedStyle(el).fontSize);
    if (fs < 11.5) add('b-min-font', vw <= 1400 ? 'fail' : 'warn', sel(el) + ' computes to font-size ' + fs.toFixed(1) + 'px (< 12px)', { selector: sel(el), value: fs });
  }

  // ---- (c2) computed font sizes must sit on the rem type scale ----
  // Scale tokens: 12/13/14/16/20/24/32 -> rem .75/.8125/.875/1/1.25/1.5/2
  const SCALE = [0.75, 0.8125, 0.875, 1, 1.25, 1.5, 2];
  for (const { el } of texts) {
    if (bpOn) break; // tv.css uses its own vh-based scale in Big Picture
    const fs = parseFloat(getComputedStyle(el).fontSize);
    const ratio = fs / rootPx;
    const ok = SCALE.some(s => Math.abs(s * rootPx - fs) < 0.6);
    if (!ok) add('c-off-scale', 'fail', sel(el) + ' font-size ' + fs.toFixed(1) + 'px is not on the rem scale (ratio ' + ratio.toFixed(3) + ' of root ' + rootPx + 'px)', { selector: sel(el), value: fs });
  }

  // ---- (d) raster <img> rendered larger than natural size x dpr (blurry) ----
  for (const img of scopeRoot.querySelectorAll('img')) {
    if (!isVisible(img)) continue;
    const src = (img.currentSrc || img.src || '').split('?')[0];
    if (/\\.svg$/i.test(src)) continue;
    if (!img.naturalWidth) { add('d-img', 'warn', sel(img) + ' has no loaded raster data (' + clip(src.split('/').pop(), 60) + ')', { selector: sel(img) }); continue; }
    const r = img.getBoundingClientRect();
    if (img.naturalWidth < r.width * dpr - 1 || img.naturalHeight < r.height * dpr - 1) {
      add('d-img-blur', 'fail', sel(img) + ' renders ' + r.width.toFixed(0) + 'x' + r.height.toFixed(0) + ' CSS px @' + dpr + ' but source is only ' + img.naturalWidth + 'x' + img.naturalHeight + ' (' + clip(src.split('/').pop(), 60) + ')', { selector: sel(img) });
    }
  }

  // ---- (e) emoji in visible text ----
  const EMOJI = /[\\u{1F000}-\\u{1FAFF}\\u{2600}-\\u{27BF}\\u{2B00}-\\u{2BFF}\\u{25A0}-\\u{25FF}\\u{FE0F}]/u;
  for (const { el, text } of texts) {
    if (EMOJI.test(text)) add('e-emoji', 'fail', sel(el) + ' shows emoji/symbol text: "' + clip(text.trim(), 60) + '"', { selector: sel(el) });
  }

  // ---- (f) banned styles in computed CSS: gradients, box-shadow, text-shadow, backdrop-filter ----
  let gradN = 0, bsN = 0, tsN = 0, bfN = 0;
  for (const el of all) {
    const cs = getComputedStyle(el);
    if (cs.backgroundImage && cs.backgroundImage.includes('gradient') && gradN < 10) { gradN++; add('f-gradient', 'fail', sel(el) + ' uses ' + clip(cs.backgroundImage, 70), { selector: sel(el) }); }
    if (cs.boxShadow && cs.boxShadow !== 'none' && bsN < 10) {
      bsN++;
      // a shadow whose every layer is fully transparent is invisible: warn, not fail
      const transparent = /(rgba\\([^)]*,\\s*0\\s*\\)|color\\(srgb\\s+[\\d.]+\\s+[\\d.]+\\s+[\\d.]+\\s*\\/\\s*0\\s*\\))/.test(cs.boxShadow) && !/rgba\\([^)]*,\\s*0\\.[1-9]/.test(cs.boxShadow);
      add('f-box-shadow', transparent ? 'warn' : 'fail', sel(el) + ' has box-shadow: ' + clip(cs.boxShadow, 70), { selector: sel(el) });
    }
    if (cs.textShadow && cs.textShadow !== 'none' && tsN < 10) { tsN++; add('f-text-shadow', 'fail', sel(el) + ' has text-shadow: ' + clip(cs.textShadow, 70), { selector: sel(el) }); }
    if (cs.backdropFilter && cs.backdropFilter !== 'none' && bfN < 10) { bfN++; add('f-backdrop', 'fail', sel(el) + ' has backdrop-filter: ' + cs.backdropFilter, { selector: sel(el) }); }
  }

  // ---- (g) text contrast below 4.5:1 (backgrounds alpha-composited onto the page bg) ----
  let contrN = 0, contrUnverifiable = 0;
  for (const { el } of texts) {
    if (bpOn && !inBp(el)) continue; // fully occluded behind the Big Picture overlay
    if (contrN >= 15) break;
    const cs = getComputedStyle(el);
    const fg = parseColor(cs.color);
    if (!fg) continue;
    const { bg, gradientBg } = effectiveBg(el);
    if (gradientBg) { contrUnverifiable++; continue; }
    const ratio = contrast(fg, bg);
    if (ratio < 4.5) {
      contrN++;
      add('g-contrast', 'fail', sel(el) + ' contrast ' + ratio.toFixed(2) + ':1 (text ' + cs.color + ' on composited rgb(' + [bg.r, bg.g, bg.b].map(Math.round).join(',') + '))', { selector: sel(el), value: ratio.toFixed(2) });
    }
  }
  if (contrUnverifiable) add('g-contrast', 'info', contrUnverifiable + ' text element(s) sit on a gradient background; contrast there could not be computed');

  // ---- (h) Latin words inside Arabic text without a bidi isolate ----
  const AR = /[\\u0600-\\u06FF]/, LAT = /[A-Za-z]/;
  for (const { el, text } of texts) {
    if (AR.test(text) && LAT.test(text)) add('h-bidi', 'fail', sel(el) + ' mixes Arabic and Latin in one text node: "' + clip(text.trim(), 70) + '"', { selector: sel(el) });
  }

  // ---- (i) focus outline visible on the focused element ----
  if (ctx.checkFocus !== false) {
    const focusables = [...scopeRoot.querySelectorAll('button, input, select, a[href], [tabindex]:not([tabindex="-1"])')].filter(isVisible);
    if (!focusables.length) add('i-focus', 'warn', 'no focusable element found on this screen');
    else {
      const f = focusables[0];
      f.focus();
      await new Promise(r => setTimeout(r, 60));
      const ae = document.activeElement;
      const cs = getComputedStyle(ae);
      const hasOutline = cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0;
      if (!hasOutline) add('i-focus', 'fail', 'focused ' + sel(ae) + ' shows no outline (outline: ' + cs.outlineWidth + ' ' + cs.outlineStyle + '; :focus-visible=' + ae.matches(':focus-visible') + ')', { selector: sel(ae) });
    }
  }

  // ---- (j) banned copy ----
  for (const { el, text } of texts) {
    if (text.includes('محاكي')) add('j-banned-word', 'fail', sel(el) + ' uses the banned word "محاكي": "' + clip(text.trim(), 60) + '"', { selector: sel(el) });
    if (text.includes('ما محتاجه منك')) add('j-banned-word', 'fail', sel(el) + ' uses the banned phrase "ما محتاجه منك"', { selector: sel(el) });
    if (AR.test(text) && text.includes('!')) add('j-exclamation', 'fail', sel(el) + ' Arabic copy contains an exclamation mark: "' + clip(text.trim(), 60) + '"', { selector: sel(el) });
  }

  // ---- dialog extras (parent request): style probe + accent buttons ----
  const dialog = ctx.dialogSelector ? document.querySelector(ctx.dialogSelector) : null;
  let dialogProbe = null;
  if (dialog) {
    // The selector often points at the dialog BODY (e.g. #c1-setup); walk up to the
    // shared dialog chrome so footer actions (the primary button) are probed too.
    const inner = dialog.closest('.ds-dialog, #modal, .dlg') || dialog.querySelector('.dlg, .f3-dlg, .c1-dlg, .ds-dialog, [role="dialog"]') || dialog;
    const cs = getComputedStyle(inner);
    const btns = [...inner.querySelectorAll('button')].filter(isVisible);
    const accentBtns = btns.filter(b => {
      const c = parseColor(getComputedStyle(b).backgroundColor);
      return c && Math.abs(c.r - 4) < 30 && Math.abs(c.g - 101) < 40 && Math.abs(c.b - 166) < 45;
    });
    if (accentBtns.length > 1) add('dlg-accent', 'fail', accentBtns.length + ' buttons use the accent color; only the primary button may: ' + accentBtns.map(b => clip(b.textContent.trim(), 30)).join(' | '));
    if (accentBtns.length === 0) add('dlg-accent', 'warn', 'no button uses the accent color; the primary action should');
    dialogProbe = {
      container: sel(inner),
      backgroundColor: cs.backgroundColor,
      border: cs.border,
      borderRadius: cs.borderRadius,
      fontFamily: cs.fontFamily.slice(0, 60),
      color: cs.color,
      buttons: btns.map(b => ({ label: clip(b.textContent.trim(), 30), bg: getComputedStyle(b).backgroundColor, cls: typeof b.className === 'string' ? b.className : '' })),
      accentButtonCount: accentBtns.length,
    };
  }

  return {
    screen: ctx.screen || '', tag: ctx.tag || '',
    viewport: { w: vw, h: vh, dpr, rootPx },
    counts: { elements: all.length, textElements: texts.length },
    findings, dialogProbe,
  };
})()`;

// ---- Node-side source scan (check c source part + inline-style px) ----
function scanSources(rootDir) {
  const fs = require('fs');
  const path = require('path');
  const findings = [];
  const add = (check, severity, file, line, message) => findings.push({ check, severity, file, line, message });

  const cssFiles = [];
  const walk = (dir) => {
    for (const name of fs.readdirSync(dir)) {
      const p = path.join(dir, name);
      const st = fs.statSync(p);
      if (st.isDirectory()) { if (name !== 'assets' && name !== 'lib' && name !== 'data') walk(p); continue; }
      if (/\.css$/.test(name)) cssFiles.push(p);
    }
  };
  walk(path.join(rootDir, 'src'));

  // px lengths in CSS. Allowed: 0/1px/2px hairlines and @media conditions.
  for (const file of cssFiles) {
    const rel = path.relative(rootDir, file);
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    let inComment = false;
    lines.forEach((line, i) => {
      let out = '';
      for (let k = 0; k < line.length; k++) {
        if (inComment) { if (line[k] === '*' && line[k + 1] === '/') { inComment = false; k++; } continue; }
        if (line[k] === '/' && line[k + 1] === '*') { inComment = true; k++; continue; }
        out += line[k];
      }
      let text = out;
      if (!inComment && /@media/.test(text)) return; // media-query conditions may use px
      if (/--ds-root\s*:/.test(text)) return; // the rem scale base is defined in px by design
      text = text.replace(/\b(max|min|clamp)\([^)]*\)/g, ''); // 12px floors inside max()/clamp() are minimums, not fixed sizes
      const re = /(-?\d*\.?\d+)px/g;
      let m;
      while ((m = re.exec(text))) {
        const v = parseFloat(m[1]);
        if (Math.abs(v) <= 2) continue; // hairlines / zero (either sign)
        add('c-px-in-css', 'fail', rel, i + 1, 'hardcoded ' + m[0] + ' in: ' + text.trim().slice(0, 90));
      }
      if (/linear-gradient|radial-gradient/.test(text)) add('f-gradient-src', 'info', rel, i + 1, 'gradient declaration: ' + text.trim().slice(0, 90));
      if (/box-shadow\s*:/.test(text) && !/:\s*none/.test(text)) add('f-box-shadow-src', 'info', rel, i + 1, 'box-shadow declaration: ' + text.trim().slice(0, 90));
      if (/text-shadow\s*:/.test(text) && !/:\s*none/.test(text)) add('f-text-shadow-src', 'info', rel, i + 1, 'text-shadow declaration: ' + text.trim().slice(0, 90));
      if (/backdrop-filter\s*:/.test(text) && !/:\s*none/.test(text)) add('f-backdrop-src', 'info', rel, i + 1, 'backdrop-filter declaration: ' + text.trim().slice(0, 90));
    });
  }

  // px inside inline styles in JS/HTML (spec: no px in inline styles either)
  const jsFiles = [];
  const walkJs = (dir) => {
    for (const name of fs.readdirSync(dir)) {
      const p = path.join(dir, name);
      const st = fs.statSync(p);
      if (st.isDirectory()) { if (name !== 'assets' && name !== 'lib' && name !== 'data') walkJs(p); continue; }
      if (/\.(js|html)$/.test(name)) jsFiles.push(p);
    }
  };
  walkJs(path.join(rootDir, 'src'));
  for (const file of jsFiles) {
    const rel = path.relative(rootDir, file);
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    lines.forEach((line, i) => {
      const styleRe = /style(?:="|\.cssText\s*=\s*"|\.[a-zA-Z]+\s*=\s*['"])([^'"]*?\dpx[^'"]*?)["']/g;
      let m;
      while ((m = styleRe.exec(line))) {
        const px = m[1].match(/\d*\.?\d+px/g) || [];
        const bad = px.filter(x => !/^(0|1|2)px$/.test(x));
        if (bad.length) add('c-px-inline', 'fail', rel, i + 1, 'inline style with ' + bad.join(', ') + ': ' + line.trim().slice(0, 100));
      }
    });
  }
  return findings;
}

module.exports = { pageSource, scanSources };
