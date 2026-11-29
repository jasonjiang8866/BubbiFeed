import { NativeTabs } from 'expo-router/unstable-native-tabs';

import { useTheme } from '@/hooks/use-theme';

const tabs = [
  { name: 'index', label: 'Home', symbol: 'house' },
  { name: 'logger', label: 'Log Feed', symbol: 'plus.circle' },
  { name: 'history', label: 'History', symbol: 'clock' },
  { name: 'insights', label: 'Insights', symbol: 'chart.bar' },
  { name: 'settings', label: 'Settings', symbol: 'gearshape' },
] as const;

export default function AppTabs() {
  const colors = useTheme();
  return (
    <NativeTabs tintColor={colors.text}>
      {tabs.map(({ name, label, symbol }) => (
        <NativeTabs.Trigger key={name} name={name} disableAutomaticContentInsets>
          <NativeTabs.Trigger.Label>{label}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={symbol} />
        </NativeTabs.Trigger>
      ))}
    </NativeTabs>
  );
}
