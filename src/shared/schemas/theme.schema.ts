import { z } from 'zod';

export const ThemeIdSchema = z.enum(['vice-city', 'minimal-dark', 'high-energy']);

export const ThemePaletteSchema = z.object({
  gradientStart: z.string().min(1),
  gradientMid: z.string().min(1),
  gradientEnd: z.string().min(1),
  gradientAngleDeg: z.number().min(0).max(360).default(135),
  surfaceBg: z.string().min(1),
  surfaceBorder: z.string().min(1),
  baseText: z.string().min(1),
  accentPrimary: z.string().min(1),
  accentSecondary: z.string().min(1),
  strokeColor: z.string().min(1),
  glowColor: z.string().min(1),
});

export const ThemeTypographySchema = z.object({
  displayFont: z.string().min(1),
  captionFont: z.string().min(1),
  captionSizePx: z.number().int().min(32).max(96).default(62),
  captionWeight: z.number().int().min(600).max(900).default(900),
  captionUppercase: z.boolean().default(true),
  captionStrokePx: z.number().min(2).max(16).default(9),
});

export const ThemeDecorationsSchema = z.object({
  backgroundAtmosphere: z
    .enum(['palm-silhouettes', 'subtle-grid', 'radial-spotlight', 'none'])
    .default('none'),
  frameGlow: z.boolean().default(true),
  dividerGradient: z.boolean().default(true),
  vignetteStrength: z.number().min(0).max(1).default(0.5),
  frameBorderWidthPx: z.number().min(0).max(12).default(4),
  frameRadiusPx: z.number().min(0).max(40).default(22),
  /** Optional subtle caption pill backdrop color (null = transparent outlined text) */
  captionBackdrop: z.string().nullable().default(null),
});

export const ThemeConfigSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().default(''),
  palette: ThemePaletteSchema,
  typography: ThemeTypographySchema,
  decorations: ThemeDecorationsSchema,
});

export type ThemeId = z.infer<typeof ThemeIdSchema>;
export type ThemePalette = z.infer<typeof ThemePaletteSchema>;
export type ThemeTypography = z.infer<typeof ThemeTypographySchema>;
export type ThemeDecorations = z.infer<typeof ThemeDecorationsSchema>;
export type ThemeConfig = z.infer<typeof ThemeConfigSchema>;
