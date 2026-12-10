// Window placement memory + fullscreen default. The app opens fullscreen (user request 2026-12);
// F11 toggles out/in, and whatever the user last had (windowed bounds, maximized, fullscreen)
// comes back on the next launch. Saved bounds are validated against the current displays so a
// removed monitor can never strand the window off-screen.
// Pure logic is unit-tested (tests/window-state.test.js); the F11 keybinding itself is main-process
// and marked unverified on real Windows until a device run.
const fs = require('fs');

const DEFAULTS = { width: 1280, height: 800, fullscreen: true };

function load(file) {
  let s = null;
  try { s = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* no saved state yet */ }
  if (!s || typeof s !== 'object') return { ...DEFAULTS };
  return {
    width: Math.max(900, +s.width || DEFAULTS.width),
    height: Math.max(600, +s.height || DEFAULTS.height),
    x: Number.isFinite(+s.x) ? +s.x : undefined,
    y: Number.isFinite(+s.y) ? +s.y : undefined,
    maximized: !!s.maximized,
    fullscreen: s.fullscreen !== false, // absent means the default: fullscreen
  };
}

// Keep saved coordinates only if some current display would show the window's top strip.
function visibleOn(displays, s) {
  if (s.x == null || s.y == null) return false;
  return (displays || []).some((d) => {
    const a = d.workArea || d.bounds || d;
    return s.x < a.x + a.width - 50 && s.x + s.width > a.x + 50 && s.y >= a.y - 20 && s.y < a.y + a.height - 40;
  });
}

function snapshot(win) {
  const b = win.getNormalBounds();
  return { x: b.x, y: b.y, width: b.width, height: b.height, maximized: win.isMaximized(), fullscreen: win.isFullScreen() };
}

function save(file, win) { try { fs.writeFileSync(file, JSON.stringify(snapshot(win))); } catch { /* best effort */ } }

module.exports = { DEFAULTS, load, visibleOn, snapshot, save };
