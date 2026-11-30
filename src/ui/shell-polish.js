// OWNER: U4 — Shell polish behaviors that CSS alone cannot do.
// Screen-switch feedback: one short fade on the content container when the view
// changes (nav clicks / [data-view] clicks). The old per-card stagger replayed a
// 420ms transform+opacity animation on every card at every render, which read as
// heavy navigation; a single container fade composites one layer instead.
// No DOM structure, IDs or behavior are changed; pure additive styling.
(() => {
  try {
    let arm = false; // only real view switches fade, not the first paint
    document.addEventListener('click', (e) => {
      try { if (e.target.closest && e.target.closest('[data-view]')) arm = true; } catch (_) {}
    }, true);
    GH.onRender(() => {
      try {
        const content = document.getElementById('content');
        if (!content || !arm) return;
        arm = false;
        content.classList.remove('u4-fade');
        void content.offsetWidth; // restart the animation
        content.classList.add('u4-fade');
      } catch (_) {}
    });
  } catch (_) {}
})();
