import { DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { Appearance, Platform } from 'react-native';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import AppTabs from '@/components/app-tabs';
import { ToastProvider } from '@/components/toast';
import { palettes } from '@/constants/palettes';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { AppearanceContext, type AppearancePreferences } from '@/hooks/use-theme';
import { StorageService } from '@/utils/storage';

if (Platform.OS === 'ios') void SplashScreen.preventAutoHideAsync();

export default function TabLayout() {
  const system = useColorScheme();
  const [preferences, setPreferences] = useState<AppearancePreferences>({ colorMode: 'system', themeStyle: 'classic' });
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    StorageService.getSettings().then(({ colorMode, themeStyle }) => {
      if (active) setPreferences({ colorMode, themeStyle });
    }).catch(() => { /* The app can still open with system appearance. */ })
      .finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, []);

  const save = useCallback(async (change: Partial<AppearancePreferences>) => {
    const { colorMode, themeStyle } = await StorageService.saveSettings(change);
    setPreferences({ colorMode, themeStyle });
  }, []);

  const { colorMode, themeStyle } = preferences;
  const scheme = colorMode === 'system' ? (system === 'dark' ? 'dark' : 'light') : colorMode;
  const colors = palettes[themeStyle][scheme];
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  useEffect(() => {
    if (ready && Platform.OS === 'ios') Appearance.setColorScheme(colorMode === 'system' ? 'auto' : colorMode);
  }, [ready, colorMode]);
  useEffect(() => {
    if (Platform.OS === 'web') {
      document.documentElement.style.colorScheme = scheme;
      document.documentElement.style.backgroundColor = colors.background;
    }
  }, [scheme, colors.background]);
  useEffect(() => {
    if (ready && Platform.OS === 'ios') SplashScreen.hide();
  }, [ready]);

  if (Platform.OS === 'ios' && !ready) return null;
  return (
    <AppearanceContext.Provider value={{ preferences, scheme, ready, save }}>
      <ThemeProvider value={{ ...base, colors: { ...base.colors, primary: colors.primaryInk, background: colors.background,
        card: colors.card, text: colors.text, border: colors.cardBorder, notification: colors.breastInk } }}>
        <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
        <ToastProvider>
          <AnimatedSplashOverlay />
          <AppTabs />
        </ToastProvider>
      </ThemeProvider>
    </AppearanceContext.Provider>
  );
}
