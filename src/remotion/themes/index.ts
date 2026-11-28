import React, { createContext, useContext } from 'react';
import type { ThemeConfig, ThemeId } from '../../shared/schemas/theme.schema.js';
import { highEnergyTheme } from './highEnergyTheme.js';
import { minimalDarkTheme } from './minimalDarkTheme.js';
import { viceCityTheme } from './viceCityTheme.js';

export const THEME_PRESETS: Record<ThemeId, ThemeConfig> = {
  'vice-city': viceCityTheme,
  'minimal-dark': minimalDarkTheme,
  'high-energy': highEnergyTheme,
};

export function resolveThemePreset(
  themeId: ThemeId = 'minimal-dark',
  customTheme?: ThemeConfig,
): ThemeConfig {
  if (customTheme) return customTheme;
  return THEME_PRESETS[themeId] ?? minimalDarkTheme;
}

const ThemeContext = createContext<ThemeConfig>(minimalDarkTheme);

export const ThemeProvider: React.FC<{
  theme: ThemeConfig;
  children: React.ReactNode;
}> = ({ theme, children }) => {
  return React.createElement(ThemeContext.Provider, { value: theme }, children);
};

export function useTheme(): ThemeConfig {
  return useContext(ThemeContext);
}

export { highEnergyTheme, minimalDarkTheme, viceCityTheme };
