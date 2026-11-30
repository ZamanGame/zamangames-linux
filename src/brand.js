// SINGLE PLACE to rename the app. Edit this file only, then run: npm run brand
// (scripts/brand-sync.js copies these values into package.json; the installer and README are generated from it).
const BRAND = {
  id: 'zamangames',                       // internal id, lowercase ascii
  name: { ar: 'ألعاب زمان', en: 'Zaman Games' },   // display names (working name, not final)
  exeName: 'ZamanGames',                  // ascii: Windows exe, install folder, shortcut name
  dataDir: 'ZamanGames',                  // folder in %APPDATA% for settings
  legacyDataDirs: ['GameHall'],           // old folders to migrate settings from, if found
  company: { ar: 'سنا للبرمجيات', en: 'Sana Software' },
  country: { ar: 'مصر', en: 'Egypt' },
  year: 2026,
  slogan: 'زمان اللي جاي أحلى',
  dedicationNames: ['سنا', 'عادل'],
  contactEmail: 'zamangames.eg@gmail.com',
  appId: 'com.sanasoftware.zamangames',
};
BRAND.copyright = `© ${BRAND.year} ${BRAND.company.en} (${BRAND.company.ar})`;
if (typeof module !== 'undefined') module.exports = BRAND;
if (typeof window !== 'undefined') window.BRAND = BRAND;
