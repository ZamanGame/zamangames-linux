// F4: input layer (gamepad remap + hints, keyboard, accessibility, reduced motion).
// Pure logic is exported for unit tests (tests/f4-input.test.js); the rest runs in the renderer via window.GH.
(function (root) {
  'use strict';
  const ACTIONS = ['confirm', 'back', 'play', 'fav', 'prev', 'next', 'search', 'menu'];
  const DEFAULT_MAP = { confirm: 0, back: 1, play: 2, fav: 3, prev: 4, next: 5, search: 8, menu: 9 };
  const BTN_NAMES = {
    xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'LS', 'RS', 'D-Pad Up', 'D-Pad Down', 'D-Pad Left', 'D-Pad Right'],
    ps: ['Cross', 'Circle', 'Square', 'Triangle', 'L1', 'R1', 'L2', 'R2', 'Share', 'Options', 'L3', 'R3', 'D-Pad Up', 'D-Pad Down', 'D-Pad Left', 'D-Pad Right'],
    // Generic pads: letters are not reliable (Nintendo and 8BitDo swap them), so name the buttons by position.
    generic: ['Bottom', 'Right', 'Left', 'Top', 'L1', 'R1', 'L2', 'R2', 'Select', 'Start', 'L3', 'R3', 'D-Pad Up', 'D-Pad Down', 'D-Pad Left', 'D-Pad Right'],
  };
  const LAYOUTS = ['xbox', 'ps', 'generic'];
  const DIRS = ['up', 'down', 'left', 'right'];
  const DIR_BTN = { up: 12, down: 13, left: 14, right: 15 };

  function detectLayout(id) {
    const s = String(id || '');
    if (/054c|playstation|dualshock|dualsense|ps[345]\b/i.test(s)) return 'ps';
    if (!s || /xbox|xinput|045e|microsoft/i.test(s)) return 'xbox'; // no pad yet: Xbox letters are the default for hints
    return 'generic'; // any other named pad: positional names, so the hint never lies about the letter
  }
  function sanitizeMap(m, raw) { // raw = pad without the standard mapping: buttons 12-15 are ordinary buttons there
    const out = { ...DEFAULT_MAP };
    if (m && typeof m === 'object') for (const a of ACTIONS) if (Number.isInteger(m[a]) && m[a] >= 0 && m[a] < 32 && (raw || !(m[a] >= 12 && m[a] <= 15))) out[a] = m[a];
    return out;
  }
  function buttonName(layout, idx) { return (BTN_NAMES[layout] || BTN_NAMES.xbox)[idx] || ('#' + idx); }
  // Apply "swap confirm/back" (Nintendo / Japanese layout) on top of a map.
  function effectiveMap(map, swap, raw) {
    const m = sanitizeMap(map, raw);
    if (swap) { const c = m.confirm; m.confirm = m.back; m.back = c; }
    return m;
  }
  // Logical index step for horizontal moves. Screen-left is index+1 in RTL because the first item sits on the right.
  function stepIndex(i, len, dir, rtl) {
    if (!len) return -1;
    const delta = (dir === 'right' ? 1 : -1) * (rtl ? -1 : 1);
    return Math.max(0, Math.min(len - 1, i + delta));
  }
  // Pad snapshot -> set of pressed logical names (directions + raw button indexes).
  function snapshot(pad, dead) {
    const d = dead || 0.55, b = (pad && pad.buttons) || [], ax = (pad && pad.axes) || [];
    const on = i => !!(b[i] && (b[i].pressed || b[i] === true));
    return {
      up: on(12) || ax[1] < -d, down: on(13) || ax[1] > d, left: on(14) || ax[0] < -d, right: on(15) || ax[0] > d,
      // right stick: scroll long lists (shelf up/down, page left/right)
      sUp: ax[3] < -d, sDown: ax[3] > d, sLeft: ax[2] < -d, sRight: ax[2] > d,
      btn: Array.from({ length: Math.max(b.length, 16) }, (_, i) => on(i)),
    };
  }
  // Edge + auto-repeat tracker for directions. Returns list of actions to fire at time `now` (ms).
  // Holding a direction for a long time speeds up: after `accelAfter` ms the repeat interval drops to `fast` (long lists).
  const SCROLL = { sUp: 'scrollUp', sDown: 'scrollDown', sLeft: 'scrollLeft', sRight: 'scrollRight' };
  function makeRepeater(first = 400, every = 110, fast = 55, accelAfter = 1200) {
    const heldSince = {}, last = {};
    return function tick(snap, prevBtn, map, now) {
      const out = [];
      for (const d of DIRS.concat(Object.keys(SCROLL))) {
        const name = SCROLL[d] || d;
        if (snap[d]) {
          if (heldSince[d] == null) { heldSince[d] = now; last[d] = now; out.push(name); }
          else if (now - heldSince[d] >= first && now - last[d] >= (now - heldSince[d] >= accelAfter ? fast : every)) { last[d] = now; out.push(name); }
        } else { heldSince[d] = null; }
      }
      for (const a of ACTIONS) { const i = map[a]; if (snap.btn[i] && !(prevBtn && prevBtn[i])) out.push(a); }
      return out;
    };
  }
  function keyToAction(key) {
    return ({ ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'confirm', ' ': 'confirm', Escape: 'back', Backspace: 'back',
      p: 'play', P: 'play', f: 'fav', F: 'fav', '/': 'search', s: 'search', S: 'search', PageUp: 'prev', PageDown: 'next', F10: 'menu' })[key] || null;
  }
  const api = { ACTIONS, DEFAULT_MAP, DIR_BTN, LAYOUTS, SCROLL, detectLayout, sanitizeMap, buttonName, effectiveMap, stepIndex, snapshot, makeRepeater, keyToAction };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

  // ---------------- renderer part ----------------
  if (!root.GH) return;
  const GH = root.GH, doc = root.document;
  const LS = 'f4.input';
  const cfg = { map: { ...DEFAULT_MAP }, layout: 'auto', swap: false, motion: 'auto' };
  try { Object.assign(cfg, JSON.parse(root.localStorage.getItem(LS) || '{}')); } catch (e) { /* ignore */ }
  cfg.map = sanitizeMap(cfg.map, cfg.raw);
  const persist = () => {
    try { root.localStorage.setItem(LS, JSON.stringify(cfg)); } catch (e) { /* ignore */ }
    GH.patchSettings && GH.patchSettings({ f4: { input: { ...cfg } } });
  };

  Object.assign(I18N.ar, {
    padOn: (n) => `الدراع اتوصل${n ? ': ' + n : ''}`, padGone: 'الدراع اتفصل',
    f4Title: 'الدراع', f4Pad: 'الدراع', f4NoPad: 'مش شايف دراع (دوس أي زرار عليه)', f4Layout: 'شكل الأزرار', f4Auto: 'تلقائي',
    f4Xbox: 'إكس بوكس', f4Ps: 'بلايستيشن', f4Swap: 'بدّل زرار موافق ورجوع (A/B)', f4Motion: 'حركة الشاشة', f4MotionAuto: 'زي الويندوز', f4MotionReduce: 'حركة أقل', f4MotionFull: 'حركة كاملة',
    f4Remap: 'غيّر الأزرار', f4Press: 'دوس زرار على الدراع...', f4Change: 'غيّر', f4Reset: 'رجّعه زي ما كان',
    f4a_confirm: 'اختيار', f4a_back: 'رجوع', f4a_play: 'العب', f4a_fav: 'مفضلة', f4a_prev: 'ورا', f4a_next: 'قدام', f4a_search: 'بحث', f4a_menu: 'اخرج', f4a_shelf: 'صف تاني', f4a_move: 'حرّك', f4a_header: 'فوق', f4Generic: 'دراع تاني',
    f4Shelf: 'صف', f4Recent: 'كمّل لعب', f4Favs: 'المفضلة', f4Results: 'نتيجة البحث', f4NoResults: 'مالقيتش حاجة', f4Close: 'قفل', f4Keyboard: 'الكيبورد',
    f4Space: 'مسافة', f4Del: 'امسح', f4Done: 'تمام', f4Lang: 'عربي/EN', f4Hint: 'الأسهم تتحرك · Enter تفاصيل · P العب · F مفضلة · / بحث · Esc اخرج',
    f4Played: 'وقت اللعب', f4Last: 'آخر مرة', f4Items: n => (n === 1 ? 'لعبة واحدة' : n === 2 ? 'لعبتين' : n >= 3 && n <= 10 ? `${n} ألعاب` : `${n} لعبة`), f4Focused: 'مختار', f4Empty: 'لسه مفيش ألعاب. اختار فولدر الألعاب من الإعدادات وأنا أجيبهالك.', f4Exit: 'اخرج من وضع التليفزيون',
  });
  Object.assign(I18N.en, {
    padOn: (n) => `Controller connected${n ? ': ' + n : ''}`, padGone: 'Controller disconnected',
    f4Title: 'Gamepad and accessibility', f4Pad: 'Controller', f4NoPad: 'No gamepad connected (press any button)', f4Layout: 'Button style', f4Auto: 'Auto',
    f4Xbox: 'Xbox', f4Ps: 'PlayStation', f4Swap: 'Swap confirm and back (A/B)', f4Motion: 'Motion', f4MotionAuto: 'Follow system', f4MotionReduce: 'Reduce motion', f4MotionFull: 'Full motion',
    f4Remap: 'Remap buttons', f4Press: 'Press a gamepad button...', f4Change: 'Change', f4Reset: 'Reset to default',
    f4a_confirm: 'Select', f4a_back: 'Back', f4a_play: 'Play', f4a_fav: 'Favorite', f4a_prev: 'Back a page', f4a_next: 'Forward a page', f4a_search: 'Search', f4a_menu: 'Exit', f4a_shelf: 'Other shelf', f4a_move: 'Move', f4a_header: 'Top bar', f4Generic: 'Other controller',
    f4Shelf: 'Shelf', f4Recent: 'Continue playing', f4Favs: 'Favorites', f4Results: 'Search results', f4NoResults: 'No results', f4Close: 'Close', f4Keyboard: 'Keyboard',
    f4Space: 'Space', f4Del: 'Delete', f4Done: 'Done', f4Lang: 'AR/EN', f4Hint: 'Arrows move · Enter details · P play · F favorite · / search · Esc exit',
    f4Played: 'Play time', f4Last: 'Last played', f4Items: n => `${n} games`, f4Focused: 'selected', f4Empty: 'No games yet. Add a games folder in Settings.', f4Exit: 'Exit Big Picture',
  });
  const T = k => GH.t(k);
  const isRtl = () => doc.documentElement.dir === 'rtl';
  const bpActive = () => doc.body.classList.contains('bp');
  const modalEl = () => doc.getElementById('modal');
  const modalOpen = () => !modalEl().classList.contains('hidden');

  // ---- reduced motion ----
  function applyMotion() {
    const sys = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const reduce = cfg.motion === 'reduce' || (cfg.motion === 'auto' && sys);
    doc.documentElement.classList.toggle('f4-reduce', !!reduce);
  }
  if (root.matchMedia) { const mq = root.matchMedia('(prefers-reduced-motion: reduce)'); (mq.addEventListener ? mq.addEventListener('change', applyMotion) : 0); }

  // ---- device + layout tracking ----
  let device = 'key', padId = '', realPad = null, injected = null, padHere = false;
  // Plain pad name for the UI: drop the browser's technical suffixes ("(STANDARD GAMEPAD)", "(Vendor: 054c Product: 09cc)").
  const cleanPad = (id) => String(id || '').replace(/\([^)]*(?:standard gamepad|vendor:)[^)]*\)/ig, '').replace(/\s+/g, ' ').trim();
  const layout = () => cfg.layout === 'auto' ? detectLayout(padId) : cfg.layout;
  const eff = () => effectiveMap(cfg.map, cfg.swap, cfg.raw);
  const listeners = new Set();
  let target = null; // Big Picture registers here
  const input = GH.input = {
    cfg, layout, ACTIONS, DEFAULT_MAP,
    get device() { return device; }, get padId() { return padId; }, get connected() { return padHere; }, livePad() { if (injected) return injected; if (!origGet) return null; try { return [...origGet()].find(Boolean) || null; } catch (e) { return null; } }, get padName() { return cleanPad(padId); }, get padFamily() { return layout(); },
    setTarget(t) { target = t; }, onChange(fn) { listeners.add(fn); },
    label(action) { return buttonName(layout(), eff()[action]); },
    keyLabel: { confirm: 'Enter', back: 'Esc', play: 'P', fav: 'F', prev: 'PgUp', next: 'PgDn', search: '/', menu: 'F10' },
    // Items: 'confirm' | ['prev', 'labelKey'] (action with its own label) | { pad: 'RS', key: 'Home', label: 'labelKey' } (fixed glyph).
    hintsHtml(items) {
      const pad = device === 'pad';
      return items.map(it => {
        const o = typeof it === 'string' ? { a: it } : Array.isArray(it) ? { a: it[0], label: it[1] } : it;
        const k = o.a ? (pad ? input.label(o.a) : input.keyLabel[o.a]) : (pad ? o.pad : o.key);
        if (k == null) return '';
        return `<span class="f4-hint"><kbd>${GH.esc(k)}</kbd> ${GH.esc(T(o.label || 'f4a_' + o.a))}</span>`;
      }).join('');
    },
    // Test hook: feed a synthetic pad snapshot {buttons:[idx,...pressed], axes:[x,y]} or null to release.
    inject(s) { injected = s ? { id: s.id || 'Xbox Controller (STANDARD GAMEPAD)', axes: s.axes || [0, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: (s.buttons || []).includes(i) })) } : null; },
    press(action) { dispatch(action); },
  };
  const fireChange = () => listeners.forEach(fn => { try { fn(); } catch (e) { console.error(e); } });

  // ---- action routing ----
  let synthetic = false;
  function synth(type, init) { synthetic = true; try { doc.dispatchEvent(new KeyboardEvent(type, { bubbles: true, cancelable: true, ...init })); } finally { synthetic = false; } }
  const DIRKEY = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' };
  function focusables(rootEl) {
    return [...rootEl.querySelectorAll('button,input,select,textarea,summary,a[href],[tabindex]:not([tabindex="-1"])')].filter(e => !e.disabled && e.offsetParent !== null);
  }
  function moveInside(rootEl, dir) {
    const els = focusables(rootEl); if (!els.length) return;
    const cur = els.indexOf(doc.activeElement); if (cur < 0) { els[0].focus(); return; }
    const r0 = els[cur].getBoundingClientRect(); let best = null, bd = 1e9;
    els.forEach((e, j) => {
      if (j === cur) return; const r = e.getBoundingClientRect();
      const dx = (r.left + r.width / 2) - (r0.left + r0.width / 2), dy = (r.top + r.height / 2) - (r0.top + r0.height / 2);
      const ok = dir === 'up' ? dy < -4 : dir === 'down' ? dy > 4 : dir === 'left' ? dx < -4 : dx > 4;
      if (!ok) return; const d = dir === 'up' || dir === 'down' ? Math.abs(dy) + Math.abs(dx) * 2 : Math.abs(dx) + Math.abs(dy) * 2; if (d < bd) { bd = d; best = e; }
    });
    if (!best) { // wrap vertically / fall back to document order so nothing is unreachable
      const k = dir === 'up' || dir === 'left' ? (cur - 1 + els.length) % els.length : (cur + 1) % els.length; best = els[k];
    }
    best.focus();
  }
  const dialogUp = () => !!(GH.dialog && GH.dialog.count() > 0);
  const topDialog = () => { const ls = doc.querySelectorAll('.ds-layer'); return ls[ls.length - 1] || null; };
  const scrollBox = (el, dir) => { if (el) el.scrollBy({ top: (dir === 'scrollDown' ? 1 : -1) * el.clientHeight * 0.7, behavior: doc.documentElement.classList.contains('f4-reduce') ? 'auto' : 'smooth' }); };
  // Dialogs (GH.dialog): the pad drives the same keys the dialog already understands. Back always has a way out.
  function dialogAct(action) {
    const layer = topDialog(); if (!layer) return;
    const a = doc.activeElement;
    if ((action === 'up' || action === 'down') && a && a.tagName === 'SELECT') { // synthetic keys do not change a select, so the pad does it; left/right leave it
      const n = Math.max(0, Math.min(a.options.length - 1, a.selectedIndex + (action === 'down' ? 1 : -1)));
      if (n !== a.selectedIndex) { a.selectedIndex = n; a.dispatchEvent(new Event('input', { bubbles: true })); a.dispatchEvent(new Event('change', { bubbles: true })); }
      return;
    }
    if (DIRS.includes(action)) { synth('keydown', { key: DIRKEY[action] }); return; }
    if (action === 'scrollUp' || action === 'scrollDown') { scrollBox(layer.querySelector('.ds-body'), action); return; }
    if (action === 'prev' || action === 'next') { synth('keydown', { key: 'Tab', shiftKey: action === 'prev' }); return; }
    if (action === 'confirm') { if (a && layer.contains(a) && a !== layer) a.click(); else (layer.querySelector('.ds-btn--primary') || layer.querySelector('.ds-btn'))?.click(); return; }
    if (action === 'back' || action === 'menu') {
      const before = GH.dialog.count(); synth('keydown', { key: 'Escape' });
      // not dismissible (no close button): fall back to the dialog's own cancel button so B is never a dead end
      if (GH.dialog.count() === before) { const c = layer.querySelectorAll('.ds-foot .ds-btn--ghost'); (c[c.length - 1] || layer.querySelector('.ds-foot .ds-btn:not(.ds-btn--primary)'))?.click(); }
    }
  }
  // Pages without cards (needs, settings, home): move by position over everything visible, so every button is reachable.
  const hasCards = () => !!doc.querySelector('#content .card');
  function normalDirection(action) {
    const a = doc.activeElement, tag = a ? a.tagName : '';
    if (/^(INPUT|SELECT)$/.test(tag)) { if (action === 'down' || action === 'up') { a.blur(); } else if (tag === 'SELECT') moveInside(doc.getElementById('app') || doc.body, action); return; }
    const onCard = a && a.closest && a.closest('.card');
    if (hasCards() && (onCard || !a || a === doc.body)) { synth('keydown', { key: DIRKEY[action] }); return; }
    moveInside(doc.getElementById('app') || doc.body, action);
    const f = doc.activeElement; if (f && f.scrollIntoView) f.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function dispatch(action) {
    if (dialogUp()) return dialogAct(action);
    if (modalOpen()) { // legacy #modal: free focus movement, always closable (no trap)
      const m = modalEl();
      if (DIRS.includes(action)) { if (doc.activeElement && /^(INPUT|SELECT|TEXTAREA)$/.test(doc.activeElement.tagName) && (action === 'left' || action === 'right')) return; moveInside(m, action); }
      else if (action === 'confirm') { const a = doc.activeElement; if (a && m.contains(a) && a.tagName !== 'BODY') a.click(); else (m.querySelector('#mPlay') || m.querySelector('button'))?.click(); }
      else if (action === 'back') { synth('keydown', { key: 'Escape' }); }
      else if (action === 'play') m.querySelector('#mPlay')?.click();
      else if (action === 'fav') m.querySelector('#mFav')?.click();
      else if (action === 'menu') synth('keydown', { key: 'Escape' });
      return;
    }
    if (target && bpActive() && target.active()) { target.act(action); return; }
    // A screen with its own selection model (PS5 home rail, rail library) takes pad actions first,
    // so the d-pad moves its selection instead of wandering over every focusable element.
    if (GH.screenNav && (DIRS.includes(action) || action === 'confirm' || action === 'fav' || action === 'play')) {
      let handled = false; try { handled = GH.screenNav(action) === true; } catch (e) { handled = false; }
      if (handled) return;
    }
    // normal (non Big Picture) UI: reuse the core keyboard handlers
    if (DIRS.includes(action)) normalDirection(action);
    else if (action === 'scrollUp' || action === 'scrollDown') scrollBox(doc.getElementById('content') || doc.scrollingElement, action);
    else if (action === 'confirm') { const a = doc.activeElement; if (a && a.classList.contains('card')) synth('keydown', { key: 'Enter' }); else if (a && a !== doc.body && a.click) a.click(); }
    else if (action === 'back') synth('keydown', { key: 'Escape' });
    else if (action === 'fav') doc.activeElement?.closest?.('.card')?.querySelector('[data-fav]')?.click();
    else if (action === 'play') { const c = doc.activeElement?.closest?.('.card'); if (c) { GH.openModal(c.dataset.id); doc.getElementById('mPlay')?.click(); } }
    else if (action === 'search') doc.getElementById('search')?.focus();
    else if (action === 'menu') doc.getElementById('btnBp')?.click();
    else if (action === 'prev' || action === 'next') {
      const btns = [...doc.querySelectorAll('#nav .navbtn')], i = btns.findIndex(b => b.classList.contains('active'));
      const n = btns[Math.max(0, Math.min(btns.length - 1, (i < 0 ? 0 : i) + (action === 'next' ? 1 : -1)))]; n?.click();
      setTimeout(() => (doc.querySelector('#content .card') || doc.querySelector('#nav .navbtn.active'))?.focus(), 60);
    }
  }

  // ---- gamepad polling (replaces the core poll: core sees no pad so actions never double fire) ----
  const origGet = navigator.getGamepads ? navigator.getGamepads.bind(navigator) : null;
  try { Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [] }); } catch (e) { /* ignore */ }
  const repeater = makeRepeater(); let prevBtn = [], capture = null;
  function poll(now) {
    let pad = injected; if (!pad && origGet) { try { pad = [...origGet()].find(Boolean) || null; } catch (e) { pad = null; } }
    if (!!pad !== padHere) { // plug / unplug: the old per-screen polls cannot see pads (getGamepads is stubbed above), so this is the one source of truth
      padHere = !!pad;
      const plog = (ev, name) => { try { window.api.invoke('logs:event', { ev, name }); } catch (e) { /* none */ } };
      if (!pad) { plog('pad.disconnected'); padId = ''; device = 'key'; fireChange(); try { GH.toast(GH.t('padGone')); } catch (e) { /* none */ } }
      else { plog('pad.connected', cleanPad(pad.id)); try { GH.toast(GH.t('padOn')(cleanPad(pad.id))); } catch (e) { /* none */ } }
    }
    if (pad) {
      const snap = snapshot(pad);
      const any = snap.btn.some(Boolean) || snap.up || snap.down || snap.left || snap.right;
      if (padId !== pad.id) {
        padId = pad.id;
        // a newly connected pad decides raw mode itself: without the standard mapping its
        // buttons 12-15 are ordinary buttons (e.g. DualShock 3 raw puts the face buttons there)
        cfg.raw = pad.mapping !== 'standard'; cfg.map = sanitizeMap(cfg.map, cfg.raw);
        fireChange();
      }
      if (any && device !== 'pad') { device = 'pad'; fireChange(); }
      if (capture) {
        const i = snap.btn.findIndex((p, k) => p && !prevBtn[k] && (cfg.raw || !(k >= 12 && k <= 15)));
        if (i >= 0) { const c = capture; capture = null; c(i); }
        prevBtn = snap.btn;
      } else {
        const acts = repeater(snap, prevBtn, eff(), now); prevBtn = snap.btn;
        acts.forEach(dispatch);
      }
    } else if (padId) { padId = ''; prevBtn = []; fireChange(); }
    root.requestAnimationFrame(poll);
  }
  root.addEventListener('DOMContentLoaded', () => root.requestAnimationFrame(poll));

  // ---- keyboard in Big Picture (captured before core handlers) ----
  root.addEventListener('keydown', (e) => {
    if (synthetic) return;
    if (device !== 'key') { device = 'key'; fireChange(); }
    if (!bpActive() || modalOpen() || dialogUp() || !target || !target.active()) return;
    const typing = doc.activeElement && doc.activeElement.tagName === 'INPUT';
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (target.typing && target.typing()) { // on-screen keyboard open: physical keys type too
      if (e.key.length === 1) { e.preventDefault(); e.stopImmediatePropagation(); target.type(e.key); return; }
      if (e.key === 'Backspace') { e.preventDefault(); e.stopImmediatePropagation(); target.type('\b'); return; }
    }
    const a = keyToAction(e.key);
    if (typing) { if (e.key === 'Escape' || e.key === 'ArrowDown' || e.key === 'Enter') { /* fall through to target */ } else return; }
    if (!a) return;
    e.preventDefault(); e.stopImmediatePropagation(); target.act(a, e);
  }, true);
  root.addEventListener('mousemove', () => { if (device !== 'key') { device = 'key'; fireChange(); } }, { passive: true });

  // ---- screen-reader labels + dialog focus handling (works in normal and Big Picture mode) ----
  let lastFocus = null;
  doc.addEventListener('focusin', (e) => { if (!modalEl().contains(e.target)) lastFocus = e.target; });
  new MutationObserver(() => {
    const m = modalEl();
    if (!m.classList.contains('hidden')) {
      const d = m.querySelector('.dlg'); if (d) { d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); const h = d.querySelector('h1,h3'); if (h) { h.id = 'f4-dlg-title'; d.setAttribute('aria-labelledby', 'f4-dlg-title'); } }
    } else if (lastFocus) {
      const id = lastFocus.dataset && lastFocus.dataset.id; const el = lastFocus.isConnected ? lastFocus : (id && doc.querySelector(`[data-id="${CSS.escape(id)}"]`));
      if (el && el.focus) setTimeout(() => el.focus(), 0);
    }
  }).observe(modalEl(), { attributes: true, attributeFilter: ['class'] });

  function labelCore() {
    const S = GH.state; if (!S) return;
    doc.getElementById('search')?.setAttribute('aria-label', T('search'));
    doc.getElementById('nav')?.setAttribute('role', 'navigation');
    doc.getElementById('content')?.setAttribute('role', 'main');
    // One id->game map per render: a .find inside the per-card loop was O(cards x games)
    // and stalled every tab switch on a large library (the "not smooth" report).
    const byId = new Map(S.games.map(x => [x.id, x]));
    doc.querySelectorAll('.card').forEach(c => {
      const g = byId.get(c.dataset.id); if (!g) return;
      c.setAttribute('aria-label', `${g.title}, ${GH.sysName(g.system)}${g.fav ? ', ' + T('favorites') : ''}`);
    });
    doc.querySelectorAll('[data-fav]').forEach(b => { const on = b.classList.contains('on'); b.setAttribute('aria-label', T('favorites')); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
  }
  GH.onRender(() => { applyMotion(); labelCore(); });

  // ---- settings section: controller, remap, motion ----
  GH.registerSettingsSection('controls', () => {
    const opt = (v, cur, k) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${GH.esc(T(k))}</option>`;
    const rows = ACTIONS.map(a => `<div class="f4-row"><span>${GH.esc(T('f4a_' + a))}</span><kbd id="f4v-${a}">${GH.esc(input.label(a))}</kbd><button class="btn ghost sm" data-f4-remap="${a}">${GH.esc(T('f4Change'))}</button></div>`).join('');
    return {
      html: `<div class="panel f4-panel"><h3>${GH.esc(T('f4Title'))}</h3>
        <p class="f4-pad-status" id="f4Status" role="status" aria-live="polite"></p>
        <div class="f4-row"><label for="f4Layout">${GH.esc(T('f4Layout'))}</label><select id="f4Layout">${opt('auto', cfg.layout, 'f4Auto')}${opt('xbox', cfg.layout, 'f4Xbox')}${opt('ps', cfg.layout, 'f4Ps')}${opt('generic', cfg.layout, 'f4Generic')}</select></div>
        <label class="toggle"><input type="checkbox" id="f4Swap" ${cfg.swap ? 'checked' : ''}> ${GH.esc(T('f4Swap'))}</label>
        <div class="f4-row"><label for="f4Motion">${GH.esc(T('f4Motion'))}</label><select id="f4Motion">${opt('auto', cfg.motion, 'f4MotionAuto')}${opt('reduce', cfg.motion, 'f4MotionReduce')}${opt('full', cfg.motion, 'f4MotionFull')}</select></div>
        <h4>${GH.esc(T('f4Remap'))}</h4>${rows}<button class="btn ghost sm" id="f4Reset">${GH.esc(T('f4Reset'))}</button></div>`,
      bind: (el) => {
        const status = () => { const s = el.querySelector('#f4Status'); if (s) s.textContent = padId ? `${T('f4Pad')}: ${padId} (${layout() === 'ps' ? T('f4Ps') : T('f4Xbox')})` : T('f4NoPad'); };
        status(); input.onChange(() => { if (el.isConnected) { status(); ACTIONS.forEach(a => { const k = el.querySelector('#f4v-' + a); if (k) k.textContent = input.label(a); }); } });
        el.querySelector('#f4Layout').onchange = (e) => { cfg.layout = e.target.value; persist(); };
        el.querySelector('#f4Swap').onchange = (e) => { cfg.swap = e.target.checked; persist(); };
        el.querySelector('#f4Motion').onchange = (e) => { cfg.motion = e.target.value; applyMotion(); persist(); };
        el.querySelector('#f4Reset').onclick = () => { cfg.map = { ...DEFAULT_MAP }; cfg.swap = false; persist(); };
        el.querySelectorAll('[data-f4-remap]').forEach(b => b.onclick = () => {
          const a = b.dataset.f4Remap, k = el.querySelector('#f4v-' + a); k.textContent = T('f4Press');
          capture = (idx) => { for (const o of ACTIONS) if (o !== a && cfg.map[o] === idx) cfg.map[o] = cfg.map[a]; cfg.map[a] = idx; cfg.swap = false; k.textContent = input.label(a); persist(); };
        });
      },
    };
  });

  let loaded = false;
  GH.onRender(() => { if (loaded) return; loaded = true; const f = GH.state && GH.state.settings && GH.state.settings.f4 && GH.state.settings.f4.input; if (f) { Object.assign(cfg, f); cfg.map = sanitizeMap(cfg.map, cfg.raw); applyMotion(); } });
  applyMotion();
})(typeof window !== 'undefined' ? window : globalThis);
