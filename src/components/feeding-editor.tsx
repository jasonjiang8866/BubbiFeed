import { useRef, useState } from 'react';
import { Keyboard, Modal, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FeedingTimeField } from '@/components/feeding-time-field';
import { formatNursingTime } from '@/hooks/use-display-clock';
import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';
import { resolveFeedingTime, type FeedingTimeDraft } from '@/utils/feeding-time';
import { StorageService, solidPortions, type FeedingEdit, type FeedingLog, type SolidDetails } from '@/utils/storage';

type Props = { original: FeedingLog; onClose: () => void; onSaved: () => void };

export const feedNames = { breast: 'Nursing', bottle: 'Bottle', solid: 'Solids' } as const;

function secondsFromClock(clock: string) {
  const match = /^(\d+):([0-5]\d)$/.exec(clock.trim());
  if (!match) throw new Error('Enter each duration in minutes:seconds, for example 2:05.');
  return Number(match[1]) * 60 + Number(match[2]);
}

export function FeedingEditor({ original, onClose, onSaved }: Props) {
  const colors = useTheme();
  const { bottle, breast, solid } = original.details;
  const name = feedNames[original.type];
  const initialLeft = formatNursingTime(breast?.leftDuration ?? 0);
  const initialRight = formatNursingTime(breast?.rightDuration ?? 0);
  const left = useRef(initialLeft);
  const right = useRef(initialRight);
  const amount = useRef(String(bottle?.amount ?? ''));
  const food = useRef(solid?.foodDescription ?? '');
  const [portion, setPortion] = useState<SolidDetails['amountCategory']>(solid?.amountCategory ?? 'few_bites');
  const notes = useRef(original.notes ?? '');
  const [time, setTime] = useState<FeedingTimeDraft | null>(null);
  const [error, setError] = useState('');
  const saving = useRef(false);
  const close = () => { if (!saving.current) onClose(); };
  const save = async () => {
    if (saving.current) return;
    saving.current = true;
    setError('');
    try {
      const timestamp = resolveFeedingTime(time, new Date(), original.timestamp);
      const common = { timestamp, notes: notes.current.trim() || undefined };
      let edit: FeedingEdit;
      switch (original.type) {
        case 'bottle':
          if (!/^\d+(?:\.\d+)?$/.test(amount.current.trim())) throw new Error('Enter a volume greater than zero in ml.');
          edit = { ...common, type: 'bottle', amount: Number(amount.current.trim()) };
          break;
        case 'breast':
          edit = { ...common, type: 'breast', leftDuration: secondsFromClock(left.current), rightDuration: secondsFromClock(right.current) };
          break;
        case 'solid':
          edit = { ...common, type: 'solid', foodDescription: food.current, amountCategory: portion };
          break;
      }
      await StorageService.updateFeeding(original, edit);
      Keyboard.dismiss();
      onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save. Please try again.');
    } finally {
      saving.current = false;
    }
  };

  const inputStyle = [styles.input, { borderColor: colors.cardBorder, color: colors.text }];
  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" supportedOrientations={['portrait', 'landscape']} onRequestClose={close}>
      <SafeAreaView style={[styles.sheet, { backgroundColor: colors.background }]}>
        <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
          <View style={styles.header}>
            <ThemedText type="title">Edit {name.toLowerCase()}</ThemedText>
            <Pressable accessibilityRole="button" onPress={close} style={styles.cancel}><ThemedText>Cancel</ThemedText></Pressable>
          </View>
          {bottle && original.type === 'bottle' && (
            <View style={styles.group}>
              <ThemedText type="smallBold">Volume (ml)</ThemedText>
              <TextInput accessibilityLabel="Bottle volume in ml" keyboardType="decimal-pad" selectTextOnFocus
                style={inputStyle} defaultValue={String(bottle.amount)} onChangeText={value => { amount.current = value; }} />
            </View>
          )}
          {breast && original.type === 'breast' && (
            <View style={styles.group}>
              <ThemedText type="smallBold">Duration (minutes:seconds)</ThemedText>
              <ThemedText type="small">Left side</ThemedText>
              <TextInput accessibilityLabel="Left nursing duration" keyboardType="numbers-and-punctuation" returnKeyType="done" selectTextOnFocus
                style={inputStyle} defaultValue={initialLeft} onChangeText={value => { left.current = value; }} />
              <ThemedText type="small">Right side</ThemedText>
              <TextInput accessibilityLabel="Right nursing duration" keyboardType="numbers-and-punctuation" returnKeyType="done" selectTextOnFocus
                style={inputStyle} defaultValue={initialRight} onChangeText={value => { right.current = value; }} />
            </View>
          )}
          {solid && original.type === 'solid' && (
            <View style={styles.group}>
              <ThemedText type="smallBold">Food</ThemedText>
              <TextInput testID="edit-food" accessibilityLabel="Food eaten" selectTextOnFocus style={inputStyle} defaultValue={solid.foodDescription}
                onChangeText={value => { food.current = value; }} />
              <ThemedText type="smallBold">Portion</ThemedText>
              <View style={styles.portions}>
                {(Object.keys(solidPortions) as (keyof typeof solidPortions)[]).map(key => (
                  <Pressable key={key} accessibilityRole="radio" accessibilityLabel={solidPortions[key]} aria-checked={portion === key}
                    onPress={() => setPortion(key)} style={[styles.portion, { backgroundColor: portion === key ? colors.solid : colors.backgroundSelected }]}>
                    <ThemedText type="smallBold" style={{ color: portion === key ? colors.onAccent : colors.text }}>{solidPortions[key]}</ThemedText>
                  </Pressable>
                ))}
              </View>
            </View>
          )}
          <FeedingTimeField value={time} onChange={setTime} original={original.timestamp} />
          <View style={styles.group}>
            <ThemedText type="smallBold">Notes</ThemedText>
            <TextInput testID="edit-notes" accessibilityLabel={`${name} notes`} multiline style={[inputStyle, styles.notes]}
              defaultValue={original.notes ?? ''} onChangeText={value => { notes.current = value; }} />
          </View>
          {error ? <ThemedText accessibilityRole="alert">{error}</ThemedText> : null}
          <Pressable accessibilityRole="button" onPress={save} style={[styles.save, { backgroundColor: colors[original.type] }]}>
            <ThemedText type="bold" style={{ color: colors.onAccent }}>Save changes</ThemedText>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1 },
  content: { padding: 24, gap: 20, width: '100%', maxWidth: 560, alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cancel: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
  group: { gap: 8 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, fontSize: 17, minHeight: 46 },
  portions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  portion: { minHeight: 44, paddingHorizontal: 12, justifyContent: 'center', borderRadius: 12 },
  notes: { minHeight: 78, textAlignVertical: 'top' },
  save: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
