// Play history: what was played, when and for how long, newest day first.
// Reads the existing sessions log; loads a page at a time so a long history never slows the app.
(() => {
  const esc = GH.esc;
  Object.assign(I18N.ar, {
    hisNav: 'سجل اللعب', hisTitle: 'سجل اللعب',
    hisEmptyH: 'لسه مفيش سجل', hisEmpty: 'أول ما تلعب لعبة هتتسجل هنا.',
    hisToday: 'النهارده', hisYesterday: 'امبارح', hisMore: 'اعرض أكتر',
    hisWeek: 'الأسبوع ده', hisAll: 'الإجمالي', hisSessions: 'مرة', hisFailed: 'ماشتغلتش', hisGone: 'لعبة مش في المكتبة',
    hisLessMin: 'أقل من دقيقة', hisH: 'ساعة', hisM: 'دقيقة',
    hisDays: ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'],
  });
  Object.assign(I18N.en, {
    hisNav: 'Play history', hisTitle: 'Play history',
    hisEmptyH: 'No history yet', hisEmpty: 'Games you play will show up here.',
    hisToday: 'Today', hisYesterday: 'Yesterday', hisMore: 'Show more',
    hisWeek: 'This week', hisAll: 'All time', hisSessions: 'plays', hisFailed: 'did not start', hisGone: 'Game not in the library',
    hisLessMin: 'Under a minute', hisH: 'h', hisM: 'min',
    hisDays: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  });
  const t = (k) => GH.t(k);
  const L = () => I18N[GH.state.settings.lang === 'en' ? 'en' : 'ar'];
  const PAGE = 60;
  let limit = PAGE;

  const p2 = (n) => String(n).padStart(2, '0');
  const dayKey = (ts) => { const d = new Date(ts); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); };
  const dayLabel = (ts) => {
    const k = dayKey(ts), now = Date.now();
    if (k === dayKey(now)) return t('hisToday');
    if (k === dayKey(now - 86400000)) return t('hisYesterday');
    const d = new Date(ts);
    return L().hisDays[d.getDay()] + ' ' + p2(d.getDate()) + '/' + p2(d.getMonth() + 1) + '/' + d.getFullYear();
  };
  const clock = (ts) => { const d = new Date(ts); return p2(d.getHours()) + ':' + p2(d.getMinutes()); };
  const dur = (secs) => {
    if (secs < 60) return t('hisLessMin');
    const h = Math.floor(secs / 3600), m = Math.floor((secs % 3600) / 60);
    return (h ? h + ' ' + t('hisH') + ' ' : '') + (m ? m + ' ' + t('hisM') : '').trim();
  };

  function row(s) {
    const g = (GH.state.games || []).find((x) => x.id === s.id);
    const secs = Math.max(0, Math.round(((s.end || s.start) - s.start) / 1000));
    const title = g ? g.title : t('hisGone');
    const art = g ? `<span class="his-art" style="${esc(GH.covers && GH.covers.artStyle ? GH.covers.artStyle(g) : '')}">${g.cover ? '' : esc(GH.covers && GH.covers.initial ? GH.covers.initial(g.title) : '')}</span>` : '<span class="his-art"></span>';
    const meta = s.failed ? `<span class="his-bad">${t('hisFailed')}</span>` : esc(dur(secs));
    return `<button class="his-row" ${g ? `data-his-open="${esc(g.id)}"` : 'disabled'}>${art}<span class="his-main"><b>${esc(title)}</b><span class="his-sub">${g ? esc(GH.sysName(g.system)) : ''}</span></span><span class="his-meta"><span dir="ltr">${clock(s.start)}</span>${meta}</span></button>`;
  }

  function draw(root, list, stats) {
    if (!list.length) { root.innerHTML = `<h2>${t('hisTitle')}</h2><div class="his-empty"><b>${t('hisEmptyH')}</b><p>${t('hisEmpty')}</p></div>`; return; }
    const wk = stats && stats.perWeek && stats.perWeek[stats.perWeek.length - 1];
    const thisWeek = wk && wk.week === weekKey() ? wk : { seconds: 0, sessions: 0 };
    const sum = `<div class="his-sum"><div><span>${t('hisWeek')}</span><b>${esc(dur(thisWeek.seconds))}</b><i>${thisWeek.sessions} ${t('hisSessions')}</i></div><div><span>${t('hisAll')}</span><b>${esc(dur(stats.total.seconds))}</b><i>${stats.total.sessions} ${t('hisSessions')}</i></div></div>`;
    let html = '', cur = '';
    for (const s of list) {
      const k = dayKey(s.start);
      if (k !== cur) { if (cur) html += '</div>'; cur = k; html += `<h3 class="his-day">${esc(dayLabel(s.start))}</h3><div class="his-list">`; }
      html += row(s);
    }
    html += '</div>';
    const more = list.length >= limit ? `<button class="btn ghost" id="hisMore">${t('hisMore')}</button>` : '';
    root.innerHTML = `<h2>${t('hisTitle')}</h2>${sum}${html}${more}`;
  }
  function weekKey() {
    const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
  }

  const bind = async (root) => {
    const host = root.querySelector('.his'); if (!host) return;
    const load = async () => {
      let list = [], stats = null;
      try { const r = await GH.invoke('sessions:list', { limit }); list = (r && r.sessions) || []; stats = await GH.invoke('sessions:stats', { weeks: 1 }); } catch { /* empty */ }
      draw(host, list, stats || { total: { seconds: 0, sessions: 0 }, perWeek: [] });
    };
    host.onclick = (e) => {
      const o = e.target.closest('[data-his-open]'); if (o) { GH.openModal(o.dataset.hisOpen); return; }
      if (e.target.closest('#hisMore')) { limit += PAGE; load(); }
    };
    limit = PAGE; await load();
  };

  GH.registerView({ id: 'history', icon: 'clock', label: (tt) => tt('hisNav'), render: () => '<div class="his"></div>', bind });
})();
