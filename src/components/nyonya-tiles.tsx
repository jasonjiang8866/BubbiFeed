import { Flower } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { useAppearance, useTheme } from '@/hooks/use-theme';

export function NyonyaTiles() {
  const { preferences } = useAppearance();
  const colors = useTheme();
  if (preferences.themeStyle !== 'nyonya') return null;
  const rule = [styles.rule, { borderColor: colors.primary }];
  return (
    <View aria-hidden accessible={false} pointerEvents="none" style={styles.band}>
      <View style={rule} />
      {[colors.breastInk, colors.primaryInk, colors.breastInk].map((ink, index) => (
        <View key={index} style={[styles.tile, { borderColor: colors.primaryInk, backgroundColor: colors.card }]}>
          <Flower size={17} strokeWidth={1.6} color={ink} fill={index === 1 ? colors.primary : colors.breast} />
          <View style={[styles.center, { backgroundColor: colors.solid }]} />
        </View>
      ))}
      <View style={rule} />
    </View>
  );
}

const styles = StyleSheet.create({
  band: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingVertical: 2 },
  rule: { flex: 1, height: 4, borderTopWidth: 1, borderBottomWidth: 1 },
  tile: { width: 23, height: 23, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: 3 },
  center: { position: 'absolute', width: 4, height: 4, borderRadius: 2 },
});
