# `ThemeConfig` Schema & Token Reference

Defined in `src/shared/schemas/theme.schema.ts`.

## Full JSON Structure

```json
{
  "id": "cyber-emerald",
  "name": "Cyber Emerald",
  "description": "Dark teal-to-emerald neon theme for sci-fi and tech content.",
  "palette": {
    "gradientStart": "#042F2E",
    "gradientMid": "#0F766E",
    "gradientEnd": "#10B981",
    "gradientAngleDeg": 135,
    "surfaceBg": "rgba(2, 20, 18, 0.88)",
    "surfaceBorder": "#34D399",
    "baseText": "#FFFFFF",
    "accentPrimary": "#34D399",
    "accentSecondary": "#FDE047",
    "strokeColor": "#021412",
    "glowColor": "rgba(52, 211, 153, 0.65)"
  },
  "typography": {
    "displayFont": "\"Montserrat\", \"Arial Black\", system-ui, sans-serif",
    "captionFont": "\"Montserrat\", \"Inter\", system-ui, sans-serif",
    "captionSizePx": 62,
    "captionWeight": 900,
    "captionUppercase": true,
    "captionStrokePx": 9
  },
  "decorations": {
    "backgroundAtmosphere": "subtle-grid",
    "frameGlow": true,
    "dividerGradient": true,
    "vignetteStrength": 0.48,
    "frameBorderWidthPx": 4,
    "frameRadiusPx": 22,
    "captionBackdrop": null
  }
}
```

## Token Mapping Across Components

| Token | Consumed By |
| :--- | :--- |
| `palette.gradientStart/Mid/End`, `gradientAngleDeg` | `ThemeBackdrop` background, `CalloutOverlay` hook-banner border |
| `palette.accentPrimary` | Active spoken word in `DynamicCaptions`, divider start, badge text |
| `palette.accentSecondary` | Emphasis spoken word in `DynamicCaptions`, gameplay panel border, divider end |
| `palette.strokeColor` | Caption text outline (`-webkit-text-stroke`), drop shadows, fallback canvas fill |
| `palette.glowColor` | Neon box/text glows when `decorations.frameGlow` is `true` |
| `typography.displayFont` | Opening `hook-banner` callouts and titles |
| `typography.captionFont`, `captionSizePx`, `captionWeight`, `captionStrokePx` | `DynamicCaptions` word blocks |
| `decorations.backgroundAtmosphere` | `ThemeBackdrop` (`palm-silhouettes` \| `subtle-grid` \| `radial-spotlight` \| `none`) |
| `decorations.vignetteStrength` | Bottom/top readability gradient overlay in `ShortForm` |
