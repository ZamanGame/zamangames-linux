// Low-latency seeding (docs/LATENCY.md): the user asked for no delay in gameplay or in
// controller input. Add-only like the gamepad presets: a key the emulator's config already
// has (user or emulator) is never touched, the file gets a one-time <file>.zgbak backup,
// and nothing here may throw into the launch path. Every key was verified against upstream
// source; the citation sits next to it.
const fs = require('fs');
const A = require('./graphics-apply');

// Per-emulator seed spec. tier 'high' (settings.hwProfile, a discrete GPU) adds the
// aggressive entries that can stutter or crackle on weak hardware.
function keysFor(emuId, tier) {
  switch (emuId) {
    case 'retroarch': {
      // RetroArch config.def.h: DEFAULT_MAX_SWAPCHAIN_IMAGES is 3 on desktop (minimum 2),
      // so 2 presents a frame sooner. video_frame_delay_auto starts the core as late as
      // possible after vsync (DEFAULT_FRAME_DELAY_AUTO false); it shrinks input lag but
      // risks stutter on weak machines, so it is high-tier only. Left alone on purpose:
      // video_hard_sync (false is already the low-latency default), audio_latency (64 ms,
      // lower crackles), input_poll_type_behavior (2 = late poll, already optimal), and
      // run-ahead (doubles CPU and can break savestates, so it stays opt-in).
      const k = { video_max_swapchain_images: '2' };
      if (tier === 'high') k.video_frame_delay_auto = 'true';
      return { file: 'retroarch.cfg', section: null, keys: k, quote: true };
    }
    case 'ppsspp':
      // PPSSPP Core/Config.cpp: LowLatencyPresent defaults false; with VSync (default
      // true) true switches present mode FIFO -> Mailbox (Core/Config.h, the bVSync /
      // bLowLatencyPresent comment). IOTimingMethod already defaults to IOTIMING_FAST
      // and FrameSkip to 0, so nothing else needs seeding.
      return { file: 'ppsspp.ini', section: 'Graphics', keys: { LowLatencyPresent: 'True' }, quote: false };
    case 'pcsx2': {
      // PCSX2 pcsx2/Host/AudioStream.cpp: OutputLatencyMS defaults to 20 ms already.
      // OutputLatencyMinimal=true asks cubeb for the smallest buffer the device allows;
      // it can crackle on weak systems, so it is high-tier only. The video side needs
      // nothing: Pcsx2Config.cpp zero-initializes VsyncEnable and DisableMailboxPresentation.
      if (tier !== 'high') return null;
      return { file: 'PCSX2.ini', section: 'SPU2/Output', keys: { OutputLatencyMinimal: 'true' }, quote: false };
    }
    default:
      // RPCS3 (34 ms audio buffer, vsync off) and DuckStation (vsync off, mailbox
      // presentation allowed) already default to low latency: nothing to seed.
      return null;
  }
}

function applyLatencyPresets(emuId, exe, opts = {}) {
  try {
    const spec = keysFor(emuId, opts.tier);
    if (!spec || !exe) return { ok: false, reason: 'nothing-to-seed' };
    const cfg = A.findConfig(exe, spec.file);
    if (!cfg) return { ok: false, reason: 'no-config' }; // never creates a config file
    const old = fs.readFileSync(cfg, 'utf8');
    // Report only keys the file was actually missing (add-only merge skips the rest).
    const changed = Object.keys(spec.keys).filter((k) => !new RegExp('^\\s*' + k + '\\s*=', 'mi').test(old));
    if (!changed.length) return { ok: true, changed: [] };
    const next = A.mergeIni(old, spec.section, spec.keys, spec.quote, { addOnly: true });
    if (next === old) return { ok: true, changed: [] };
    const bak = cfg + '.zgbak'; if (!fs.existsSync(bak)) fs.writeFileSync(bak, old);
    require('./lib/atomic-write').writeFileAtomic(cfg, next);
    return { ok: true, changed };
  } catch (e) { return { ok: false, reason: String(e) }; }
}

module.exports = { applyLatencyPresets, keysFor };
