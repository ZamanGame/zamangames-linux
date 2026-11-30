// Seeds the emulator UI language (Arabic) into configs, add-only: the key is written
// only when absent, so a user's own choice always wins. Runs on the launch path when the
// app's UI language is Arabic (settings.lang). Only emulators with a verified Arabic
// translation and a verified config key are listed; the rest are documented in
// docs/GRAPHICS-KEYS.md style citations below.
//
// Verified upstream:
// - PCSX2: pcsx2-qt/Translations.cpp GetAvailableLanguageList has "عربي (ar-SA)"; the
//   setting binds to [UI] Language in PCSX2.ini (pcsx2-qt/Settings/InterfaceSettingsWidget.cpp
//   BindWidgetToStringSetting "UI","Language"); Arabic switches the font script
//   (s_language_scripts, FontScript::Arabic).
// - PPSSPP: assets/lang/ar_AE.ini ships; [General] Language takes the lang file stem
//   (Core/Config.cpp ConfigSetting "Language", DefaultLangRegion "en_US").
// RetroArch is NOT seeded here: its menu renders Arabic glyph runs garbled with the
// bundled assets, so user_language is forced to English on every launch instead
// (ensureStealthConfig in emulators.js, owner decision 2026-11-28).
//
// NOT seeded (verified gaps): DuckStation ships no Arabic .ts at all; RPCS3's Arabic
// ships via Transifex outside the repo (unverified for the release builds).
const fs = require('fs');
const path = require('path');
const { findConfig, mergeIni } = require('./graphics-apply');

const PRESETS = {
  pcsx2: { file: 'PCSX2.ini', seedDir: 'inis', section: 'UI', quote: false, keys: { Language: 'ar-SA' } },
  ppsspp: { file: 'ppsspp.ini', seedDir: path.join('memstick', 'PSP', 'SYSTEM'), section: 'General', quote: false, keys: { Language: 'ar_AE' } },
};

// emuId -> outcome; { ok:false, reason:'unsupported' } for emulators without a preset.
// Never throws into the launch path.
function applyLangPreset(emuId, exe, lang) {
  try {
    const p = PRESETS[emuId];
    if (!p || !exe) return { ok: false, reason: 'unsupported' };
    if (lang !== 'ar') return { ok: true, changed: false, reason: 'app_not_arabic' };
    let cfg = findConfig(exe, p.file, null);
    let seeded = false;
    if (!cfg) {
      const dir = path.join(path.dirname(exe), p.seedDir);
      fs.mkdirSync(dir, { recursive: true });
      cfg = path.join(dir, p.file);
      seeded = true;
    }
    const old = seeded || !fs.existsSync(cfg) ? '' : fs.readFileSync(cfg, 'utf8');
    const out = mergeIni(old, p.section, p.keys, p.quote, { addOnly: true });
    if (out === old) return { ok: true, changed: false, file: cfg, reason: 'exists' };
    require('./lib/atomic-write').writeFileAtomic(cfg, out);
    return { ok: true, changed: true, file: cfg, seeded };
  } catch (e) { return { ok: false, reason: 'error', message: String(e && e.message || e) }; }
}

module.exports = { PRESETS, applyLangPreset };
