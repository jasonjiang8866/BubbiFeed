import { getHinge } from 'expo-hinge';
import { useRef, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, Share, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';
import type { buildCareHandoff } from '@/utils/care-handoff';

type Props = { summary: ReturnType<typeof buildCareHandoff>; onClose: () => void };

export function CareHandoff({ summary, onClose }: Props) {
  const colors = useTheme();
  const busy = useRef(false);
  const [feedback, setFeedback] = useState('');
  const [foldable] = useState(() => Platform.OS === 'ios' && getHinge() !== null);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const { fontScale } = useWindowDimensions();
  const wide = viewport.height >= 500 && viewport.width >= 40 + 16 + 2 * 280 * Math.max(1, fontScale);
  const [showEarlier, setShowEarlier] = useState(false);
  const [last, ...earlier] = summary.recent;
  const web = Platform.OS === 'web';
  const copy = web && typeof navigator.share !== 'function';
  const manual = copy && !navigator.clipboard?.writeText;

  async function share() {
    if (busy.current) return;
    busy.current = true;
    setFeedback('');
    try {
      if (!web) {
        await Share.share({ message: summary.message });
      } else if (copy) {
        await navigator.clipboard.writeText(summary.message);
        setFeedback('Summary copied.');
      } else {
        await navigator.share({ text: summary.message });
      }
    } catch (error) {
      if (!(error instanceof Error && error.name === 'AbortError')) {
        setFeedback('Could not share. Try again or select the text to copy.');
      }
    } finally {
      busy.current = false;
    }
  }

  return (
    <Modal visible animationType="slide" presentationStyle={foldable ? 'fullScreen' : 'pageSheet'}
      supportedOrientations={['portrait', 'landscape']} onRequestClose={onClose}>
      <SafeAreaView style={[styles.sheet, { backgroundColor: colors.background }]}>
        <ScrollView contentContainerStyle={[styles.content, wide && styles.wideContent]}
          onLayout={({ nativeEvent: { layout: { width, height } } }) => {
            setViewport(prev => prev.width === width && prev.height === height ? prev : { width, height });
          }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close handoff" onPress={onClose} style={styles.close}>
            <ThemedText type="smallBold">Done</ThemedText>
          </Pressable>
          <View style={styles.header}>
            <ThemedText selectable accessibilityRole="header" type="title">{summary.title}</ThemedText>
            <ThemedText selectable type="small" themeColor="textSecondary">{summary.asOf}</ThemedText>
          </View>
          <View style={[styles.panels, wide && styles.columns]}>
            <View testID="handoff-recent" style={[styles.panel, wide && styles.column]}>
              <View style={[styles.section, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
                <ThemedText accessibilityRole="header" type="smallBold" themeColor="textSecondary">Last feed</ThemedText>
                {last ? <>
                  <ThemedText selectable type="subtitle">{last.description}</ThemedText>
                  <ThemedText selectable type="small" themeColor="textSecondary">{last.time}</ThemedText>
                </> : <ThemedText selectable>No feeds recorded yet.</ThemedText>}
                {earlier.length > 0 && !wide &&
                  <Pressable accessibilityRole="button" accessibilityState={{ expanded: showEarlier }}
                    onPress={() => setShowEarlier(value => !value)} style={styles.toggle}>
                    <ThemedText type="smallBold">{showEarlier ? 'Hide earlier feeds' : `Show earlier feeds (${earlier.length})`}</ThemedText>
                  </Pressable>}
                {(wide || showEarlier) && earlier.map((feed, index) => (
                  <View key={index} style={[styles.feed, { borderColor: colors.cardBorder }]}>
                    <ThemedText selectable>{feed.description}</ThemedText>
                    <ThemedText selectable type="small" themeColor="textSecondary">{feed.time}</ThemedText>
                  </View>
                ))}
              </View>
            </View>
            <View testID="handoff-overview" style={[styles.panel, wide && styles.column]}>
              {summary.overview.map(section => (
                <View key={section.heading} style={[styles.section, { backgroundColor: colors.backgroundElement, borderColor: colors.cardBorder }]}>
                  <ThemedText selectable accessibilityRole="header" type="smallBold">{section.heading}</ThemedText>
                  {section.lines.map(line => <ThemedText selectable key={line}>{line}</ThemedText>)}
                </View>
              ))}
            </View>
          </View>
          {manual ? <ThemedText type="small">Select the summary text to copy it.</ThemedText> : (
            <Pressable accessibilityRole="button" onPress={share} style={[styles.share, { backgroundColor: colors.bottle }]}>
              <ThemedText type="bold" style={{ color: colors.onAccent }}>{copy ? 'Copy handoff' : 'Share handoff'}</ThemedText>
            </Pressable>
          )}
          {feedback ? <ThemedText accessibilityLiveRegion="polite" type="small">{feedback}</ThemedText> : null}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1 },
  content: { width: '100%', maxWidth: 560, alignSelf: 'center', padding: 20, paddingBottom: 32, gap: 14 },
  wideContent: { maxWidth: 960 },
  panels: { gap: 16 },
  columns: { flexDirection: 'row', alignItems: 'flex-start' },
  panel: { gap: 12, minWidth: 0 },
  column: { flex: 1 },
  close: { alignSelf: 'flex-end', justifyContent: 'center', minHeight: 44, paddingHorizontal: 10 },
  header: { gap: 6 },
  section: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, padding: 16, gap: 8 },
  feed: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 10, gap: 4 },
  toggle: { alignSelf: 'flex-start', justifyContent: 'center', minHeight: 44 },
  share: { minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});
