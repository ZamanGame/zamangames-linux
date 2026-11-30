# Zaman Games - Style Guide (U1 design system)

The design system lives in two files:

| File | Contents |
|---|---|
| `src/css/fonts.css` | `@font-face` for the bundled OFL fonts in `src/assets/fonts/` |
| `src/css/theme.css` | All design tokens (`--zg-*`) plus component polish overrides |

Both must be linked in `index.html`, `theme.css` **last** (see integration note).

## Tokens

All values are CSS custom properties on `:root`, prefixed `--zg-`. Never hardcode
colors, radii, shadows, spacing, or durations in feature css; use the tokens.
The legacy tokens app.css already uses (`--bg`, `--panel`, `--panel2`, `--line`,
`--text`, `--mute`, `--accent`, `--accent2`, `--r`) are aliased to the new
tokens, so existing css keeps working.

### Color
- Surfaces: `--zg-bg` (app backdrop), `--zg-bg-elev`, `--zg-panel`, `--zg-panel-2`,
  `--zg-line`, `--zg-line-strong`
- Text: `--zg-text`, `--zg-mute`, `--zg-faint`
- Brand/state: `--zg-accent` (violet), `--zg-accent-2` (cyan), `--zg-accent-soft`
  (translucent accent for fills/focus rings), `--zg-gold` (favorites),
  `--zg-ok`, `--zg-bad`

### Shape
- Radii: `--zg-r-sm` 8, `--zg-r-md` 12, `--zg-r-lg` 16, `--zg-r-xl` 22, `--zg-r-pill`
- Shadows: `--zg-shadow-1` (resting), `--zg-shadow-2` (raised), `--zg-shadow-3`
  (modal/toast), `--zg-glow-accent` (hover/focus on cards)

### Spacing
`--zg-sp-1`..`--zg-sp-7` = 4 / 8 / 12 / 16 / 24 / 32 / 48 px. Use the scale, not
raw px, for margins and padding.

### Typography
- `--zg-font-ui`: Inter (Latin) with Cairo fallback for Arabic. Default for body/UI.
- `--zg-font-display`: Cairo first. Headings, brand, big numbers.
- Tajawal is bundled as an Arabic body alternative if a denser cut is wanted.
- Sizes: `--zg-fs-xs/sm/md/lg/xl/xxl` = 12 / 13 / 15 / 19 / 24 / 34 px.
- Arabic is the primary locale (`<html lang="ar" dir="rtl">`); always use logical
  properties (`margin-inline-start`, `inset-inline-end`, `border-start-start-radius`)
  so RTL and LTR both lay out correctly.

### Motion
- Easings: `--zg-ease-out` (standard), `--zg-ease-spring` (slight overshoot, hovers).
- Durations: `--zg-dur-fast` 120ms, `--zg-dur-med` 220ms, `--zg-dur-slow` 380ms.
- A `zg-fade-up` keyframe reveals views; `prefers-reduced-motion` disables animation.

## Rules for feature packages

1. New styles go in your own `src/css/<feature>.css`, scoped by a class prefix.
2. Consume `--zg-*` tokens (or the legacy aliases). Do not redefine `:root` tokens.
3. Keep `html[data-theme]` variants working: reference tokens, never raw hex, in
   component rules. The onboarding themes (light/contrast) override the legacy
   aliases; token-driven rules follow automatically.
4. Escape user data, animate only `transform` and `opacity`, and honor
   `prefers-reduced-motion`.

## Fonts

Cairo (variable, 200-1000), Inter (variable, 100-900) and Tajawal
(400/500/700/800) are bundled under `src/assets/fonts/`, all SIL Open Font
License; license texts are next to the font files. No CDN or network fetch.
