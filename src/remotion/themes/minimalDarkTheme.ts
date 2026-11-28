import { ThemeConfigSchema, type ThemeConfig } from '../../shared/schemas/theme.schema.js';

export const minimalDarkTheme: ThemeConfig = ThemeConfigSchema.parse({
  id: 'minimal-dark',
  name: 'Minimal Dark',
  description:
    'Clean editorial dark slate preset with high-contrast white captions and crisp lime/amber highlights.',
  palette: {
    gradientStart: '#0F172A',
    gradientMid: '#1E293B',
    gradientEnd: '#020617',
    gradientAngleDeg: 160,
    surfaceBg: 'rgba(15, 23, 42, 0.86)',
    surfaceBorder: 'rgba(255, 255, 255, 0.22)',
    baseText: '#F8FAFC',
    accentPrimary: '#A3E635',
    accentSecondary: '#FBBF24',
    strokeColor: '#020617',
    glowColor: 'rgba(163, 230, 53, 0.45)',
  },
  typography: {
    displayFont: '"Inter", "Segoe UI", system-ui, sans-serif',
    captionFont: '"Inter", "Segoe UI", system-ui, sans-serif',
    captionSizePx: 56,
    captionWeight: 800,
    captionUppercase: false,
    captionStrokePx: 7,
  },
  decorations: {
    backgroundAtmosphere: 'radial-spotlight',
    frameGlow: false,
    dividerGradient: false,
    vignetteStrength: 0.42,
    frameBorderWidthPx: 2,
    frameRadiusPx: 18,
    captionBackdrop: 'rgba(2, 6, 23, 0.56)',
  },
});
