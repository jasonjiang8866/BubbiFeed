import { createContext, useContext } from 'react';
import { palettes, type ColorMode, type ThemeStyle } from '@/constants/palettes';

export type AppearancePreferences = { colorMode: ColorMode; themeStyle: ThemeStyle };
export const AppearanceContext = createContext<{
  preferences: AppearancePreferences;
  scheme: 'light' | 'dark';
  ready: boolean;
  save: (change: Partial<AppearancePreferences>) => Promise<void>;
} | null>(null);

export function useAppearance() {
  const value = useContext(AppearanceContext);
  if (!value) throw new Error('Appearance provider is missing');
  return value;
}

export function useTheme() {
  const { preferences, scheme } = useAppearance();
  return palettes[preferences.themeStyle][scheme];
}
