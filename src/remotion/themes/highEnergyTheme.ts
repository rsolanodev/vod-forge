import { ThemeConfigSchema, type ThemeConfig } from '../../shared/schemas/theme.schema.js';

export const highEnergyTheme: ThemeConfig = ThemeConfigSchema.parse({
  id: 'high-energy',
  name: 'High Energy Esports',
  description:
    'Punchy kinetic gaming theme with crimson/gold accents, strong typography, and subtle tactical grid atmosphere.',
  palette: {
    gradientStart: '#18181B',
    gradientMid: '#7F1D1D',
    gradientEnd: '#DC2626',
    gradientAngleDeg: 145,
    surfaceBg: 'rgba(15, 10, 12, 0.9)',
    surfaceBorder: '#FACC15',
    baseText: '#FFFFFF',
    accentPrimary: '#FACC15',
    accentSecondary: '#FB923C',
    strokeColor: '#09090B',
    glowColor: 'rgba(250, 204, 21, 0.6)',
  },
  typography: {
    displayFont: '"Montserrat", "Arial Black", system-ui, sans-serif',
    captionFont: '"Montserrat", "Inter", system-ui, sans-serif',
    captionSizePx: 64,
    captionWeight: 900,
    captionUppercase: true,
    captionStrokePx: 10,
  },
  decorations: {
    backgroundAtmosphere: 'subtle-grid',
    frameGlow: true,
    dividerGradient: true,
    vignetteStrength: 0.55,
    frameBorderWidthPx: 4,
    frameRadiusPx: 20,
    captionBackdrop: null,
  },
});
