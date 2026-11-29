import Ionicons from '@expo/vector-icons/Ionicons';
import { useCallback, useEffect, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { ReaderTheme } from '@/constants/readerThemes';
import { getReciterById, RECITERS } from '@/constants/reciters';
import { ALL_SURAHS } from '@/data/quran';
import type { Surah } from '@/types/quran';
import {
  deleteSurahOffline,
  downloadSurahOffline,
  isSurahCached,
} from '@/utils/recitationAudio';

interface OfflineAudioManagerModalProps {
  visible: boolean;
  onClose: () => void;
  theme: ReaderTheme;
  reciterId: string;
  onReciterChange: (id: string) => void;
  onCacheUpdated?: () => void;
}

export function OfflineAudioManagerModal({
  visible,
  onClose,
  theme,
  reciterId,
  onReciterChange,
  onCacheUpdated,
}: OfflineAudioManagerModalProps) {
  const insets = useSafeAreaInsets();
  const [cachedBySurah, setCachedBySurah] = useState<Record<number, boolean>>(
    {}
  );
  const [downloadingSurahId, setDownloadingSurahId] = useState<number | null>(
    null
  );
  const [downloadProgress, setDownloadProgress] = useState<number>(0);

  const activeReciter = getReciterById(reciterId);

  const refreshCachedSurahs = useCallback(async () => {
    const entries = await Promise.all(
      ALL_SURAHS.map(async (s) => {
        const cached = await isSurahCached(reciterId, s.id, s.verses_count);
        return [s.id, cached] as const;
      })
    );
    setCachedBySurah(Object.fromEntries(entries));
  }, [reciterId]);

  useEffect(() => {
    if (visible) {
      refreshCachedSurahs();
    }
  }, [visible, refreshCachedSurahs]);

  const handleDownloadSurah = useCallback(
    async (surah: Surah) => {
      if (downloadingSurahId !== null) return;
      setDownloadingSurahId(surah.id);
      setDownloadProgress(0);
      try {
        const ok = await downloadSurahOffline(
          reciterId,
          surah.id,
          surah.verses_count,
          (pct) => setDownloadProgress(pct)
        );
        if (ok) {
          setCachedBySurah((prev) => ({ ...prev, [surah.id]: true }));
          onCacheUpdated?.();
        }
      } catch {
        // Allow retry on network failure
      } finally {
        setDownloadingSurahId(null);
        setDownloadProgress(0);
      }
    },
    [reciterId, downloadingSurahId, onCacheUpdated]
  );

  const handleDeleteSurah = useCallback(
    async (surah: Surah) => {
      await deleteSurahOffline(reciterId, surah.id, surah.verses_count);
      setCachedBySurah((prev) => ({ ...prev, [surah.id]: false }));
      onCacheUpdated?.();
    },
    [reciterId, onCacheUpdated]
  );

  const downloadedCount = Object.values(cachedBySurah).filter(Boolean).length;

  const renderSurahRow = ({ item }: { item: Surah }) => {
    const isCached = Boolean(cachedBySurah[item.id]);
    const isDownloading = downloadingSurahId === item.id;

    return (
      <View
        style={[
          styles.surahRow,
          {
            backgroundColor: theme.surfaceElevated,
            borderColor: isCached ? theme.accent : theme.border,
          },
        ]}
      >
        <View style={styles.surahTopRow}>
          <View
            style={[
              styles.surahNumBadge,
              {
                backgroundColor: theme.accentSoft,
                borderColor: theme.accent,
              },
            ]}
          >
            <Text style={[styles.surahNumText, { color: theme.accent }]}>
              {item.id}
            </Text>
          </View>

          <View style={styles.surahTextWrap}>
            <Text style={[styles.surahTitle, { color: theme.textPrimary }]}>
              {item.name_simple}
            </Text>
            <Text style={[styles.surahSubtitle, { color: theme.textSecondary }]}>
              {item.name_arabic} • {item.verses_count} verses
            </Text>
          </View>

          {isDownloading ? (
            <Text style={[styles.progressLabel, { color: theme.accent }]}>
              {downloadProgress}%
            </Text>
          ) : isCached ? (
            <View style={styles.cachedActions}>
              <View style={styles.cachedPill}>
                <Ionicons
                  name="checkmark-circle"
                  size={16}
                  color={theme.accent}
                />
                <Text style={[styles.cachedText, { color: theme.accent }]}>
                  Offline
                </Text>
              </View>
              <Pressable
                onPress={() => handleDeleteSurah(item)}
                hitSlop={8}
                accessibilityLabel={`Delete offline audio for ${item.name_simple}`}
                style={styles.iconActionBtn}
              >
                <Ionicons
                  name="trash-outline"
                  size={16}
                  color={theme.textSecondary}
                />
              </Pressable>
            </View>
          ) : (
            <Pressable
              onPress={() => handleDownloadSurah(item)}
              disabled={downloadingSurahId !== null}
              hitSlop={8}
              accessibilityLabel={`Download ${item.name_simple} for offline`}
              style={[
                styles.downloadPillBtn,
                {
                  backgroundColor: theme.accentSoft,
                  borderColor: theme.accent,
                  opacity: downloadingSurahId !== null ? 0.45 : 1,
                },
              ]}
            >
              <Ionicons
                name="cloud-download-outline"
                size={15}
                color={theme.accent}
              />
              <Text style={[styles.downloadPillText, { color: theme.accent }]}>
                Download
              </Text>
            </Pressable>
          )}
        </View>

        {isDownloading && (
          <View
            style={[styles.progressTrack, { backgroundColor: theme.border }]}
          >
            <View
              style={[
                styles.progressFill,
                {
                  backgroundColor: theme.accent,
                  width: `${downloadProgress}%`,
                },
              ]}
            />
          </View>
        )}
      </View>
    );
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <Pressable style={styles.backdrop} onPress={onClose} />

        <View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              paddingBottom: Math.max(insets.bottom + 16, 24),
            },
          ]}
        >
          {/* Drag Handle Pill */}
          <View style={styles.handleBarWrapper}>
            <View
              style={[styles.handleBar, { backgroundColor: theme.border }]}
            />
          </View>

          {/* Sheet Header */}
          <View style={styles.sheetHeader}>
            <View>
              <Text style={[styles.sheetTitle, { color: theme.textPrimary }]}>
                Offline Audio Manager
              </Text>
              <Text
                style={[styles.sheetSubtitle, { color: theme.textSecondary }]}
              >
                {downloadedCount} of 114 Surahs saved • {activeReciter.name}
              </Text>
            </View>
            <Pressable
              onPress={onClose}
              hitSlop={8}
              accessibilityLabel="Close offline audio manager"
              style={[
                styles.closeBtn,
                { backgroundColor: theme.surfaceElevated },
              ]}
            >
              <Ionicons name="close" size={16} color={theme.textPrimary} />
            </Pressable>
          </View>

          {/* Reciter Selector Pills */}
          <Text style={[styles.sectionLabel, { color: theme.textSecondary }]}>
            RECITER
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.reciterPillsRow}
            style={styles.reciterPillsScroll}
          >
            {RECITERS.map((reciter) => {
              const selected = reciter.id === reciterId;
              return (
                <Pressable
                  key={reciter.id}
                  onPress={() => onReciterChange(reciter.id)}
                  style={[
                    styles.reciterPill,
                    {
                      backgroundColor: selected
                        ? theme.accentSoft
                        : theme.surfaceElevated,
                      borderColor: selected ? theme.accent : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.reciterPillName,
                      {
                        color: selected ? theme.accent : theme.textPrimary,
                      },
                    ]}
                  >
                    {reciter.name}
                  </Text>
                  <Text
                    style={[
                      styles.reciterPillOrigin,
                      { color: theme.textSecondary },
                    ]}
                  >
                    {reciter.origin}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {/* Surah Download List */}
          <Text style={[styles.sectionLabel, { color: theme.textSecondary }]}>
            SURAHS
          </Text>
          <FlatList
            data={ALL_SURAHS}
            keyExtractor={(item) => String(item.id)}
            renderItem={renderSurahRow}
            extraData={{ cachedBySurah, downloadingSurahId, downloadProgress, theme }}
            contentContainerStyle={styles.surahListContent}
            showsVerticalScrollIndicator={false}
          />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.42)',
  },
  sheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: 1,
    paddingHorizontal: 18,
    maxHeight: '85%',
  },
  handleBarWrapper: {
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 6,
  },
  handleBar: {
    width: 38,
    height: 4,
    borderRadius: 2,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  sheetTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  sheetSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginTop: 6,
    marginBottom: 8,
  },
  reciterPillsScroll: {
    flexGrow: 0,
    marginBottom: 8,
  },
  reciterPillsRow: {
    gap: 8,
    paddingRight: 8,
  },
  reciterPill: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  reciterPillName: {
    fontSize: 13,
    fontWeight: '700',
  },
  reciterPillOrigin: {
    fontSize: 11,
    marginTop: 2,
  },
  surahListContent: {
    gap: 8,
    paddingBottom: 12,
  },
  surahRow: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  surahTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  surahNumBadge: {
    width: 32,
    height: 32,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  surahNumText: {
    fontSize: 12,
    fontWeight: '700',
  },
  surahTextWrap: {
    flex: 1,
  },
  surahTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  surahSubtitle: {
    fontSize: 12,
    marginTop: 1,
  },
  cachedActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cachedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  cachedText: {
    fontSize: 12,
    fontWeight: '700',
  },
  iconActionBtn: {
    padding: 4,
  },
  downloadPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  downloadPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  progressLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  progressTrack: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 2,
  },
});
