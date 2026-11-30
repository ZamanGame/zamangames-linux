// Per-console performance seeding (docs/PERFORMANCE.md): raises real FPS on weak and
// mid PCs by flipping settings the emulators ship with conservative defaults.
// Ownership rule: a key is only touched while it still equals the emulator's documented
// default - a value the user (or the emulator after user action) changed is left alone.
// INI keys absent from the file are added (add-only); RPCS3's YAML is only edited when
// the key already exists (a partial YAML can break RPCS3). One-time <file>.zgbak backup,
// never creates a config file, never throws into the launch path.
const fs = require('fs');
const A = require('./graphics-apply');

// Every entry cites the upstream default it was verified against.
// tiers: which hardware tiers (settings.hwProfile: high/mid/low) receive the key.
const SPECS = [
  // RPCS3 system_config.h: spu_loop_detection{...false} (Core), spu_block_size default
  // safe (Core), relaxed_zcull_sync{...false} (Video). Weak CPUs win the most from loop
  // detection and Mega block size; weak GPUs from relaxed ZCULL sync. Multithreaded RSX
  // stays untouched (experimental), Resolution Scale stays native (user-visible quality).
  { emu: 'rpcs3', file: 'config.yml', format: 'yaml', section: 'Core', key: 'SPU loop detection', from: 'false', to: 'true', tiers: ['mid', 'low'] },
  { emu: 'rpcs3', file: 'config.yml', format: 'yaml', section: 'Core', key: 'SPU Block Size', from: 'Safe', to: 'Mega', tiers: ['mid', 'low'] },
  { emu: 'rpcs3', file: 'config.yml', format: 'yaml', section: 'Video', key: 'Relaxed ZCULL Sync', from: 'false', to: 'true', tiers: ['mid', 'low'] },
  // Azahar src/common/settings.h: async_shader_compilation SwitchableSetting default
  // false; true compiles shaders in the background instead of stalling on first use.
  { emu: 'azahar', file: 'qt-config.ini', format: 'ini', section: 'Renderer', key: 'async_shader_compilation', from: 'false', to: 'true', tiers: ['high', 'mid', 'low'] },
  // Eden src/common/settings.h: use_asynchronous_shaders default false ("use_asynchronous_shaders",
  // Category::Renderer); backend already defaults to Vulkan, fastmem to on.
  { emu: 'eden', file: 'qt-config.ini', format: 'ini', section: 'Renderer', key: 'use_asynchronous_shaders', from: 'false', to: 'true', tiers: ['high', 'mid', 'low'] },
];

function iniSectionValue(text, section, key) {
  const lines = text.split(/\r?\n/);
  let inSection = section == null;
  for (const l of lines) {
    const h = /^\s*\[(.*)\]\s*$/.exec(l);
    if (h) { inSection = section != null && h[1].trim().toLowerCase() === section.toLowerCase(); continue; }
    if (!inSection) continue;
    const m = /^\s*([^=;#\[][^=]*?)\s*=\s*(.*?)\s*$/.exec(l);
    if (m && m[1].toLowerCase() === key.toLowerCase()) return m[2];
  }
  return null;
}

function yamlSectionValue(text, section, key) {
  const lines = text.split(/\r?\n/);
  const s = lines.findIndex((l) => l.trim() === section + ':' && !/^\s/.test(l));
  if (s < 0) return null;
  for (let i = s + 1; i < lines.length; i++) {
    if (lines[i] && !/^\s/.test(lines[i])) break;
    const m = /^\s+([^:#]+?):\s*(.*?)\s*$/.exec(lines[i]);
    if (m && m[1] === key) return m[2];
  }
  return null;
}

function applyPerfPresets(emuId, exe, opts = {}) {
  try {
    const tier = opts.tier || 'high';
    const results = [];
    for (const spec of SPECS) {
      if (spec.emu !== emuId || !spec.tiers.includes(tier) || !exe) continue;
      const cfg = A.findConfig(exe, spec.file);
      if (!cfg) { results.push({ key: spec.key, applied: false, reason: 'no-config' }); continue; }
      const old = fs.readFileSync(cfg, 'utf8');
      const cur = spec.format === 'yaml' ? yamlSectionValue(old, spec.section, spec.key) : iniSectionValue(old, spec.section, spec.key);
      if (cur != null && cur !== spec.from) { results.push({ key: spec.key, applied: false, reason: 'user-tuned' }); continue; }
      let next;
      if (cur == null && spec.format === 'yaml') { results.push({ key: spec.key, applied: false, reason: 'key-absent' }); continue; }
      else if (cur == null) next = A.mergeIni(old, spec.section, { [spec.key]: spec.to }, false, { addOnly: true });
      else next = spec.format === 'yaml' ? A.mergeYaml(old, spec.section, { [spec.key]: spec.to }) : A.mergeIni(old, spec.section, { [spec.key]: spec.to }, false);
      if (next === old) { results.push({ key: spec.key, applied: false, reason: 'unchanged' }); continue; }
      const bak = cfg + '.zgbak'; if (!fs.existsSync(bak)) fs.writeFileSync(bak, old);
      require('./lib/atomic-write').writeFileAtomic(cfg, next);
      results.push({ key: spec.key, applied: true, file: cfg });
    }
    return { ok: true, results };
  } catch (e) { return { ok: false, reason: String(e) }; }
}

// ---- Max FPS mode (docs/PERFORMANCE.md) ----
// The user's "highest frames" switch. Aggressive settings, written only while the mode is
// ON and tracked in a sidecar (<file>.zgmax.json) so turning the mode off restores exactly
// what we changed: keys we flipped go back to their old value (only if the user did not
// change them since), keys we added are removed. Nothing is ever lost or stomped.
//
// Every key cites the upstream default it overrides. Tiers follow settings.hwProfile.
const MAXFPS_SPECS = [
  // RPCS3 (system_config.h / system_config_types.cpp): Resolution Scale 100 -> 50,
  // MSAA Auto -> Disabled, Shader Precision High -> Low, Anisotropic Filter Override
  // 0 -> 1, Frame limit Auto -> Off, Disable ZCull Occlusion Queries false -> true
  // (experimental, can break effects in some games), Accurate ZCULL stats true -> false,
  // Sleep Timers Accuracy Usleep Only (Windows default) -> All Timers. Resolution and
  // shader quality only drop on integrated/weak GPUs; a strong PC keeps its picture.
  { emu: 'rpcs3', file: 'config.yml', format: 'yaml', section: 'Video', key: 'Resolution Scale', to: '50', tiers: ['mid', 'low'] },
  { emu: 'rpcs3', file: 'config.yml', format: 'yaml', section: 'Video', key: 'MSAA', to: 'Disabled', tiers: ['mid', 'low'] },
  { emu: 'rpcs3', file: 'config.yml', format: 'yaml', section: 'Video', key: 'Shader Precision', to: 'Low', tiers: ['mid', 'low'] },
  { emu: 'rpcs3', file: 'config.yml', format: 'yaml', section: 'Video', key: 'Anisotropic Filter Override', to: '1', tiers: ['mid', 'low'] },
  { emu: 'rpcs3', file: 'config.yml', format: 'yaml', section: 'Video', key: 'Frame limit', to: 'Off', tiers: ['high', 'mid', 'low'] },
  { emu: 'rpcs3', file: 'config.yml', format: 'yaml', section: 'Video', key: 'Disable ZCull Occlusion Queries', to: 'true', tiers: ['mid', 'low'] },
  { emu: 'rpcs3', file: 'config.yml', format: 'yaml', section: 'Video', key: 'Accurate ZCULL stats', to: 'false', tiers: ['mid', 'low'] },
  { emu: 'rpcs3', file: 'config.yml', format: 'yaml', section: 'Core', key: 'Sleep Timers Accuracy', to: 'All Timers', tiers: ['mid', 'low'] },
  // Xenia (src/xenia/gpu/gpu_flags.cc: DEFINE_bool(vsync, true)): unlocked presentation.
  { emu: 'xenia', file: 'xenia.config.toml', format: 'ini', section: 'GPU', key: 'vsync', to: 'false', tiers: ['high', 'mid', 'low'] },
];

function sidecarPath(cfg) { return cfg + '.zgmax.json'; }
function loadSidecar(cfg) { try { return JSON.parse(fs.readFileSync(sidecarPath(cfg), 'utf8')); } catch { return {}; } }

function removeIniKey(text, section, key) {
  const lines = text.split(/\r?\n/);
  const out = [];
  let inSection = section == null;
  for (const l of lines) {
    const h = /^\s*\[(.*)\]\s*$/.exec(l);
    if (h) { inSection = section != null && h[1].trim().toLowerCase() === section.toLowerCase(); out.push(l); continue; }
    if (inSection) {
      const m = /^\s*([^=;#\[][^=]*?)\s*=/.exec(l);
      if (m && m[1].toLowerCase() === key.toLowerCase()) continue; // drop the line
    }
    out.push(l);
  }
  return out.join(/\r\n/.test(text) ? '\r\n' : '\n');
}

function applyMaxFps(emuId, exe, opts = {}) {
  try {
    const tier = opts.tier || 'high';
    const on = !!opts.on;
    const results = [];
    const specs = MAXFPS_SPECS.filter((s) => s.emu === emuId && s.tiers.includes(tier));
    // Group by file so each config is read/written once.
    const files = {};
    for (const s of specs) (files[s.file] = files[s.file] || []).push(s);
    // Revert may also apply to files this tier has no specs for (tier switched while on):
    // findConfig on the union of this emulator's known files.
    for (const s of MAXFPS_SPECS.filter((s) => s.emu === emuId)) files[s.file] = files[s.file] || [];
    for (const [file, fileSpecs] of Object.entries(files)) {
      const cfg = exe && A.findConfig(exe, file);
      if (!cfg) continue;
      const tracked = loadSidecar(cfg);
      let text = fs.readFileSync(cfg, 'utf8');
      const orig = text;
      if (on) {
        for (const spec of fileSpecs) {
          const tk = spec.section + '\u0000' + spec.key;
          const cur = spec.format === 'yaml' ? yamlSectionValue(text, spec.section, spec.key) : iniSectionValue(text, spec.section, spec.key);
          if (cur === spec.to) { if (!tracked[tk]) tracked[tk] = { old: cur, written: spec.to, format: spec.format }; continue; }
          if (cur == null && spec.format === 'yaml') { results.push({ key: spec.key, applied: false, reason: 'key-absent' }); continue; }
          if (!tracked[tk]) tracked[tk] = { old: cur, written: spec.to, format: spec.format };
          text = cur == null
            ? A.mergeIni(text, spec.section, { [spec.key]: spec.to }, false, { addOnly: true })
            : (spec.format === 'yaml' ? A.mergeYaml(text, spec.section, { [spec.key]: spec.to }) : A.mergeIni(text, spec.section, { [spec.key]: spec.to }, false));
          results.push({ key: spec.key, applied: true });
        }
      } else {
        for (const [tk, rec] of Object.entries(tracked)) {
          const [section, key] = tk.split('\u0000');
          const cur = rec.format === 'yaml' ? yamlSectionValue(text, section, key) : iniSectionValue(text, section, key);
          if (cur !== rec.written) { delete tracked[tk]; continue; } // user changed it since: his value wins
          text = rec.old == null ? removeIniKey(text, section, key)
            : (rec.format === 'yaml' ? A.mergeYaml(text, section, { [key]: rec.old }) : A.mergeIni(text, section, { [key]: rec.old }, false));
          results.push({ key, reverted: true });
          delete tracked[tk];
        }
      }
      if (text !== orig) {
        const bak = cfg + '.zgbak'; if (!fs.existsSync(bak)) fs.writeFileSync(bak, orig);
        require('./lib/atomic-write').writeFileAtomic(cfg, text);
      }
      try {
        if (Object.keys(tracked).length) fs.writeFileSync(sidecarPath(cfg), JSON.stringify(tracked, null, 1));
        else if (fs.existsSync(sidecarPath(cfg))) fs.unlinkSync(sidecarPath(cfg));
      } catch { /* sidecar is best effort */ }
    }
    return { ok: true, results };
  } catch (e) { return { ok: false, reason: String(e) }; }
}

module.exports = { applyPerfPresets, applyMaxFps, SPECS, MAXFPS_SPECS };
