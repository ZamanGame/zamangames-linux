// U5: Big Picture v2 polish (extends F4's src/ui/bigpicture.js, loaded after it).
// Adds: (1) ambient backdrop = blurred copy of the focused cover behind the accent gradient,
//       (2) optional UI sounds - OFF BY DEFAULT, opt-in only via GH.bpv2.setSound(true).
// No edits to F4 files; everything here observes the DOM F4 already renders.
// Pure helpers are exported for unit tests (tests/u5-bpv2.test.js).
(function (root) {
  'use strict';
  const SOUND_DEFAULT = false; // sounds ship disabled; the user must opt in
  const LS_KEY = 'f4v2.sound';

  // Extract the first url(...) from a CSS background-image value, or null for gradients/none.
  function extractCoverUrl(bg) {
    const m = /url\((['"]?)(.*?)\1\)/.exec(String(bg || ''));
    return m ? m[2] : null;
  }
  // Decide whether sounds should play: only an explicit stored 'on' enables them.
  function soundsEnabled(stored) { return stored === 'on'; }

  const api = { extractCoverUrl, soundsEnabled, SOUND_DEFAULT, LS_KEY };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  if (!root.GH) return;

  const doc = root.document;
  const el = () => doc.getElementById('f4bp');

  // ---------- optional sounds (off by default) ----------
  let soundOn = SOUND_DEFAULT;
  try { soundOn = soundsEnabled(root.localStorage.getItem(LS_KEY)); } catch (e) { /* ignore */ }
  let ac = null;
  function blip(freq, dur, gain) {
    if (!soundOn) return;
    try {
      const AC = root.AudioContext || root.webkitAudioContext; if (!AC) return;
      ac = ac || new AC();
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sine'; o.frequency.value = freq;
      g.gain.setValueAtTime(gain, ac.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur);
      o.connect(g); g.connect(ac.destination);
      o.start(); o.stop(ac.currentTime + dur);
    } catch (e) { /* audio is best-effort */ }
  }
  GH.bpv2 = {
    get soundOn() { return soundOn; },
    setSound(on) {
      soundOn = !!on;
      try { root.localStorage.setItem(LS_KEY, soundOn ? 'on' : 'off'); } catch (e) { /* ignore */ }
      GH.patchSettings && GH.patchSettings({ f4v2: { sound: soundOn } });
    },
  };

  // ---------- ambient backdrop ----------
  let layer = null, currentUrl = null, focusedId = null, scheduled = false;
  function ensureLayer() {
    const bp = el(); if (!bp) return null;
    if (layer && layer.parentNode === bp) return layer;
    layer = bp.querySelector('.f4v2-bgimg');
    if (!layer) {
      layer = doc.createElement('div');
      layer.className = 'f4v2-bgimg';
      layer.setAttribute('aria-hidden', 'true');
      bp.insertBefore(layer, bp.firstChild);
    }
    return layer;
  }
  function sync() {
    scheduled = false;
    const bp = el(); if (!bp || bp.classList.contains('f4-hidden')) return;
    const bg = ensureLayer(); if (!bg) return;
    const art = bp.querySelector('.f4-tile.f4-on .f4-art');
    const tile = bp.querySelector('.f4-tile.f4-on');
    const url = art ? extractCoverUrl(root.getComputedStyle(art).backgroundImage) : null;
    const id = tile ? tile.dataset.id : null;
    if (id && id !== focusedId) { focusedId = id; blip(520, 0.06, 0.05); } // move blip (only when sounds on)
    if (url === currentUrl) return;
    currentUrl = url;
    if (url) {
      bg.style.backgroundImage = `url("${url}")`;
      bg.style.opacity = '1';
    } else {
      bg.style.opacity = '0'; // gradient placeholders keep the plain accent backdrop
    }
  }
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    (root.requestAnimationFrame || root.setTimeout)(sync, 60);
  }
  const bpEl = el();
  if (bpEl) new MutationObserver(schedule).observe(bpEl, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });

  // confirm blip when a dialog opens over Big Picture (only when sounds on)
  let wasOpen = false;
  new MutationObserver(() => {
    const open = !!(GH.dialog && GH.dialog.count() > 0); if (open === wasOpen) return; wasOpen = open;
    if (!doc.body.classList.contains('bp')) return;
    blip(open ? 740 : 420, 0.08, 0.06);
  }).observe(doc.body, { childList: true, subtree: true });
})(typeof window !== 'undefined' ? window : globalThis);
