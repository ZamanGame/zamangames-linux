// لعبة النهارده: one game from the user's own library, chosen once a day, on the home screen.
// Same game all day, it rotates so nothing repeats until the library has had a turn, and
// "غيّرها" moves on to another one for today. Own files only: this + css/gameday.css.
// The picker helpers are pure (no DOM) and exported for tests/gameday.test.js.
(() => {
  // ---------- pure helpers ----------
  const hashStr = (s) => {
    let h = 2166136261 >>> 0; const str = String(s);
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h >>> 0;
  };
  const mulberry32 = (a) => () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const dayKey = (d) => {
    const x = d instanceof Date ? d : new Date(d);
    return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  };
  // Stable for one day + salt; games already picked on earlier days are skipped while any remain,
  // and yesterday's game is never served two days running unless it is the only one left.
  function pickId(ids, day, history, salt, avoid) {
    const all = (Array.isArray(ids) ? ids : []).filter((x) => typeof x === 'string' && x).slice().sort();
    if (!all.length) return null;
    const hist = new Set((Array.isArray(history) ? history : []).filter((x) => typeof x === 'string'));
    const pool = all.filter((id) => !hist.has(id));
    const base = pool.length ? pool : all;
    const no = new Set((Array.isArray(avoid) ? avoid : []).filter((x) => typeof x === 'string'));
    const fresh = base.filter((id) => !no.has(id));
    const use = fresh.length ? fresh : base;
    const rnd = mulberry32(hashStr(String(day) + '#' + (Number(salt) | 0)));
    return use[Math.min(use.length - 1, Math.floor(rnd() * use.length))];
  }
  // Today's state. prev = stored {day, id, salt}. A missing/removed game or a new day recomputes.
  function choose(games, now, prev, history) {
    const ids = (games || []).map((g) => g && g.id).filter(Boolean);
    const day = dayKey(now);
    if (!ids.length) return null;
    const alive = new Set(ids);
    if (!prev || prev.day !== day || !prev.id || !alive.has(prev.id)) {
      const salt = prev && prev.day === day ? (Number(prev.salt) | 0) + 1 : 0;
      const avoid = prev && prev.day !== day && prev.id ? [prev.id] : [];
      return { day, id: pickId(ids, day, history, salt, avoid), salt };
    }
    return { day: prev.day, id: prev.id, salt: Number(prev.salt) | 0 };
  }
  // "غيّرها": another game for the same day, a different salt keeps it stable once stored.
  function reroll(games, state, history) {
    const ids = (games || []).map((g) => g && g.id).filter(Boolean);
    const day = (state && state.day) || dayKey(new Date());
    const salt = (Number(state && state.salt) | 0) + 1;
    const avoid = state && state.id ? [state.id] : [];
    return { day, id: pickId(ids, day, history, salt, avoid), salt };
  }

  const api = { hashStr, mulberry32, dayKey, pickId, choose, reroll };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window === 'undefined' || !window.GH) return;

  // ---------- renderer ----------
  const GH = window.GH;
  Object.assign(I18N.ar, {
    zgdTitle: 'لعبة النهارده', zgdWhy: 'من مكتبتك', zgdPlay: 'العب', zgdDetails: 'التفاصيل',
    zgdShuffle: 'غيّرها', zgdShuffled: 'جبتلك لعبة تانية للنهارده',
  });
  Object.assign(I18N.en, {
    zgdTitle: 'Game of the day', zgdWhy: 'From your library', zgdPlay: 'Play', zgdDetails: 'Details',
    zgdShuffle: 'Shuffle', zgdShuffled: 'Another one for today',
  });
  const T = (k) => (GH.t ? GH.t(k) : k) || k;
  const E = (s) => (GH.esc ? GH.esc(s) : String(s == null ? '' : s));
  const LS_TODAY = 'zg.gd.today', LS_HIST = 'zg.gd.hist';
  const read = (k, d) => { try { const v = JSON.parse(window.localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
  const write = (k, v) => { try { window.localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage refused: keep it in memory for this run */ } };
  let memToday = null;
  const visible = () => (((GH.state || {}).games) || []).filter((g) => g && !g.hidden);

  function stateNow() {
    const games = visible();
    if (!games.length) return null;
    const prev = read(LS_TODAY, null) || memToday;
    const hist = (read(LS_HIST, []) || []).filter((x) => typeof x === 'string');
    const st = choose(games, new Date(), prev, hist);
    // A new day: yesterday's pick joins the history so it does not come back straight away.
    if (st && prev && prev.day !== st.day && prev.id && !hist.includes(prev.id)) {
      hist.push(prev.id);
      write(LS_HIST, hist.slice(-60));
    }
    if (st) { memToday = st; write(LS_TODAY, st); }
    return st;
  }
  function gameNow() {
    const st = stateNow();
    if (!st || !st.id) return null;
    return visible().find((g) => g.id === st.id) || null;
  }
  const artStyle = (g) => { try { return GH.covers && GH.covers.artStyle ? GH.covers.artStyle(g) : ''; } catch (e) { return ''; } };

  async function play(id) {
    if (GH.preflight) { const pf = await GH.invoke('g2:preflight', id); if (pf && !pf.ok) { GH.preflight.show(id, pf.problems || []); return; } }
    const r = await GH.launchGame(id);
    if (r && r.declined) return;
    if (!r || !r.ok) { GH.toast(T('errSpawn')); return; }
    const g = visible().find((x) => x.id === id);
    GH.toast(`${T('started')}: ${g ? g.title : ''}`);
    await GH.refresh();
  }

  function cardHtml(g) {
    const sys = GH.sysName ? GH.sysName(g.system) : g.system;
    return `<div class="zgd-card">
      <div class="zgd-art" style="${artStyle(g)}" aria-hidden="true"></div>
      <div class="zgd-txt"><span class="zgd-kicker">${E(T('zgdTitle'))}</span><b class="zgd-title" title="${E(g.title)}">${E(g.title)}</b><span class="zgd-sys">${E(sys)}</span></div>
      <div class="zgd-act">
        <button class="btn zgd-play" data-gd-play="${E(g.id)}">${GH.icon ? GH.icon('play', { size: 16 }) : ''}<span>${E(T('zgdPlay'))}</span></button>
        <button class="btn ghost" data-gd-open="${E(g.id)}">${E(T('zgdDetails'))}</button>
        <button class="btn ghost zgd-shuf" data-gd-shuffle="1">${E(T('zgdShuffle'))}</button>
      </div></div>`;
  }

  // Slot markup for the rail home (src/ui/ps-home.js); bind() fills it.
  const slotHtml = () => (visible().length ? `<section class="zgd" data-gd-slot aria-label="${E(T('zgdTitle'))}"></section>` : '');

  function mount(root) {
    const slot = root && root.querySelector ? root.querySelector('[data-gd-slot]') : null;
    if (!slot) return;
    const g = gameNow();
    if (!g) { slot.remove(); return; }
    slot.innerHTML = cardHtml(g);
    const bPlay = slot.querySelector('[data-gd-play]');
    const bOpen = slot.querySelector('[data-gd-open]');
    const bShuf = slot.querySelector('[data-gd-shuffle]');
    if (bPlay) bPlay.onclick = () => play(g.id);
    if (bOpen) bOpen.onclick = () => GH.openModal(g.id);
    if (bShuf) bShuf.onclick = () => { shuffle(); mount(root); };
  }

  // "غيّرها": another game for today (the rail strip button and the TV shelf header both call this).
  function shuffle() {
    const st = reroll(visible(), stateNow() || { day: dayKey(new Date()), salt: 0 }, read(LS_HIST, []));
    memToday = st; write(LS_TODAY, st);
    GH.toast(T('zgdShuffled'));
    return st;
  }

  GH.gameDay = { html: slotHtml, bind: mount, game: gameNow, shuffle, title: () => T('zgdTitle') };
})();
