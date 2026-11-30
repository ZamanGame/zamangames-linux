// Shared dialog component. ONE look and behavior for every popup in the app (wizard, needs, preflight, detail, confirms).
// API:
//   const d = GH.dialog.open({ title, body, actions, size, dismissible, onClose, initialFocus, cls })
//     body: HTML string or DOM element. size: 'sm' | 'md' (default) | 'lg' | 'page'. dismissible (default true): Escape / backdrop click / close button.
//     actions: [{ id, label, primary, variant: 'ghost' | 'danger', onClick(d) }]  First action is rendered first (right side in RTL).
//       onClick may return false to keep the dialog open. Without onClick the dialog closes with that action id.
//     returns { el, body, close(result), setBody(htmlOrEl), setActions(actions), setTitle(text), result: Promise<actionId|null> }
//   GH.dialog.confirm({ title, message, ok, cancel, danger }) -> Promise<boolean>
//   GH.dialog.closeAll()
// Keyboard (the gamepad layer in input.js turns pad buttons into these keys, so the pad works for free):
//   Tab / Shift+Tab stay inside. Arrow keys move focus to the nearest control in that direction. Escape or back closes (if dismissible). Enter presses the focused control.
(() => {
  const esc = GH.esc || ((s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  Object.assign(I18N.ar, { dsClose: 'اقفل', dsOk: 'تمام', dsCancel: 'إلغاء' });
  Object.assign(I18N.en, { dsClose: 'Close', dsOk: 'OK', dsCancel: 'Cancel' });
  const stack = [];
  let root = null;
  const FOCUSABLE = 'button:not([disabled]),[href],input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
  const visible = (el) => el.offsetParent !== null || (el.getClientRects && el.getClientRects().length > 0);
  const focusables = (box) => [...box.querySelectorAll(FOCUSABLE)].filter(visible);
  const closeIcon = () => (GH.icon ? GH.icon('close', { size: 18 }) : '') || '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  function ensureRoot() { if (root && root.isConnected) return root; root = document.createElement('div'); root.id = 'ds-dialog-root'; document.body.appendChild(root); return root; }

  function actionHtml(a, i) {
    const v = a.primary ? 'ds-btn ds-btn--primary' : a.variant === 'danger' ? 'ds-btn ds-btn--danger' : 'ds-btn ds-btn--ghost';
    return `<button type="button" class="${v}" data-ds-act="${i}"${a.disabled ? ' disabled' : ''}>${esc(a.label)}</button>`;
  }

  function open(opts) {
    opts = opts || {};
    const prev = document.activeElement;
    const layer = document.createElement('div');
    layer.className = 'ds-layer';
    const size = ['sm', 'md', 'lg', 'page'].includes(opts.size) ? opts.size : 'md';
    const dismissible = opts.dismissible !== false;
    const titleId = 'ds-t-' + Math.random().toString(36).slice(2, 8);
    layer.innerHTML = `<div class="ds-dialog ds-${size}${opts.cls ? ' ' + esc(opts.cls) : ''}" role="dialog" aria-modal="true" aria-labelledby="${titleId}">
      <div class="ds-head"><h2 id="${titleId}" class="ds-title"></h2>${dismissible ? `<button type="button" class="ds-x" data-ds-close aria-label="${esc((GH.t && GH.t('dsClose')) || 'Close')}">${closeIcon()}</button>` : ''}</div>
      <div class="ds-body"></div><div class="ds-foot"></div></div>`;
    const dlg = layer.firstElementChild, bodyEl = layer.querySelector('.ds-body'), footEl = layer.querySelector('.ds-foot');
    layer.querySelector('.ds-title').textContent = opts.title || '';
    let actions = [], closed = false, resolve;
    const result = new Promise((r) => { resolve = r; });
    const api = { el: layer, dialog: dlg, body: bodyEl, result,
      setBody(b) { if (typeof b === 'string') bodyEl.innerHTML = b; else { bodyEl.innerHTML = ''; if (b) bodyEl.appendChild(b); } },
      setTitle(t) { layer.querySelector('.ds-title').textContent = t; },
      setActions(list) {
        actions = list || []; footEl.innerHTML = actions.map(actionHtml).join(''); footEl.hidden = !actions.length;
        footEl.querySelectorAll('[data-ds-act]').forEach((b) => b.addEventListener('click', async () => {
          const a = actions[+b.dataset.dsAct]; if (!a) return;
          if (a.onClick) { const r = await a.onClick(api); if (r === false) return; }
          api.close(a.id == null ? null : a.id);
        }));
      },
      close(res) {
        if (closed) return; closed = true;
        const i = stack.indexOf(api); if (i >= 0) stack.splice(i, 1);
        layer.classList.add('ds-out');
        const done = () => {
          layer.remove();
          // Restore focus to the opener; if a settings patch re-rendered the page under the
          // dialog (pad setup persists on close), the node is gone — land on the first
          // control of the current view instead of dropping focus to <body>.
          const target = (prev && prev !== document.body && prev.isConnected && prev.focus) ? prev
            : document.querySelector('#content button:not([disabled]), #content input, #content [tabindex]:not([tabindex="-1"])')
              || document.querySelector('#nav .navbtn.active');
          if (target && target.focus) { try { target.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
        };
        setTimeout(done, 140);
        if (opts.onClose) opts.onClose(res);
        resolve(res == null ? null : res);
      } };
    api.setBody(opts.body || ''); api.setActions(opts.actions || []);
    if (dismissible) {
      layer.addEventListener('mousedown', (e) => { if (e.target === layer) layer._down = true; });
      layer.addEventListener('click', (e) => { if (e.target === layer && layer._down) api.close(null); layer._down = false; });
      layer.querySelector('[data-ds-close]').addEventListener('click', () => api.close(null));
    }
    ensureRoot().appendChild(layer); stack.push(api);
    const want = (opts.initialFocus && dlg.querySelector(opts.initialFocus)) || footEl.querySelector('.ds-btn--primary') || focusables(bodyEl)[0] || focusables(dlg)[0];
    requestAnimationFrame(() => { layer.classList.add('ds-in'); if (want && !dlg.contains(document.activeElement)) want.focus({ preventScroll: true }); });
    // initial focus: requested element, else the primary action, else the first control, else the dialog itself
    if (want) want.focus({ preventScroll: true }); else { dlg.tabIndex = -1; dlg.focus(); }
    return api;
  }

  function nearest(from, list, dir) {
    const a = from.getBoundingClientRect(); const ax = a.left + a.width / 2, ay = a.top + a.height / 2; let best = null, bd = Infinity;
    for (const el of list) {
      if (el === from) continue; const r = el.getBoundingClientRect(); const x = r.left + r.width / 2 - ax, y = r.top + r.height / 2 - ay;
      const ok = dir === 'ArrowDown' ? y > 4 : dir === 'ArrowUp' ? y < -4 : dir === 'ArrowLeft' ? x < -4 : x > 4;
      if (!ok) continue;
      const main = (dir === 'ArrowDown' || dir === 'ArrowUp') ? Math.abs(y) : Math.abs(x), cross = (dir === 'ArrowDown' || dir === 'ArrowUp') ? Math.abs(x) : Math.abs(y);
      const d = main + cross * 2; if (d < bd) { bd = d; best = el; }
    }
    return best;
  }

  document.addEventListener('keydown', (e) => {
    const top = stack[stack.length - 1]; if (!top) return;
    const stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    if (e.key === 'Escape') { stop(); if (top.dialog.querySelector('[data-ds-close]')) top.close(null); return; }
    const list = focusables(top.dialog);
    if (e.key === 'Tab') {
      stop(); if (!list.length) return;
      const i = list.indexOf(document.activeElement); const n = e.shiftKey ? (i <= 0 ? list.length - 1 : i - 1) : (i < 0 || i === list.length - 1 ? 0 : i + 1);
      list[n].focus(); return;
    }
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
      const t = document.activeElement; if (t && /^(INPUT|TEXTAREA)$/.test(t.tagName) && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) return;
      // a select keeps up/down for its own options; left/right move on, so a pad never gets stuck inside one
      if (t && t.tagName === 'SELECT' && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) return;
      if (!list.includes(t)) { if (list[0]) { stop(); list[0].focus(); } return; }
      const n = nearest(t, list, e.key); stop(); if (n) { n.focus(); n.scrollIntoView({ block: 'nearest' }); } else if (t.tagName === 'SELECT') { const i = list.indexOf(t), k = (e.key === 'ArrowLeft' ? i - 1 : i + 1 + list.length) % list.length; list[k].focus(); } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { const body = top.body; body.scrollBy({ top: e.key === 'ArrowDown' ? 80 : -80 }); }
    }
  }, true);

  function confirm(o) {
    o = o || {};
    return new Promise((res) => open({ title: o.title || '', size: 'sm', body: `<p class="ds-p">${esc(o.message || '')}</p>`,
      actions: [{ id: 'ok', label: o.ok || (GH.t && GH.t('dsOk')) || 'OK', primary: !o.danger, variant: o.danger ? 'danger' : undefined }, { id: 'cancel', label: o.cancel || (GH.t && GH.t('dsCancel')) || 'Cancel', variant: 'ghost' }],
      onClose: (r) => res(r === 'ok') }));
  }
  GH.dialog = { open, confirm, closeAll: () => [...stack].forEach((d) => d.close(null)), count: () => stack.length };
})();
