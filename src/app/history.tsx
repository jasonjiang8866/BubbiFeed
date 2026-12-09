import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View
} from 'react-native';
import { useTheme } from '@/hooks/use-theme';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FeedingEditor, feedNames } from '@/components/feeding-editor';
import { useToast } from '@/components/toast';
import AppIcon from '@/components/app-icon';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { FEED_TYPE_ICON, FOOD_EMPTY_ICON } from '@/constants/feed-icons';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { AppSettings, BabyProfile, FeedingLog, StorageService } from '@/utils/storage';

export default function HistoryScreen() {
  const { show } = useToast();
  const colors = useTheme();

  const [logs, setLogs] = useState<FeedingLog[]>([]);
  const [activeBaby, setActiveBaby] = useState<BabyProfile | null>(null);
  const [filter, setFilter] = useState<'all' | 'breast' | 'bottle' | 'solid'>('all');
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [editing, setEditing] = useState<FeedingLog | null>(null);
  const [deleteLogId, setDeleteLogId] = useState<string | null>(null);

  // Load history whenever tab is focused
  useFocusEffect(
    useCallback(() => {
      void loadHistory().catch(() => show({ title: 'Could not load feeding history' }));
    }, [filter, show])
  );

  const loadHistory = async () => {
    const sets = await StorageService.getSettings();
    setSettings(sets);
    
    if (sets.activeBabyId) {
      const profiles = await StorageService.getProfiles();
      const active = profiles.find((p) => p.id === sets.activeBabyId);
      setActiveBaby(active || profiles[0]);

      let babyLogs = await StorageService.getLogsForBaby(sets.activeBabyId);
      if (filter !== 'all') {
        babyLogs = babyLogs.filter((log) => log.type === filter);
      }
      setLogs(babyLogs);
    }
  };

  const handleDeleteLog = (logId: string) => {
    setDeleteLogId(logId);
  };

  const confirmDeleteLog = async () => {
    if (deleteLogId) {
      try {
        await StorageService.deleteLog(deleteLogId);
      } catch {
        show({ title: 'Feeding not deleted', description: 'Please try again.' });
        return;
      }
      setDeleteLogId(null);
      void loadHistory().catch(() => show({ title: 'Could not reload feeding history' }));
    }
  };

  const getLogTime = (isoString: string) => {
    return new Date(isoString).toLocaleTimeString(undefined, {
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const getLogDateGroup = (isoString: string) => {
    const d = new Date(isoString);
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);

    if (d.toDateString() === today.toDateString()) {
      return 'Today';
    } else if (d.toDateString() === yesterday.toDateString()) {
      return 'Yesterday';
    } else {
      return d.toLocaleDateString(undefined, {
        weekday: 'long',
        month: 'short',
        day: 'numeric',
      });
    }
  };

  // Group logs by day
  const groupLogsByDate = () => {
    const groups: { [key: string]: FeedingLog[] } = {};
    logs.forEach((log) => {
      const dateKey = getLogDateGroup(log.timestamp);
      if (!groups[dateKey]) {
        groups[dateKey] = [];
      }
      groups[dateKey].push(log);
    });
    return groups;
  };

  const groupedLogs = groupLogsByDate();

  // Helper formats
  const formatDuration = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    if (mins === 0) return `${seconds}s`;
    return `${mins}m ${seconds % 60}s`;
  };

  const isOz = settings?.volumeUnit === 'oz';
  const getVolumeDisplay = (ml: number) => {
    if (isOz) {
      return `${(ml * 0.033814).toFixed(1)} oz`;
    }
    return `${ml} ml`;
  };

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.header}>
          <ThemedText type="title" style={styles.headerTitle}>
            History Feed
          </ThemedText>
          <ThemedText type="small" style={{ color: colors.textSecondary }}>
            Timeline tracker for <ThemedText type="smallBold" style={{ color: colors.primaryInk }}>{activeBaby?.name || 'Nursery Baby'}</ThemedText>
          </ThemedText>
        </View>

        {/* Filter Row */}
        <View style={styles.filterRow}>
          {(['all', 'breast', 'bottle', 'solid'] as const).map((type) => {
            const active = filter === type;
            const bColor = type === 'breast' ? colors.breast : type === 'bottle' ? colors.bottle : type === 'solid' ? colors.solid : colors.primary;
            return (
              <Pressable
                key={type}
                onPress={() => setFilter(type)}
                style={({ pressed }) => [
                  styles.filterBtn,
                  {
                    backgroundColor: active ? bColor : colors.backgroundElement,
                    transform: [{ scale: pressed ? 0.95 : 1 }],
                  },
                ]}
              >
                <ThemedText
                  type="smallBold"
                  style={{ color: active ? colors.onAccent : colors.textSecondary }}
                >
                  {type.toUpperCase()}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>

        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          {Object.keys(groupedLogs).length === 0 ? (
            <View style={styles.emptyView}>
              <AppIcon name={FOOD_EMPTY_ICON} size={48} color={colors.textSecondary} />
              <ThemedText type="bold" style={{ textAlign: 'center' }}>No feedings recorded yet</ThemedText>
              <ThemedText type="small" style={{ color: colors.textSecondary, textAlign: 'center' }}>
                Tap the "Log Feed" tab to add your first baby feeding details!
              </ThemedText>
            </View>
          ) : (
            Object.keys(groupedLogs).map((dateKey) => (
              <View key={dateKey} style={styles.dateGroup}>
                <View style={styles.dateHeaderRow}>
                  <ThemedText type="bold" style={[styles.dateGroupHeader, { color: colors.textSecondary }]}>
                    {dateKey}
                  </ThemedText>
                  <View style={[styles.dateLine, { backgroundColor: colors.cardBorder }]} />
                </View>

                <View style={styles.logsList}>
                  {groupedLogs[dateKey].map((log, index) => {
                    const themeColor =
                      log.type === 'breast'
                        ? colors.breast
                        : log.type === 'bottle'
                        ? colors.bottle
                        : colors.solid;

                    return (
                      <View key={log.id} testID={`history-feed-${log.id}`} style={styles.logWrapper}>
                        {/* Vertical Timeline Bar */}
                        <View style={styles.timelineColumn}>
                          <View style={[styles.timelineNode, { backgroundColor: themeColor }]} />
                          {index < groupedLogs[dateKey].length - 1 && (
                            <View style={[styles.timelineLine, { backgroundColor: colors.cardBorder }]} />
                          )}
                        </View>

                        {/* Timeline Card */}
                        <ThemedView type="backgroundElement" style={styles.logCard}>
                          <View style={[styles.cardHeader, { borderBottomColor: colors.cardBorder }]}>
                            <View style={styles.typeBadgeRow}>
                              <AppIcon name={FEED_TYPE_ICON[log.type]} size={16} color={colors[`${log.type}Ink`]} />
                              <ThemedText type="bold" style={{ textTransform: 'capitalize' }}>
                                {log.type} Feed
                              </ThemedText>
                            </View>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two }}>
                              <ThemedText type="small" style={{ color: colors.textSecondary }}>
                                {getLogTime(log.timestamp)}
                              </ThemedText>
                              {log.details[log.type] && (
                                <Pressable accessibilityRole="button"
                                  accessibilityLabel={log.type === 'bottle' && log.details.bottle
                                    ? `Edit bottle ${getVolumeDisplay(log.details.bottle.amount)} at ${getLogTime(log.timestamp)}`
                                    : `Edit ${feedNames[log.type].toLowerCase()} at ${getLogTime(log.timestamp)}`}
                                  onPress={() => setEditing(log)} style={styles.editBtn}>
                                  <AppIcon name="edit" size={18} color={colors.text} />
                                </Pressable>
                              )}
                              <Pressable
                                onPress={() => handleDeleteLog(log.id)}
                                style={({ pressed }) => [
                                  styles.deleteBtn,
                                  { transform: [{ scale: pressed ? 0.88 : 1 }] }
                                ]}
                              >
                                <AppIcon name="trash" size={16} color={colors.textSecondary} />
                              </Pressable>
                            </View>
                          </View>

                          {/* Card Content Details */}
                          <View style={styles.cardContent}>
                            {log.type === 'breast' && log.details.breast && (
                              <View style={styles.detailsRow}>
                                <View style={[styles.subBadge, { backgroundColor: colors.breast + '20' }]}>
                                  <ThemedText type="smallBold" style={{ color: colors.breastInk }}>
                                    L: {formatDuration(log.details.breast.leftDuration)}
                                  </ThemedText>
                                </View>
                                <View style={[styles.subBadge, { backgroundColor: colors.breast + '20' }]}>
                                  <ThemedText type="smallBold" style={{ color: colors.breastInk }}>
                                    R: {formatDuration(log.details.breast.rightDuration)}
                                  </ThemedText>
                                </View>
                              </View>
                            )}

                            {log.type === 'bottle' && log.details.bottle && (
                              <View style={styles.detailsRow}>
                                <View style={[styles.subBadge, { backgroundColor: colors.bottle + '20' }]}>
                                  <ThemedText type="smallBold" style={{ color: colors.bottleInk }}>
                                    {getVolumeDisplay(log.details.bottle.amount)}
                                  </ThemedText>
                                </View>
                                <View style={[styles.subBadge, { backgroundColor: colors.bottle + '20' }]}>
                                  <ThemedText type="smallBold" style={{ color: colors.bottleInk, textTransform: 'uppercase' }}>
                                    {log.details.bottle.bottleType === 'breastmilk' ? 'Breast Milk' : 'Formula'}
                                  </ThemedText>
                                </View>
                              </View>
                            )}

                            {log.type === 'solid' && log.details.solid && (
                              <View style={styles.detailsRow}>
                                <View style={[styles.subBadge, { backgroundColor: colors.solid + '20' }]}>
                                  <ThemedText type="smallBold" style={{ color: colors.solidInk }}>
                                    {log.details.solid.foodDescription}
                                  </ThemedText>
                                </View>
                                <View style={[styles.subBadge, { backgroundColor: colors.solid + '20' }]}>
                                  <ThemedText type="smallBold" style={{ color: colors.solidInk, textTransform: 'capitalize' }}>
                                    {log.details.solid.amountCategory.replace('_', ' ')}
                                  </ThemedText>
                                </View>
                              </View>
                            )}

                            {log.notes && (
                              <ThemedText type="small" style={[styles.notesText, { color: colors.textSecondary }]}>
                                "{log.notes}"
                              </ThemedText>
                            )}
                          </View>
                        </ThemedView>
                      </View>
                    );
                  })}
                </View>
              </View>
            ))
          )}
        </ScrollView>
      </SafeAreaView>

      {editing && (
        <FeedingEditor key={editing.id} original={editing} onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            show({ title: `${feedNames[editing.type]} updated` });
            void loadHistory().catch(() => show({ title: 'Could not reload feeding history' }));
          }} />
      )}

      {/* Custom themed baby dialog popups */}
      <Modal
        visible={deleteLogId !== null}
        supportedOrientations={['portrait', 'landscape']}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setDeleteLogId(null)}
      >
        <View style={styles.modalBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setDeleteLogId(null)} />
          
          <ThemedView type="backgroundElement" style={[styles.modalCard, { borderColor: colors.backgroundSelected }]}>
            <View style={[styles.modalIconContainer, { backgroundColor: colors.breast + '20' }]}>
              <AppIcon name="trash" size={24} color={colors.breastInk} />
            </View>

            <ThemedText type="bold" style={styles.modalTitle}>
              Delete Record?
            </ThemedText>

            <ThemedText type="small" style={[styles.modalMessage, { color: colors.textSecondary }]}>
              Are you sure you want to delete this feeding record? This action cannot be undone.
            </ThemedText>

            <View style={styles.modalButtonsRow}>
              <Pressable
                onPress={() => setDeleteLogId(null)}
                style={({ pressed }) => [
                  styles.modalBtn,
                  styles.modalCancelBtn,
                  {
                    backgroundColor: colors.backgroundSelected,
                    transform: [{ scale: pressed ? 0.95 : 1 }],
                  },
                ]}
              >
                <ThemedText type="smallBold" style={{ color: colors.textSecondary }}>
                  Cancel
                </ThemedText>
              </Pressable>

              <Pressable
                onPress={confirmDeleteLog}
                style={({ pressed }) => [
                  styles.modalBtn,
                  {
                    backgroundColor: colors.breast,
                    transform: [{ scale: pressed ? 0.95 : 1 }],
                  },
                ]}
              >
                <ThemedText type="smallBold" style={{ color: colors.onAccent }}>
                  Delete
                </ThemedText>
              </Pressable>
            </View>
          </ThemedView>
        </View>
      </Modal>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
  },
  header: {
    paddingHorizontal: Spacing.four,
    marginVertical: Spacing.two,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: 'bold',
  },
  filterRow: {
    flexDirection: 'row',
    paddingHorizontal: Spacing.four,
    gap: Spacing.two,
    marginBottom: Spacing.three,
  },
  filterBtn: {
    flex: 1,
    paddingVertical: Spacing.two,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingHorizontal: Spacing.four,
    paddingBottom: BottomTabInset + Spacing.six,
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    width: '100%',
  },
  emptyView: {
    padding: Spacing.six,
    justifyContent: 'center',
    alignItems: 'center',
    gap: Spacing.two,
    marginTop: Spacing.six,
  },
  dateGroup: {
    marginBottom: Spacing.four,
  },
  dateHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    marginBottom: Spacing.three,
  },
  dateGroupHeader: {
    fontSize: 14,
  },
  dateLine: {
    flex: 1,
    height: 1,
    opacity: 0.1,
  },
  logsList: {
    gap: Spacing.two,
  },
  logWrapper: {
    flexDirection: 'row',
    gap: Spacing.three,
  },
  timelineColumn: {
    alignItems: 'center',
    width: 16,
  },
  timelineNode: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginTop: 18,
  },
  timelineLine: {
    width: 2,
    flex: 1,
    marginTop: 4,
    opacity: 0.2,
  },
  logCard: {
    flex: 1,
    borderRadius: 16,
    padding: Spacing.three,
    shadowColor: '#000000',
    shadowOpacity: 0.03,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 2 },
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    paddingBottom: Spacing.one,
  },
  typeBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  editBtn: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  deleteBtn: {
    padding: Spacing.one,
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardContent: {
    marginTop: Spacing.two,
    gap: Spacing.two,
  },
  detailsRow: {
    flexDirection: 'row',
    gap: Spacing.two,
    flexWrap: 'wrap',
  },
  subBadge: {
    paddingHorizontal: Spacing.two,
    paddingVertical: 4,
    borderRadius: 8,
  },
  notesText: {
    fontStyle: 'italic',
    marginTop: Spacing.one,
    paddingLeft: Spacing.one,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.four,
  },
  modalCard: {
    width: '90%',
    maxWidth: 340,
    borderRadius: 24,
    padding: Spacing.five,
    alignItems: 'center',
    borderWidth: 1,
    shadowColor: '#000000',
    shadowOpacity: 0.15,
    shadowRadius: 15,
    shadowOffset: { width: 0, height: 10 },
  },
  modalIconContainer: {
    width: 60,
    height: 60,
    borderRadius: 30,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: Spacing.three,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: Spacing.two,
    textAlign: 'center',
  },
  modalMessage: {
    textAlign: 'center',
    fontSize: 14,
    lineHeight: 20,
    marginBottom: Spacing.four,
    paddingHorizontal: Spacing.one,
  },
  modalButtonsRow: {
    flexDirection: 'row',
    gap: Spacing.three,
    width: '100%',
  },
  modalBtn: {
    flex: 1,
    paddingVertical: Spacing.three,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelBtn: {
    borderWidth: 0,
  },
});
