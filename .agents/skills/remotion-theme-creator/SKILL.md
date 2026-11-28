---
name: remotion-theme-creator
description: >
  Creates and registers new decoupled visual ThemeConfig presets for Remotion compositions in
  this repository without modifying core rendering components. Use whenever the user asks to
  "crear un nuevo tema visual para Remotion", "añadir una paleta de colores o estética para un
  canal o juego", "personalizar tipografía, degradados o decoraciones de los Shorts/VODs", or
  define a custom reusable brand preset in `src/remotion/themes/`.
---

# Remotion Theme Creator (`ThemeConfig`)

Design and register new injectable visual themes in `src/remotion/themes/` validated by `ThemeConfigSchema` (`src/shared/schemas/theme.schema.ts`), so any creator, channel, or game aesthetic can be switched with a single `"theme": "<id>"` entry in `config.json`.

## Built-In Presets
- `vice-city` ([`viceCityTheme.ts`](../../../src/remotion/themes/viceCityTheme.ts)): Retro-neon Miami diagonal gradient (`#2B32B2` → `#8A2BE2` → `#FF1E8A`), cyan (`#00F5D4`) & pink (`#FF2A85`) highlights, `#120422` stroke, subtle palm silhouettes.
- `minimal-dark` ([`minimalDarkTheme.ts`](../../../src/remotion/themes/minimalDarkTheme.ts)): Clean editorial slate/graphite with crisp lime/amber highlights.
- `high-energy` ([`highEnergyTheme.ts`](../../../src/remotion/themes/highEnergyTheme.ts)): Punchy esports crimson-to-gold kinetic preset with tactical grid atmosphere.

## How to Add a New Theme Preset

### Option A: Inline Project-Only Theme (No Code Changes)
Pass `"customTheme"` directly in `config.json` conforming to `ThemeConfigSchema` (see [references/theme-tokens-reference.md](references/theme-tokens-reference.md)). The pipeline validates it with Zod and embeds it directly into `edit-plan.json`.

### Option B: Register a Reusable Repository Preset
1. **Create the preset file** `src/remotion/themes/<camelName>Theme.ts` and validate with `ThemeConfigSchema.parse(...)`.
2. **Add the theme ID** to `ThemeIdSchema` in `src/shared/schemas/theme.schema.ts`.
3. **Register it** in `THEME_PRESETS` inside `src/remotion/themes/index.ts`.
4. *(Optional)* If adding a new `backgroundAtmosphere` decoration style (e.g., geometric waves, scanlines, corner emblems), add the enum value to `ThemeDecorationsSchema.shape.backgroundAtmosphere` and render it inside `src/remotion/themes/ThemeBackdrop.tsx` with `pointerEvents: 'none'`.
5. **Verify:**
   ```bash
   npm run typecheck
   npm test
   npx remotion still src/remotion/index.ts ShortForm out/theme-preview.png --frame=72 --props='{"themeOverride":"<new-id>"}'
   ```

## Design Guidelines for Readable Video Themes
- **High caption contrast:** Ensure `baseText` and `accentPrimary` have strong contrast against `strokeColor` (thick stroke `7–10px`) so captions remain readable over both bright daylight and dark night gameplay.
- **Restrained decorations:** Keep atmospheric overlays (`palm-silhouettes`, `subtle-grid`, `radial-spotlight`) low-opacity in corners/edges so they never obscure faces, HUDs, or subtitles.
- **Zero hardcoded brand assets in core components:** All colors, fonts, borders, glows, and decorations must read exclusively from `useTheme()`.
