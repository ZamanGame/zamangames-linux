# Design foundation (for the UI helpers)

Rules, in force from this commit:
1. Every length is rem (16px = 1rem). a one-off script (since removed) already converted all existing CSS (1px and 2px hairlines stay). Never write px for sizes. Inline styles in JS still have some px (19 places): convert them when you touch the file.
2. Root size comes from `src/css/design.css`: 14px under 1100 wide, 16px, 18px from 1920, 24px from 2560, 32px from 3200. TV mode / user scale: `html[data-ui-scale="tv"]` (x1.25) or `--ds-ui-scale`.
3. Colors, type scale, spacing, radius, motion are `--ds-*` tokens in design.css (the flat navy spec). Legacy `--zg-*` / `--bg` variables still exist in theme.css and app.css; migrate screens to `--ds-*` and delete the legacy use as you go.
4. Font: IBM Plex Sans Arabic 400/500/600 (SIL OFL), local files in src/assets/fonts. Cairo, Inter and Tajawal were removed.
5. Icons: `GH.icon(name, {size})` returns inline SVG sized in rem. No emoji in the UI.
6. Covers: flat navy tile with an initial, hue variation only inside #0b2a52 to #103258. No gradients, glows, stripes, blur.
7. Build: `node scripts/bundle-ui.js` joins scripts and styles into app.bundle.* (listed in src/index.html). Add new files to index.html, not to the bundle.
8. Test renders: /tmp scripts equivalent = launch with GH_TEST_HOOK at 1366x768, 1920x1080, 3840x2160 and 1920x1080 with --force-device-scale-factor=2.
