# QA: UI scaling, bidi and layout leftovers (pkg/qa-scaling)

How the app is checked at 100/125/150/200% UI scale and four window sizes, what was
fixed in this package, and what is left for the integrator.

## How to run

```
# fake game folders once:
for s in ps1 ps2 ps3 psp genesis; do mkdir -p /tmp/fakeg/$s; for i in 1 2 3; do touch "/tmp/fakeg/$s/Game $i ($s).iso"; done; done

# one combo:            window size   Windows scale
SZ=1366x768 DSF=1.5 GH_USERDATA="$(mktemp -d)" GH_TEST_HOOK="$PWD/qa/run-matrix.js" \
  xvfb-run -a -s "-screen 0 8000x5000x24" npx electron --no-sandbox --force-device-scale-factor=1.5 .

# full 4x4 matrix (4 window sizes x 100/125/150/200%):
bash qa/run-matrix-full.sh
```

Scale factors follow the established convention from qa/REPORT.md: Windows display
scaling is simulated with `--force-device-scale-factor` (100% = 1, 125% = 1.25,
150% = 1.5, 200% = 2). The app's own UI-size slider (80-160%) multiplies the same
root font size, so the rem fixes here cover it too.

Screenshots land in `screenshots/<screen>-<size>@<dsf>.png`, machine findings in
`qa/results/<screen>-<size>@<dsf>.json`.

## What was fixed here

1. **Hardcoded px -> rem.** Source scan (`qa/check.js` scanSources) is now clean:
   zero px outside 0/1/2px hairlines, @media conditions, the `--ds-root` base
   definitions and intentional `max(..., 12px)` floors. a one-off px-to-rem script (since removed) (extended
   with dry-run, font-size scale snapping and JS inline-style support) did the
   mechanical pass; `src/ui/detail.js` margins and the `src/ui/library.js`
   IntersectionObserver rootMargin (px-only API, now derived from the live root
   font size) were done by hand.
2. **Off-scale font sizes.** Every computed font size on standard screens now sits on
   the type scale (.75/.8125/.875/1/1.25/1.5/2 rem). Token fixes in
   `src/css/theme.css` (`--zg-fs-md` 0.9375->1rem, `--zg-fs-lg` 1.1875->1.25rem,
   `--zg-fs-xxl` 2.125->2rem), literal sizes snapped, sub-14px-at-small-root sizes
   got a `max(..., 12px)` floor so the 12px minimum holds at 1366 (root 14px).
3. **Bidi.** One global pass in `src/ui/display-size.js` wraps each Latin run inside
   mixed Arabic/Latin text nodes in `<bdi dir="ltr">` (VOICE rule 8). It runs on
   first render, on every GH.onRender and on later DOM insertions (toasts, dialogs),
   and never touches pure-Arabic nodes, dir="ltr" subtrees, inputs or code. This
   fixes all h-bidi findings without editing shared string tables.
4. **Emoji/symbol glyphs in owned screens** (VOICE rule 6): `src/ui/home.js`,
   `src/ui/library.js`, `src/ui/needs.js` now use `GH.icon` SVGs or plain text
   instead of raw glyphs (gamepad, play, star, checkmark).
5. **Banned word** in `src/data/guides.json` (integrator patch): محاكي -> المشغّل.
6. **Regression tests**: `tests/ui-qa-scaling.test.js` locks the source scan, the
   type scale, the token values, the bidi regex and the voice rules. 167/167 pass.

## Results (qa/check.js fails, standard screens)

| check | before (ba67f8a, 1366x768@1, all screens) | after (same combo) | after (1920x1080@1, 3840x2160@1) |
|---|---|---|---|
| a-overflow | 0 | 0 | 0 |
| b-min-font | 1 | 0 | 0 |
| c-off-scale | 746 | 0 | 0 |
| h-bidi | 212 | 0 | 0 |
| c-px source scan | 41 | 0 | 0 |

1366x768 was also run at DSF 1/1.25/1.5/2 before and after; DSF only changes DPR
(root stays 16px), and results are identical per DSF.

## Status of the old "left for the integrator" list (verified 2026-11-26, 1.3.2 cycle)

- **e-emoji in shared chrome**: DONE. A scan of all shipped JS/CSS/HTML finds no emoji
  or symbol glyphs anywhere; pad button labels are text (Cross/Circle) or SVG icons.
- **dlg-accent**: DONE. The dialog matrix shows exactly one accent button per dialog.
- **g-contrast / f-backdrop / f-box-shadow**: RESOLVED in the live UI. The flat passes
  in design.css and modal.css override the cinematic theme; the full matrix at 1366x768
  reports 0 fail/warn findings on all 15 screens. Gradient/glow declarations remain in
  theme.css/shell.css/home.css/library.css but are either overridden (flat passes) or
  unreachable: ps-home.js replaces home.js's "home" view registration and ps-library.js
  replaces library.js's "library" registration, so the legacy renderers (and their CSS)
  never render. They are DEAD CODE pending removal (tests/library.test.js still imports
  src/ui/library.js helpers, so removal must update that test).
- **bigpicture / TV fluid sizing**: by design. TV.md documents rem sizing on a 100vh/54
  root; the matrix passes with it. No exemption needed in qa/check.js at current scope.

