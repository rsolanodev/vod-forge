import { ThemeConfigSchema, type ThemeConfig } from '../../shared/schemas/theme.schema.js';

/**
 * Retro-neon Miami / Vice City preset:
 * Diagonal electric blue (#2B32B2) -> vibrant purple (#8A2BE2) -> neon magenta (#FF1E8A),
 * crisp white typography with deep dark-violet stroke (#120422), electric cyan (#00F5D4)
 * and neon pink (#FF2A85) active highlights, and subtle palm silhouettes in the corners.
 */
export const viceCityTheme: ThemeConfig = ThemeConfigSchema.parse({
  id: 'vice-city',
  name: 'Vice City Neon',
  description:
    'Retro-neon Miami aesthetic with electric blue-to-magenta gradients, cyan/pink highlights, and subtle palm silhouettes.',
  palette: {
    gradientStart: '#2B32B2',
    gradientMid: '#8A2BE2',
    gradientEnd: '#FF1E8A',
    gradientAngleDeg: 135,
    surfaceBg: 'rgba(18, 4, 34, 0.88)',
    surfaceBorder: '#00F5D4',
    baseText: '#FFFFFF',
    accentPrimary: '#00F5D4',
    accentSecondary: '#FF2A85',
    strokeColor: '#120422',
    glowColor: 'rgba(255, 42, 133, 0.7)',
  },
  typography: {
    displayFont: '"Impact", "Montserrat", "Arial Black", system-ui, sans-serif',
    captionFont: '"Montserrat", "Inter", "Segoe UI", system-ui, sans-serif',
    captionSizePx: 64,
    captionWeight: 900,
    captionUppercase: true,
    captionStrokePx: 10,
  },
  decorations: {
    backgroundAtmosphere: 'palm-silhouettes',
    frameGlow: true,
    dividerGradient: true,
    vignetteStrength: 0.52,
    frameBorderWidthPx: 4,
    frameRadiusPx: 22,
    captionBackdrop: null,
  },
});
