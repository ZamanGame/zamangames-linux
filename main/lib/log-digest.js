// The app log, as a person can read it.
//
// The raw file stays exactly what it is (technical, English, one line per event, 5 MB cap) and stays
// exportable. This module turns it into what the app shows on screen: one entry per real event, the
// same event repeated collapsed into a count, and plain Egyptian Arabic for the user. Anything with no
// mapping is grouped into a single technical line instead of being dropped silently.
//
// His complaint: "السجل متبهدل ومش مفهوم" with `[settings] changed keys=f3` dozens of times a second.
const SETTINGS_NOISE = /^\[settings\]/;

// [matcher, level, Arabic, English]. Matchers get the parsed line; returning a string means "show this".
const MAP = [
  [/^\[startup\]/, 'info', (l) => `البرنامج فتح — إصدار ${l.kv.version || ''}`.trim(), (l) => `App started - version ${l.kv.version || ''}`],
  [/^\[quit\]/, 'info', () => 'البرنامج قفل', () => 'App closed'],
  [/^\[hw\]/, 'info', (l) => `تعرّف على الجهاز: مستوى ${l.kv.tier || 'غير معروف'}`, (l) => `Hardware detected: ${l.kv.tier || 'unknown'} level`],
  [/^\[pad\] connected/, 'info', (l) => `دراع اتوصل${l.kv.pad ? ': ' + l.kv.pad : ''}`, (l) => `Controller connected${l.kv.pad ? ': ' + l.kv.pad : ''}`],
  [/^\[pad\] disconnected/, 'info', () => 'الدراع اتفصل', () => 'Controller disconnected'],
  [/^\[launch\] start/, 'info', (l) => `تشغيل لعبة${l.kv.system ? ' — ' + l.kv.system : ''}`, (l) => `Game started${l.kv.system ? ' - ' + l.kv.system : ''}`],
  [/^\[launch\] ended/, 'info', (l) => `اللعبة قفلت${l.kv.secs ? ` بعد ${l.kv.secs} ثانية` : ''}`, (l) => `Game closed${l.kv.secs ? ` after ${l.kv.secs}s` : ''}`],
  [/^\[launch\] abnormal_exit/, 'warn', (l) => `اللعبة قفلت بشكل غير طبيعي (كود ${l.kv.hex || l.kv.code || '؟'})`, (l) => `Game closed abnormally (code ${l.kv.hex || l.kv.code || '?'})`],
  [/^\[launch\] crashed/, 'error', () => 'اللعبة ما اشتغلتش', () => 'Game failed to start'],
  [/^\[launch\] orphan_kill/, 'warn', () => 'المشغّل علّق بعد ما اللعبة قفلت — قفلناه ورجعنا للمكتبة', () => 'Emulator hung after the game closed - killed it and returned to the library'],
  [/^\[launch\] orphan$/, 'warn', () => 'المشغّل بطّل يستجيب بعد ما اللعبة قفلت', () => 'Emulator stopped responding after the game closed'],
  [/^\[launch\] stop_hang/, 'warn', () => 'المشغّل رفض يقفل، جرّبنا نقفله بالقوة', () => 'Emulator refused to close; forced it'],
  [/^\[launch\] stale_reaped/, 'warn', () => 'لقينا مشغّل قديم قافل من غير ما يبلّغ — نضّفناه', () => 'Found a stale emulator session - cleaned it up'],
  [/^\[launch\] ui_back/, 'info', (l) => `رجعت المكتبة بعد ${l.kv.ms} مللي ثانية`, (l) => `Library came back after ${l.kv.ms} ms`],
  [/^\[launch\] exit_wait_capped/, 'warn', () => 'اللعبة اتأخرت في القفل، رجعناك للمكتبة', () => 'Game was slow to close; returned to the library'],
  [/^\[backup\] auto/, 'info', (l) => (Number(l.kv.files) > 0 ? `نسخة احتياطية للحفظات: ${l.kv.files} ملف` : 'نسخة احتياطية للحفظات: مفيش حاجة جديدة'), (l) => (Number(l.kv.files) > 0 ? `Save backup: ${l.kv.files} files` : 'Save backup: nothing new')],
  [/^\[backup\] manual/, 'info', (l) => `نسخة احتياطية يدوية: ${l.kv.files || 0} ملف`, (l) => `Manual save backup: ${l.kv.files || 0} files`],
  [/^\[download\] stats/, 'info', (l) => `تحميل ${Math.round(Number(l.kv.bytes || 0) / 1048576)} ميجا (${l.kv.mbps || '؟'} ميجا/ث)`, (l) => `Downloaded ${Math.round(Number(l.kv.bytes || 0) / 1048576)} MB (${l.kv.mbps || '?'} MB/s)`],
  [/^\[emu\] install/, 'info', (l) => (l.kv.state === 'done' ? 'تنزيل مشغّل خلص' : 'بينزّل مشغّل'), () => 'Emulator install'],
  [/^\[update\]/, 'info', () => 'تحديث البرنامج', () => 'App update'],
  [/^\[tune\] unmeasurable/, 'info', () => 'قياس الأداء: اللعبة دي مش بنقدر نقيسها، سيبنا إعداداتها', () => 'Tuning: this game cannot be measured; settings left alone'],
  [/^\[tune\] (record|sampled)/, 'info', (l) => `قياس الأداء${l.kv.verdict ? ': ' + l.kv.verdict : ''}`, (l) => `Tuning${l.kv.verdict ? ': ' + l.kv.verdict : ''}`],
  [/^\[renderer\.error/, 'error', () => 'حصل خطأ في واجهة البرنامج', () => 'A UI error was recorded'],
  [/^\[ipc\.slow/, 'warn', (l) => `عملية بطيئة (${l.kv.ms || '؟'} مللي)`, (l) => `Slow operation (${l.kv.ms || '?'} ms)`],
  [/^\[core\.rolledback/, 'warn', () => 'رجّعنا نسخة المشغّل القديمة بعد ما اللعبة وقعت', () => 'Rolled the emulator core back after a crash'],
];

// 2026-12-05 23:24:34 [launch] abnormal_exit id=... code=... -> { ts, cat, what, kv }
function parseLine(line) {
  const m = /^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}) \[([^\]]+)\]\s*(.*)$/.exec(String(line || ''));
  if (!m) return null;
  const rest = m[3] || '';
  const sp = rest.indexOf(' ');
  const what = sp < 0 ? rest : rest.slice(0, sp);
  const kv = {};
  const re = /([A-Za-z_][\w.]*)=("[^"]*"|\S+)/g;
  let k;
  while ((k = re.exec(rest))) kv[k[1]] = k[2].replace(/^"|"$/g, '');
  return { ts: m[1], cat: m[2], what, kv, raw: String(line) };
}

function describe(l, lang) {
  const head = `[${l.cat}]${l.what ? ' ' + l.what : ''}`;
  for (const [re, level, ar, en] of MAP) {
    if (re.test(head) || re.test(l.raw)) {
      const fn = lang === 'en' ? en : ar;
      let text = '';
      try { text = String(fn(l) || ''); } catch { text = ''; }
      return { text: text || head, level };
    }
  }
  return null;
}

// digest(text, { lang, limit }) -> { entries, technical, total }
// entries: newest last, each { t, tEnd, count, text, level, detail }
function digest(text, { lang = 'ar', limit = 300 } = {}) {
  const lines = String(text || '').split('\n');
  const out = [];
  let technical = 0;
  let technicalFrom = '';
  const push = (e) => {
    const prev = out[out.length - 1];
    if (prev && prev.key === e.key) { prev.count++; prev.tEnd = e.t; prev.detail = e.detail; return; }
    out.push(e);
  };
  for (const line of lines) {
    if (!line.trim()) continue;
    if (SETTINGS_NOISE.test(line)) { technical++; if (!technicalFrom) technicalFrom = line.slice(0, 19); continue; }
    const l = parseLine(line);
    if (!l) { technical++; if (!technicalFrom) technicalFrom = line.slice(0, 19); continue; }
    const d = describe(l, lang);
    if (!d) { technical++; if (!technicalFrom) technicalFrom = line.slice(0, 19); continue; }
    push({ key: `${d.level}|${d.text}`, t: l.ts, tEnd: l.ts, count: 1, text: d.text, level: d.level, detail: line });
  }
  const entries = out.slice(-limit);
  return { entries, technical, technicalFrom, total: out.length };
}

module.exports = { digest, parseLine, describe, MAP };
