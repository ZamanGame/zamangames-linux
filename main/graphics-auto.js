// First-run hardware profile. The app detects the machine once (GPU via Electron's
// app.getGPUInfo, CPU/RAM via os) and seeds per-emulator graphics defaults from the
// matching tier in src/graphics.js: high (discrete GPU), mid (integrated GPU), low
// (weak CPU/RAM). Fills only emulators the user has never set himself - an existing
// entry always wins, and re-running is a no-op once everything is filled. Also seeds the
// global TV-output mode (widescreen by default) without ever overwriting a user choice.
// The launcher applies these at game start (main/launcher.js) and the settings page shows them.
//
// Detection is async (getGPUInfo needs the app ready), so the sync load seeds the strong-PC
// table first and applyHardwareProfile() corrects it a moment later: reseedToProfile rewrites
// only entries still equal to one of the tier tables (i.e. seeded, never user-tuned), which
// also covers a later hardware change (iGPU laptop gains a discrete GPU -> entries upgrade).
// settings.hwProfile remembers the detected tier; settings.hwProfileNote tells the UI to show
// the one-time "your machine was profiled" note (src/ui/hw-profile-note.js).
const os = require('os');
const G = require('../src/graphics');

// Returns the list of emulator ids it filled (empty when nothing changed).
function seedDefaults(settings, opts = {}) {
  if (!settings || typeof settings !== 'object') return [];
  const gfx = settings.graphics && typeof settings.graphics === 'object' ? settings.graphics : (settings.graphics = {});
  const tier = opts.tier || (opts.igpu ? 'mid' : 'high');
  const table = G.HARDWARE_TIERS[tier] || G.HARDWARE_TIERS.high;
  const filled = [];
  for (const [id, def] of Object.entries(table)) {
    if (gfx[id]) continue; // the user's own choice, or a previous seed, always wins
    gfx[id] = Object.assign({}, def);
    filled.push(id);
  }
  if (!gfx.display || !G.DISPLAY_MODES.includes(gfx.display.mode)) gfx.display = { mode: G.DISPLAY_MODE_DEFAULT };
  return filled;
}

// 'discrete' when an NVIDIA or AMD GPU is present, 'integrated' when every detected GPU is
// something else (typically Intel), null when detection is unavailable (no Electron, older
// API, or any failure).
async function detectGPUKind() {
  try {
    const { app } = require('electron');
    const info = await app.getGPUInfo('complete');
    const devices = (info && info.gpuDevice) || [];
    if (!devices.length) return null;
    const DISCRETE_VENDORS = [0x10de, 0x1002, 0x1022]; // NVIDIA, AMD/ATI
    return devices.some((d) => DISCRETE_VENDORS.includes(d.vendorId)) ? 'discrete' : 'integrated';
  } catch { return null; }
}

// Pure tier decision, unit-tested directly. Weak CPU/RAM caps the machine at low whatever
// the GPU is (emulation is CPU-bound); an iGPU-only machine is mid; discrete GPU is high;
// unknown GPU keeps the historical high default unless the CPU/RAM says otherwise.
function classifyHardware(o) {
  const cores = Number(o && o.logicalCores) || 0;
  const ramGB = Number(o && o.ramGB) || 0;
  if ((cores > 0 && cores <= 4) || (ramGB > 0 && ramGB < 8)) return 'low';
  if (o && o.gpuKind === 'integrated') return 'mid';
  return 'high';
}

async function detectHardwareProfile() {
  const gpuKind = await detectGPUKind();
  return classifyHardware({ gpuKind, logicalCores: os.cpus().length, ramGB: os.totalmem() / (1024 ** 3) });
}

function sameEntry(a, b) {
  if (!a || !b) return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => a[k] === b[k]);
}

// Rewrites seeded (never user-tuned) entries to the given tier. An entry counts as seeded
// when it is missing or still equals one of the tier tables exactly; anything else is the
// user's own choice and is kept. Returns the ids it changed.
function reseedToProfile(settings, tier) {
  const table = G.HARDWARE_TIERS[tier];
  if (!table || !settings || typeof settings !== 'object' || !settings.graphics || typeof settings.graphics !== 'object') return [];
  const gfx = settings.graphics;
  const changed = [];
  for (const [id, target] of Object.entries(table)) {
    if (sameEntry(gfx[id], target)) continue; // already right
    const seeded = !gfx[id] || G.isTierEntry(id, gfx[id]);
    if (seeded) { gfx[id] = Object.assign({}, target); changed.push(id); }
  }
  return changed;
}

// One call from startup: detect, apply, and mark the one-time note. Saves via the passed
// save() only when something actually changed (first detection, a tier switch, or a reseed).
async function applyHardwareProfile(settings, save) {
  if (!settings || typeof settings !== 'object') return { tier: null, changed: [] };
  let tier = null;
  try { tier = await detectHardwareProfile(); } catch { tier = null; }
  if (!tier) return { tier: null, changed: [] };
  const first = !settings.hwProfile;
  const prev = settings.hwProfile;
  const changed = reseedToProfile(settings, tier);
  settings.hwProfile = tier;
  if (first || changed.length) settings.hwProfileNote = true;
  if (first || changed.length || prev !== tier) { try { save && save(); } catch { /* best effort */ } }
  return { tier, changed };
}

module.exports = { seedDefaults, detectGPUKind, classifyHardware, detectHardwareProfile, reseedToProfile, applyHardwareProfile };
