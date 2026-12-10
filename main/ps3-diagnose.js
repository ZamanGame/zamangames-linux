// What the core said about a PS3 session, in plain words.
//
// His v1.0.87 run (2026-12-06) ended with code 0 and a picture, and still had three real failures
// buried in 200 lines of core log: the game saw no pad (cellPadSetActDirect -> CELL_PAD_ERROR_NO_DEVICE,
// 7231 times), a file of the game's own was missing (sys_fs_open -> CELL_ENOENT under
// /dev_hdd0/game/<SERIAL>/), and saving failed (cellSaveDataAutoLoad2 -> CELL_SAVEDATA_ERROR_CBRESULT).
// None of that is visible to the user, so the app reads the log it already keeps and says it in one
// line. Nothing here changes a setting: it only reports what the log shows.
const RULES = [
  {
    code: 'pad-missing',
    re: /CELL_PAD_ERROR_NO_DEVICE/,
    // The core reports no pad device on the port the game is polling.
    ar: 'اللعبة مش شايفة دراع. وصّل الدراع (USB أو بلوتوث)، اضغط أي زرار فيه، وبعدين شغّل اللعبة تاني.',
    en: 'The game did not see a controller. Connect the pad (USB or Bluetooth), press a button on it, then start the game again.',
  },
  {
    code: 'game-files-missing',
    re: /sys_fs_open[^\n]*CELL_ENOENT[^\n]*\/dev_hdd0\/game\//,
    ar: 'نسخة اللعبة ناقصة ملفات. نزّلها تاني من مصدر سليم.',
    en: 'This copy of the game is missing files. Download it again from a clean source.',
  },
  {
    code: 'save-error',
    re: /CELL_SAVEDATA_ERROR_CBRESULT/,
    ar: 'اللعبة مش عارفة تحفظ. جرّب تشغّلها تاني، ولو كررت معاك ابعتلي اللوج.',
    en: 'The game could not save. Try starting it again; if it repeats, send me the log.',
  },
  {
    code: 'rsx-leak',
    re: /Leaking memory allocations/i,
    logOnly: true, // cosmetic at exit; recorded, never shown to the user
  },
];

// lines: the core log tail. Returns [{ code, count, logOnly }] for every rule the log matches, with
// the [xN] repeat count the core prints on its own "Stat:" lines when there is one.
function analyze(lines) {
  const text = Array.isArray(lines) ? lines.join('\n') : String(lines || '');
  const out = [];
  for (const r of RULES) {
    const m = r.re.exec(text);
    if (!m) continue;
    let count = 0;
    const all = text.match(new RegExp(r.re.source, 'g')) || [];
    count = all.length;
    // "Stat: ... [x7231]" is the core's own total for a repeated failure, which is more useful than
    // the number of matching lines in the tail.
    const stat = new RegExp(r.re.source + '[^\\n]*\\[x(\\d+)\\]').exec(text);
    if (stat) count = Number(stat[1]) || count;
    out.push({ code: r.code, count, logOnly: !!r.logOnly });
  }
  return out;
}

// Only what the user should be told, in the language the app is showing.
function messages(items, lang) {
  const ar = lang !== 'en';
  const byCode = new Map(RULES.map((r) => [r.code, r]));
  return (items || [])
    .filter((i) => i && !i.logOnly)
    .map((i) => { const r = byCode.get(i.code); return r ? (ar ? r.ar : r.en) : ''; })
    .filter(Boolean);
}

module.exports = { analyze, messages, RULES };
