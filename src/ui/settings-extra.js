// OWNER: F3. Settings extras: themes, doctor panel, backup UI, settings search. Uses only window.GH.
(() => {
  const esc = GH.esc;
  // own stylesheet: settings screen, needs page, help extras, free games card.
  // (integrator may add <link rel="stylesheet" href="css/settings.css"> to index.html;
  // this keeps local dev working without touching index.html)
  try {
    if (document.querySelector && !document.querySelector('link[href="css/settings.css"]')) {
      const l = document.createElement('link');
      l.rel = 'stylesheet'; l.href = 'css/settings.css';
      document.head.appendChild(l);
    }
  } catch (e) { /* stub DOM in tests */ }
  Object.assign(I18N.ar, {
    f3ThDark: 'غامق', f3ThLight: 'فاتح', f3ThContrast: 'ألوان واضحة جداً',
    f3Doctor: 'الدكتور: بيشوف ويصلّح أجهزتك', f3Running: 'بشوف...', f3Pass: 'تمام', f3Fail: 'ناقصه حاجة', f3Basic: 'فحص بسيط.',
    f3Repair: 'الدكتور يصلّح اللي يقدر عليه', f3Repairing: 'الدكتور بيصلّح', f3Repaired: 'الدكتور صلّح {n} حاجة.', f3RepairNone: 'مفيش حاجة الدكتور يقدر يصلّحها دلوقتي.',
    f3Emulator: 'المشغّل', f3Core: 'الـ core', f3Games: 'فولدر الألعاب', f3Bios: 'ملفات BIOS', f3Fix: 'الحل', f3Cmd: 'الأمر', f3Unverified: 'أوامر التشغيل لسه مش متأكدة',
    f3r_emulator_missing: 'مش لاقي المشغّل. اختار ملفه (exe)، أو دوس «حدد مكان المشغّل».',
    f3r_emulator_notset: 'لسه ماقولتليش المشغّل فين.',
    f3r_core_missing: 'الـ core بتاع الجهاز ده مش في RetroArch. نزّله من Online Updater جوه RetroArch.',
    f3r_core_notset: 'لسه ماقولتليش فولدر الـ cores فين.',
    f3r_games_missing: 'مش لاقي فولدر الألعاب، أو هو فاضي. تحب تختاره بإيدك؟',
    f3r_games_notset: 'لسه ماقولتليش ألعاب الجهاز ده فين.',
    f3r_bios_missing: 'مش لاقي ملفات BIOS. لازم تطلّعها من جهازك إنت، أنا مش بوفّرها.',
    f3r_bios_notset: 'لسه ماقولتليش فولدر BIOS بتاع الجهاز ده فين.',
    f3r_unverified: 'أوامر تشغيل المشغّل ده لسه مش متأكدة. جرّب زرار (--help) في الإعدادات.',
    f3r_disabled: 'الجهاز ده مقفول عندك.', f3r_unsupported: 'مش بدعم الجهاز ده دلوقتي.',
    f3r_unknown: 'في مشكلة مش فاهمها. التفاصيل جنبها.',
    f3Export: 'احفظ نسخة احتياطية', f3Import: 'استرجع نسخة احتياطية', f3Unavail: 'النسخة الاحتياطية مش متاحة في النسخة دي.',
    });
  Object.assign(I18N.en, {
    f3ThDark: 'Dark', f3ThLight: 'Light', f3ThContrast: 'High contrast',
    f3Doctor: 'System doctor', f3Running: 'Checking...', f3Pass: 'OK', f3Fail: 'Needs fixing', f3Basic: 'Basic check (the advanced doctor module is not present in this build).',
    f3Repair: 'Let the Doctor fix it', f3Repairing: 'The Doctor is fixing', f3Repaired: 'The Doctor fixed {n} thing(s).', f3RepairNone: 'Nothing for the Doctor to fix right now.',
    f3Emulator: 'Emulator', f3Core: 'Core', f3Games: 'Games folder', f3Bios: 'BIOS files', f3Fix: 'Fix', f3Cmd: 'Command', f3Unverified: 'Arguments not verified yet',
    f3r_emulator_missing: 'Emulator not found. Pick its exe, or use Detect in Settings.',
    f3r_emulator_notset: 'No emulator path is set.',
    f3r_core_missing: 'The core for this system was not found in the RetroArch folder. Get it from RetroArch Online Updater.',
    f3r_core_notset: 'No cores folder is set.',
    f3r_games_missing: 'Games folder is missing or empty. Choose the folder with your own copies.',
    f3r_games_notset: 'No games folder is set for this system.',
    f3r_bios_missing: 'BIOS files not found. They must be dumps from your own console; the app does not provide them.',
    f3r_bios_notset: 'No BIOS folder is set for this system.',
    f3r_unverified: 'Launch arguments for this emulator are unverified. Try the --help test button in Settings.',
    f3r_disabled: 'This system is disabled.', f3r_unsupported: 'This system is not supported here.',
    f3r_unknown: 'Unknown problem. The technical detail is shown beside it.',
    f3Export: 'Export backup', f3Import: 'Import backup', f3Unavail: 'Backup is not available in this build.',
    });

  const t = (k) => GH.t(k);
  const THEMES = ['dark', 'light', 'contrast'];
  const SW = { dark: ['#02183f', '#071f45', '#0465a6', '#e8edf4'], light: ['#f3f5f9', '#ffffff', '#0465a6', '#14181f'], contrast: ['#000000', '#ffffff', '#ffd400', '#00e5ff'] };
  const THKEY = { dark: 'f3ThDark', light: 'f3ThLight', contrast: 'f3ThContrast' };

  // ---- safe backend call: a missing channel (package not merged yet) is not an error
  async function callOpt(ch, ...a) {
    try { return await GH.invoke(ch, ...a); }
    catch (e) { return { __unavailable: true, error: String(e && e.message || e) }; }
  }

  // ---- themes
  function applyTheme(id) {
    if (!THEMES.includes(id)) id = 'dark';
    document.documentElement.dataset.theme = id;
    try { localStorage.setItem('f3.theme', id); } catch {}
  }
  try { applyTheme(localStorage.getItem('f3.theme') || 'dark'); } catch { applyTheme('dark'); }
  async function setTheme(id) { applyTheme(id); await GH.patchSettings({ theme: id }); }
  GH.onRender(() => { const s = GH.state && GH.state.settings; if (s && THEMES.includes(s.theme) && document.documentElement.dataset.theme !== s.theme) applyTheme(s.theme); });

  // ---- doctor report normalization (tolerant: the doctor module defines the exact shape)
  const KINDS = ['emulator', 'core', 'games', 'bios'];
  function kindOf(s) {
    s = String(s || '').toLowerCase();
    if (/core/.test(s)) return 'core';
    if (/bios|firmware|keys/.test(s)) return 'bios';
    if (/rom|game|folder|dir/.test(s)) return 'games';
    if (/emu|exe|retroarch|binary/.test(s)) return 'emulator';
    return null;
  }
  // returns a translation key for a reason code or free text
  function reasonKey(r) {
    const s = String(typeof r === 'string' ? r : (r && (r.code || r.reason || r.message || r.key)) || '').toLowerCase();
    if (/unverified|not_verified|verified.?false/.test(s)) return 'f3r_unverified';
    if (/disabled/.test(s)) return 'f3r_disabled';
    if (/unsupported/.test(s)) return 'f3r_unsupported';
    const k = kindOf(s);
    if (!k) return 'f3r_unknown';
    return 'f3r_' + k + (/not_set|notset|unset|empty|no_|not set|none/.test(s) ? '_notset' : '_missing');
  }
  const rawOf = (r) => typeof r === 'string' ? r : (r && (r.code || r.reason || r.message)) || '';
  function entriesOf(r) {
    if (!r || r.__unavailable) return [];
    if (Array.isArray(r)) return r;
    for (const k of ['systems', 'report', 'results', 'items']) if (r[k]) return entriesOf(r[k]);
    if (typeof r === 'object') return Object.entries(r).filter(([, v]) => v && typeof v === 'object').map(([k, v]) => ({ id: k, ...v }));
    return [];
  }
  function normalize(r) {
    return entriesOf(r).map((e) => {
      const id = e.system || e.id || e.systemId || e.name;
      const rows = []; // {kind, ok, reason}
      const add = (kind, ok, reason) => rows.push({ kind: kind || kindOf(rawOf(reason)), ok: !!ok, reason });
      if (Array.isArray(e.checks)) e.checks.forEach(c => add(kindOf(c.key || c.id || c.name || c.kind) || kindOf(rawOf(c.reason || c.code)), c.ok ?? c.pass ?? c.passed, c.reason || c.code || c.message));
      else if (e.checks && typeof e.checks === 'object') Object.entries(e.checks).forEach(([k, v]) => add(kindOf(k), typeof v === 'object' ? (v.ok ?? v.pass) : v, typeof v === 'object' ? (v.reason || v.code) : null));
      const list = [].concat(e.reasons || e.problems || e.errors || [], e.reason ? [e.reason] : []);
      list.forEach(x => { if (!rows.some(r => !r.ok && r.reason === x)) add(kindOf(rawOf(x)), false, x); });
      let ok = e.ok ?? e.pass ?? e.passed ?? (e.status ? /^(pass|ok)$/i.test(e.status) : undefined);
      const bad = rows.filter(r => !r.ok);
      if (ok === undefined) ok = bad.length === 0;
      if (!ok && !bad.length) rows.push({ kind: null, ok: false, reason: 'unknown' });
      return { id, ok: !!ok, rows, command: e.command || e.preview || null, unverified: e.verified === false };
    });
  }
  // Basic client-side report built from state(): used when doctor:run is not installed.
  function basicReport() {
    const S = GH.state; if (!S) return [];
    return S.systems.filter(s => s.enabled !== false).map(s => {
      const cfg = S.settings.systems[s.id] || {}; const rows = [];
      const emuOk = !!(S.emuStatus && S.emuStatus[s.emulator]);
      rows.push({ kind: 'emulator', ok: emuOk, reason: 'emulator_missing' });
      rows.push({ kind: 'games', ok: !!cfg.romsDir, reason: 'games_folder_not_set' });
      if (s.bios && s.bios.required) { const b = S.bios && S.bios[s.id]; rows.push({ kind: 'bios', ok: !!(b && b.found > 0), reason: cfg.biosDir ? 'bios_missing' : 'bios_not_set' }); }
      return { id: s.id, ok: rows.every(r => r.ok), rows, command: null, unverified: false };
    });
  }
  let lastReport = null, basic = false;
  async function runDoctor() {
    const r = await callOpt('doctor:run');
    if (r && r.__unavailable) { basic = true; lastReport = basicReport(); }
    else { basic = false; lastReport = normalize(r); }
    return lastReport;
  }
  const KLABEL = { emulator: 'f3Emulator', core: 'f3Core', games: 'f3Games', bios: 'f3Bios' };
  function doctorHtml(rep) {
    if (!rep || !rep.length) return `<div class="f3-muted">${esc(t('f3Running'))}</div>`;
    return (basic ? `<div class="f3-muted">${esc(t('f3Basic'))}</div>` : '') + rep.map(e => {
      const items = e.rows.filter(r => !r.ok || KINDS.includes(r.kind)).map(r => {
        const label = r.kind ? t(KLABEL[r.kind]) : '';
        const reason = !r.ok ? `<span class="f3-t">${esc(t(reasonKey(r.reason)))}</span>${reasonKey(r.reason) === 'f3r_unknown' && rawOf(r.reason) ? `<span class="f3-code">${esc(rawOf(r.reason))}</span>` : ''}` : '<span class="f3-t"></span>';
        const fixable = !r.ok && ['emulator', 'games', 'bios'].includes(r.kind);
        return `<li><span class="pill ${r.ok ? 'ok' : 'bad'}"><i class="f3-dot ${r.ok ? 'ok' : 'bad'}"></i> ${esc(label)}</span>${reason}${fixable ? `<button class="btn ghost sm" data-f3fix="${esc(e.id)}:${r.kind}">${esc(t('f3Fix'))}</button>` : ''}</li>`;
      }).join('');
      return `<div class="f3-sys" data-f3sys="${esc(e.id)}"><div class="f3-sys-h"><b>${esc(GH.sysName(e.id) || e.id)}</b>
        <span class="pill ${e.ok ? 'ok' : 'bad'}"><i class="f3-dot ${e.ok ? 'ok' : 'bad'}"></i> ${e.ok ? esc(t('f3Pass')) : esc(t('f3Fail'))}</span>${e.unverified ? `<span class="pill neutral">${esc(t('f3Unverified'))}</span>` : ''}</div>
        <ul class="f3-reasons">${items}</ul>${e.command ? `<div class="f3-cmd" title="${esc(t('f3Cmd'))}">${esc(Array.isArray(e.command) ? GH.fmtArgs(e.command) : e.command)}</div>` : ''}</div>`;
    }).join('');
  }
  // "fix" only sets a path the user picks. It never downloads.
  async function fix(sysId, kind) {
    const S = GH.state; const sys = S.systems.find(s => s.id === sysId); if (!sys) return false;
    const p = await GH.invoke('pick', kind === 'emulator' ? 'file' : 'folder'); if (!p) return false;
    const r = await callOpt('doctor:fix', { system: sysId, kind, path: p });
    if (r && r.__unavailable) {
      if (kind === 'emulator') await GH.patchSettings({ emulators: { [sys.emulator]: { path: p } } });
      else await GH.patchSettings({ systems: { [sysId]: { [kind === 'games' ? 'romsDir' : 'biosDir']: p } } });
    } else await GH.refresh();
    return true;
  }
  function bindDoctor(root, rerender) {
    const box = root.querySelector('[data-f3doctor]');
    const draw = () => { box.innerHTML = doctorHtml(lastReport); };
    root.querySelectorAll('[data-f3fix]').forEach(() => {});
    root.addEventListener('click', async (ev) => {
      const b = ev.target.closest('[data-f3fix]'); if (!b) return;
      const [sys, kind] = b.dataset.f3fix.split(':');
      if (await fix(sys, kind)) { await runDoctor(); (rerender || draw)(); }
    });
    return { draw, run: async () => { box.innerHTML = `<div class="f3-muted">${esc(t('f3Running'))}</div>`; await runDoctor(); draw(); } };
  }

  // ---- settings sections
          
  GH.f3 = Object.assign(GH.f3 || {}, { callOpt, runDoctor, normalize, reasonKey, doctorHtml, fix, bindDoctor, setTheme, applyTheme, THEMES, getReport: () => lastReport });
})();
