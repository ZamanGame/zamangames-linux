// Zaman Games - display modes (Helper A): rail / grid / list / tv.
// Segmented control on the home and library top bars. The integrator wires
// persistence; this module reads/writes GH.state.settings.display.mode through
// GH.patchSettings({ display: { mode } }) and applies the visual side:
//   rail/grid/list -> body[data-dmode] consumed by home/library renderers
//   tv             -> html[data-ui-scale="tv"] (1.25x root) + big-picture layout
(() => {
  Object.assign(I18N.ar, { dmMode: 'شكل العرض', dmRail: 'كروت', dmList: 'قائمة', dmTv: 'تليفزيون', dmHint: 'بتختار شكل الشاشة الرئيسية والمكتبة. تقدر تغيّره في أي وقت.' });
  Object.assign(I18N.en, { dmMode: 'Display mode', dmRail: 'Cards', dmList: 'List', dmTv: 'TV', dmHint: 'Sets the look of the home screen and the library. You can change it any time.' });

  const MODES = ['rail', 'list', 'tv'];
  const DEFAULT = 'tv';
  const t = (k) => GH.t(k) || k;
  // Saved values from older versions: grid becomes cards; anything unknown or missing is the default.
  const VALID = (m) => (m === 'grid' ? 'rail' : (MODES.includes(m) ? m : DEFAULT));
  const current = () => VALID((GH.state && GH.state.settings.display && GH.state.settings.display.mode));

  const bpActive = () => document.body.classList.contains('bp');
  function enterBp() { if (!bpActive()) { if (GH.bigPicture && GH.bigPicture.enter) GH.bigPicture.enter(); else document.getElementById('btnBp')?.click(); } }
  function exitBp() { if (bpActive()) { if (GH.bigPicture && GH.bigPicture.exit) GH.bigPicture.exit(); else document.getElementById('btnBp')?.click(); } }

  // Apply the visual side of a mode without touching settings.
  // opts.enterBp: set false on startup so we never force the overlay open on boot.
  function apply(mode, opts) {
    mode = VALID(mode);
    const enterBpOk = !opts || opts.enterBp !== false;
    if (mode === 'tv') document.documentElement.setAttribute('data-ui-scale', 'tv');
    else document.documentElement.removeAttribute('data-ui-scale');
    document.body.dataset.dmode = mode;
    if (mode === 'tv' && enterBpOk) enterBp();
    if (mode !== 'tv') exitBp();
  }

  async function set(mode, opts) {
    mode = VALID(mode);
    await GH.patchSettings({ display: { mode } }); // re-renders the view
    apply(mode, opts);
  }

  // The daily switch is gone: the choice lives in the wizard and in Settings only.
  function controlHtml() { return ''; }
  const label = (m) => t({ rail: 'dmRail', list: 'dmList', tv: 'dmTv' }[m]);
  function pickerHtml() {
    const m = current();
    return `<div class="dmode" role="group" aria-label="${GH.esc(t('dmMode'))}">${MODES.map(x =>
      `<button type="button" class="dmode-b${x === m ? ' on' : ''}" data-dmode="${x}" aria-pressed="${x === m}">${GH.esc(label(x))}</button>`).join('')}</div>`;
  }

  function bind(root) {
    root.querySelectorAll('[data-dmode]').forEach(b => { b.onclick = () => set(b.dataset.dmode); });
  }

  GH.modes = { MODES, current, apply, set, controlHtml, pickerHtml, bind };

  if (GH.registerSettingsSection) GH.registerSettingsSection('general', () => ({
    html: `<h3>${t('dmMode')}</h3><div class="hint">${t('dmHint')}</div><div id="dmPick">${pickerHtml()}</div>`,
    bind(d) {
      const box = d.querySelector('#dmPick');
      const wire = () => box.querySelectorAll('[data-dmode]').forEach(b => { b.onclick = async () => { await set(b.dataset.dmode); }; });
      wire();
    },
  }));

  // Reflect the stored mode on <html>/<body> without opening or closing the TV overlay
  // (the core honors settings.bigPicture on its own). Runs after every render so it also
  // fixes the first paint, when the settings were not loaded yet.
  const reflect = () => {
    const m = current();
    if (m === 'tv') document.documentElement.setAttribute('data-ui-scale', 'tv'); else document.documentElement.removeAttribute('data-ui-scale');
    document.body.dataset.dmode = m;
  };
  window.addEventListener('DOMContentLoaded', reflect);
  if (GH.onRender) GH.onRender(reflect);
})();
