// Shared home strings + the greeting helper.
// History: this file used to render the U2 cover-first home (hero, shelves). The PS5-style
// home (src/ui/ps-home.js) replaced that view registration, so the renderer and its CSS
// (src/css/home.css) were removed as dead code in 1.3.2. What stays is what ps-home still
// uses: GH.greet() and the hm* strings.
(() => {
  const greet = GH.greet = () => { const h = new Date().getHours(); const ar = ((GH.state || {}).settings || {}).lang !== 'en';
    if (ar) return h < 5 ? 'لسه صاحي؟ يلا نلعب شوية' : h < 12 ? 'صباح الخير. جاهز تلعب؟' : h < 17 ? 'نهارك سعيد. تحب تلعب إيه؟' : h < 22 ? 'مساء الخير. يلا نلعب' : 'سهرة حلوة. نلعب إيه؟';
    return h < 5 ? 'Still up? Time for a game' : h < 12 ? 'Good morning. Ready to play?' : h < 17 ? 'Good afternoon. What are we playing?' : h < 22 ? 'Good evening. Time to play' : 'Late night. What are we playing?'; };
  Object.assign(I18N.ar, {
    hmKicker: 'كمّل من مكان ما وقفت', hmFeatured: 'جرّب دي', hmPlayNow: 'العب', hmDetails: 'التفاصيل',
    hmSeeAll: 'شوف الكل', hmShelves: 'أجهزتك', hmPlays: 'مرة لعب', hmLastPlayed: 'آخر مرة',
  });
  Object.assign(I18N.en, {
    hmKicker: 'Jump back in', hmFeatured: 'Featured', hmPlayNow: 'Play now', hmDetails: 'Details',
    hmSeeAll: 'See all', hmShelves: 'Your systems', hmPlays: 'plays', hmLastPlayed: 'Last played',
  });
})();
