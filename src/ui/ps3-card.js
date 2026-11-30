// PS3 game dialog card: which hardware tier the app detected, which quality mode that picks
// for this game right now, and a three-step start guide. Reads only what the app already
// knows (settings.hwProfile, the shared effectiveProfile engine, the readiness check).
(() => {
  const GH = window.GH; if (!GH || !GH.registerModalSection) return;
  const G = window.ZGGraphics || (window.G) || null;
  const esc = GH.esc || ((s) => String(s ?? ''));
  const lang = () => ((GH.state && GH.state.settings && GH.state.settings.lang) === 'en' ? 'en' : 'ar');
  const L = {
    ar: {
      title: 'بلايستيشن 3: إعداد جهازك',
      tier: { high: 'قوية', mid: 'متوسطة', low: 'محدودة' },
      mode: { performance: 'سرعة', balanced: 'متوازن', quality: 'جودة' },
      line: (t, m) => `إمكانيات جهازك: ${t}. الوضع المختار للعبة دي: ${m}.`,
      lineNoTier: (m) => `الوضع المختار للعبة دي: ${m}.`,
      change: 'تقدر تغيّره من «إعدادات اللعبة» تحت.',
      s1: 'فيرموير سوني', s2: 'اختار الوضع', s3: 'دوس العب',
      fw: { ok: 'متثبت', no: 'لسه مش متثبت', unk: 'بشوف' },
    },
    en: {
      title: 'PS3: your PC setup',
      tier: { high: 'strong', mid: 'mid-range', low: 'weak' },
      mode: { performance: 'Performance', balanced: 'Balanced', quality: 'Quality' },
      line: (t, m) => `Your PC: ${t}. Mode picked for this game: ${m}.`,
      lineNoTier: (m) => `Mode picked for this game: ${m}.`,
      change: 'You can change it under Game settings below.',
      s1: 'Sony firmware', s2: 'Pick a mode', s3: 'Press Play',
      fw: { ok: 'installed', no: 'not installed yet', unk: 'checking' },
    },
  };
  GH.registerModalSection((g) => {
    if (!g || g.system !== 'ps3') return null;
    const l = L[lang()];
    const st = (GH.state && GH.state.settings) || {};
    const tier = st.hwProfile && l.tier[st.hwProfile] ? st.hwProfile : '';
    let mode = 'balanced';
    try {
      const GR = window.ZGGraphics || null; // PS3 settings and seeding live under the rpcs3 id, also for the libretro core
      const eff = GR && GR.effectiveProfile ? GR.effectiveProfile('rpcs3', g.id, st) : null;
      if (eff && l.mode[eff.profile]) mode = eff.profile;
    } catch { /* fall back to balanced label */ }
    const line = tier ? l.line(l.tier[tier], l.mode[mode]) : l.lineNoTier(l.mode[mode]);
    return {
      pinned: true,
      html: `<div class="f2-sec" data-ps3card><div class="f2-lbl">${esc(l.title)}</div>
        <div data-ps3-line>${esc(line)}</div><div class="hint">${esc(l.change)}</div>
        <ol class="ps3-steps"><li data-ps3-s1>${esc(l.s1)}: <b data-ps3-fw>${esc(l.fw.unk)}</b></li><li>${esc(l.s2)}</li><li>${esc(l.s3)}</li></ol></div>`,
      async bind(root) {
        const fwEl = root.querySelector('[data-ps3-fw]'); if (!fwEl) return;
        try {
          const r = await (GH.invoke ? GH.invoke : window.api.invoke)('zg:readiness', g.id, {});
          fwEl.textContent = r && !r.error && r.state === 'ready' ? l.fw.ok : l.fw.no;
        } catch { fwEl.textContent = l.fw.no; }
      },
    };
  });
})();
