import { Pressable, StyleSheet, View } from 'react-native';
import { palettes, type ColorMode, type ThemeStyle } from '@/constants/palettes';
import { useAppearance, useTheme } from '@/hooks/use-theme';
import { NyonyaTiles } from './nyonya-tiles';
import { ThemedText } from './themed-text';
import { useToast } from './toast';

const modes = { system: 'System', light: 'Light', dark: 'Dark' } satisfies Record<ColorMode, string>;
const themes = { classic: 'Classic', nyonya: 'Nyonya' } satisfies Record<ThemeStyle, string>;

export function AppearanceSettings() {
  const { preferences, ready, scheme, save } = useAppearance();
  const colors = useTheme();
  const { show } = useToast();

  function option(label: string, selected: boolean, choose: () => Promise<void>, swatches?: readonly string[]) {
    return (
      <Pressable key={label} testID={`appearance-${label.toLowerCase()}`} accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked: selected, disabled: !ready }}
        disabled={!ready} onPress={() => { void choose().catch(() => show({ title: 'Appearance not saved', description: 'Please try again.' })); }}
        style={({ pressed }) => [styles.choice, { borderColor: selected ? colors.primaryInk : colors.cardBorder,
          backgroundColor: selected ? colors.backgroundSelected : colors.card, opacity: pressed ? 0.8 : 1 }]}>
        {swatches && <View aria-hidden style={styles.swatches}>{swatches.map(color =>
          <View key={color} style={[styles.dot, { backgroundColor: color }]} />)}</View>}
        <ThemedText type={selected ? 'smallBold' : 'small'}>{label}</ThemedText>
      </Pressable>
    );
  }

  return (
    <View style={[styles.card, { backgroundColor: colors.backgroundElement }]}>
      <ThemedText type="subtitle" accessibilityRole="header">Appearance</ThemedText>
      <ThemedText type="smallBold">Color mode</ThemedText>
      <View accessibilityRole="radiogroup" accessibilityLabel="Color mode" style={styles.row}>
        {(Object.keys(modes) as ColorMode[]).map(mode =>
          option(modes[mode], preferences.colorMode === mode, () => save({ colorMode: mode })))}
      </View>
      <ThemedText type="smallBold">Theme</ThemedText>
      <View accessibilityRole="radiogroup" accessibilityLabel="Theme" style={styles.row}>
        {(Object.keys(themes) as ThemeStyle[]).map(theme => {
          const palette = palettes[theme][scheme];
          return option(themes[theme], preferences.themeStyle === theme, () => save({ themeStyle: theme }),
            [palette.primary, palette.breast, palette.solid]);
        })}
      </View>
      <NyonyaTiles />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 20, borderRadius: 24, gap: 12 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: { flexGrow: 1, minWidth: 62, minHeight: 44, borderWidth: 1.5, borderRadius: 14, alignItems: 'center',
    justifyContent: 'center', paddingHorizontal: 8, paddingVertical: 8, gap: 5 },
  swatches: { flexDirection: 'row', gap: 3 },
  dot: { height: 9, width: 9, borderRadius: 5 },
});
