import { useHinge } from 'expo-hinge';
import { StatusBar } from 'expo-status-bar';
import { useKeepAwake } from 'expo-keep-awake';
import { useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ReservedRegionsProvider, useReservedRegions } from 'react-native-reserved-regions';
import { SafeAreaView } from 'react-native-safe-area-context';

import { formatNursingTime } from '@/hooks/use-display-clock';
import { bedsideSplit } from '@/utils/bedside-layout';
import type { BedsideTimerProps } from './bedside-timer';

// Enter on a reported posture change. Angle updates never touch the nursing session.
export function useBedsideTimer(sessionId?: string) {
  const partial = useHinge()?.status === 'partiallyOpen';
  const focused = useIsFocused();
  const [presented, setPresented] = useState<string>();
  useEffect(() => {
    if (!focused || !sessionId) setPresented(undefined);
    else if (partial) {
      Keyboard.dismiss();
      setPresented(sessionId);
    }
  }, [focused, partial, sessionId]);
  return { visible: focused && !!sessionId && presented === sessionId, partial, close: () => setPresented(undefined) };
}

function KeepScreenOn() {
  useKeepAwake();
  return null;
}

function Action({ label, onPress, primary }: { label: string; onPress: () => void; primary?: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress}
      style={({ pressed }) => [styles.action, primary && styles.primary, pressed && styles.pressed]}>
      <Text style={[styles.actionText, primary && styles.primaryText]}>{label}</Text>
    </Pressable>
  );
}

function TimerPanels({ partial, babyName, session, leftSeconds, rightSeconds, onBack, onChange, onFinish }: BedsideTimerProps) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const division = useReservedRegions().find(region => region.kind === 'division');
  // A rotated inner display can leave behind its last division on the outer screen.
  const shortLandscape = size.height < 500 && size.width >= 480 && size.width > size.height;
  const split = bedsideSplit(partial && !shortLandscape ? division?.frame : undefined, size.width, size.height);
  const across = split?.across ?? shortLandscape;
  const first = across ? { width: split?.start ?? '50%' as const } : { height: split?.start ?? '50%' as const };
  const gap = split && (split.across ? { marginLeft: split.gap } : { marginTop: split.gap });
  const side = session.side;
  const otherSide = side === 'left' ? 'right' : 'left';
  const paused = session.runningSince === null;
  const elapsed = formatNursingTime(side === 'left' ? leftSeconds : rightSeconds);

  return (
    <View style={[styles.root, across && styles.row]} onLayout={({ nativeEvent: { layout } }) => {
      setSize(old => old.width === layout.width && old.height === layout.height ? old : layout);
    }}>
      {!paused && <KeepScreenOn />}
      <View testID="bedside-readout" style={first}>
        <ScrollView contentContainerStyle={styles.readout}>
          <Text style={styles.context}>{babyName}</Text>
          <Text style={styles.side}>{paused ? 'Paused · ' : ''}{side === 'left' ? 'Left side' : 'Right side'}</Text>
          <Text testID="bedside-elapsed" adjustsFontSizeToFit numberOfLines={1} style={styles.clock}>{elapsed}</Text>
          <Text style={styles.context}>Total {formatNursingTime(leftSeconds + rightSeconds)}</Text>
        </ScrollView>
      </View>
      <View testID="bedside-controls" style={[styles.flex, gap]}>
        <ScrollView contentContainerStyle={styles.controls}>
          <Action primary label={`Switch to ${otherSide}`} onPress={() => onChange(otherSide)} />
          <Action label={paused ? `Resume ${side}` : 'Pause timer'} onPress={() => onChange(paused ? side : 'pause')} />
          <Action label="Finish and save" onPress={onFinish} />
          <Pressable accessibilityRole="button" style={styles.back} onPress={onBack}>
            <Text style={styles.context}>Back to log</Text>
          </Pressable>
        </ScrollView>
      </View>
    </View>
  );
}

export function BedsideTimer(props: BedsideTimerProps) {
  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="light" />
      <ReservedRegionsProvider style={styles.flex}>
        <TimerPanels {...props} />
      </ReservedRegionsProvider>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#181516' },
  root: { flex: 1 },
  flex: { flex: 1 },
  row: { flexDirection: 'row' },
  readout: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: 12, gap: 4 },
  context: { color: '#CBBDB9', fontSize: 16, textAlign: 'center' },
  side: { color: '#F3DDD1', fontWeight: '600', fontSize: 26, textAlign: 'center' },
  clock: { color: '#F9E5D6', fontSize: 78, fontWeight: '500', fontVariant: ['tabular-nums'], textAlign: 'center', alignSelf: 'stretch' },
  controls: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: 12, gap: 8 },
  action: { width: '100%', maxWidth: 360, minHeight: 50, alignItems: 'center', justifyContent: 'center',
    padding: 8, borderRadius: 14, backgroundColor: '#332D2E' },
  primary: { backgroundColor: '#E1B69C' },
  actionText: { color: '#F3DDD1', fontWeight: '600', fontSize: 18, textAlign: 'center' },
  primaryText: { color: '#2A201D' },
  pressed: { opacity: 0.76 },
  back: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14 },
});
