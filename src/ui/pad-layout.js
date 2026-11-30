// Per-console button layout choice, shown in each Nintendo console's settings block.
(() => {
  const SYS = ['nes', 'snes', 'gba', 'ds'];
  Object.assign(I18N.ar, {
    plTitle: 'أزرار الدراع',
    plPos: 'زي مكان الأزرار على الجهاز القديم', plNames: 'زي الاسم المكتوب على دراعك',
    plHint: 'الأولى: الزرار اللي تحت هو B زي ما كان في الجهاز الأصلي. التانية: الزرار المكتوب عليه A يشتغل A، وكمان X وY.',
    plSaved: 'اتحفظ. هيشتغل أول ما تفتح اللعبة.',
  });
  Object.assign(I18N.en, {
    plTitle: 'Controller buttons',
    plPos: 'Same positions as the original console', plNames: 'Same names as printed on your pad',
    plHint: 'First: the bottom button is B, like on the original console. Second: the button labelled A acts as A, and the same for X and Y.',
    plSaved: 'Saved. It applies the next time you start a game.',
  });
  GH.padLayoutHtml = (sysId) => {
    if (!SYS.includes(sysId)) return '';
    const cur = ((GH.state && GH.state.settings && GH.state.settings.padLayout) || {})[sysId] === 'names' ? 'names' : 'position';
    const o = (v, k) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${GH.t(k)}</option>`;
    return `<div class="frow pl-row"><div>${GH.t('plTitle')}</div><select data-pl-sys="${sysId}" aria-label="${GH.t('plTitle')}">${o('position', 'plPos')}${o('names', 'plNames')}</select></div><p class="hint pl-hint">${GH.t('plHint')}</p>`;
  };
  document.addEventListener('change', (e) => {
    const el = e.target && e.target.closest && e.target.closest('[data-pl-sys]');
    if (!el) return;
    const padLayout = { [el.dataset.plSys]: el.value === 'names' ? 'names' : 'position' };
    GH.patchSettings({ padLayout }).then(() => { if (GH.toast) GH.toast(GH.t('plSaved')); });
  });
})();
