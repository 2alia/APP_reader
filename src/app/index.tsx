import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { OfflineAudioManagerModal } from '@/components/OfflineAudioManagerModal';
import { ReaderSettingsSheet } from '@/components/ReaderSettingsSheet';
import { type PlaybackSpeed } from '@/constants/reciters';
import { READER_THEMES } from '@/constants/readerThemes';
import { ALL_SURAHS } from '@/data/quran';
import { isSurahCached } from '@/utils/recitationAudio';
import {
  DEFAULT_SETTINGS,
  loadBookmarks,
  loadLastRead,
  loadReaderSettings,
  NORMAL_FONT_SIZE,
  type ReaderSettings,
  saveBookmarks,
  saveFontSize,
  saveKeepScreenAwake,
  savePlaybackSpeed,
  saveReadingLayout,
  saveReciterId,
  saveScriptMode,
  saveShowTranslation,
  saveShowTransliteration,
  saveTajweedEnabled,
  saveThemeMode,
  ZOOMED_FONT_SIZE,
} from '@/lib/storage';
import type {
  BookmarkItem,
  LastReadPosition,
  ReaderThemeMode,
  ReadingLayout,
  ScriptMode,
  Surah,
} from '@/types/quran';

function formatRevelationPlace(place: string): string {
  if (place === 'makkah') return 'Meccan';
  if (place === 'madinah') return 'Medinan';
  return place;
}

export default function SurahIndexScreen() {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState('');
  const [lastRead, setLastRead] = useState<LastReadPosition | null>(null);
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>([]);
  const [homeTab, setHomeTab] = useState<'surahs' | 'bookmarks'>('surahs');
  const [settings, setSettings] = useState<ReaderSettings>(DEFAULT_SETTINGS);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [audioManagerOpen, setAudioManagerOpen] = useState(false);
  const [cachedSurahs, setCachedSurahs] = useState<Record<number, boolean>>({});

  const refreshCachedSurahs = useCallback(async (reciterId: string) => {
    const entries = await Promise.all(
      ALL_SURAHS.map(async (s) => {
        const cached = await isSurahCached(reciterId, s.id, s.verses_count);
        return [s.id, cached] as const;
      })
    );
    setCachedSurahs(Object.fromEntries(entries));
  }, []);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      (async () => {
        const [savedLastRead, loadedSettings, loadedBookmarks] =
          await Promise.all([
            loadLastRead(),
            loadReaderSettings(),
            loadBookmarks(),
          ]);
        if (!active) return;
        setLastRead(savedLastRead);
        setSettings(loadedSettings);
        setBookmarks(loadedBookmarks);
        refreshCachedSurahs(loadedSettings.reciterId);
      })();
      return () => {
        active = false;
      };
    }, [refreshCachedSurahs])
  );

  const theme = READER_THEMES[settings.themeMode];

  const handleThemeChange = useCallback((mode: ReaderThemeMode) => {
    setSettings((prev) => ({ ...prev, themeMode: mode }));
    saveThemeMode(mode);
  }, []);

  const handleZoomChange = useCallback((level: 'normal' | 'large') => {
    const nextSize = level === 'large' ? ZOOMED_FONT_SIZE : NORMAL_FONT_SIZE;
    setSettings((prev) => ({ ...prev, fontSize: nextSize }));
    saveFontSize(nextSize);
  }, []);

  const handleLayoutChange = useCallback((layout: ReadingLayout) => {
    setSettings((prev) => ({ ...prev, readingLayout: layout }));
    saveReadingLayout(layout);
  }, []);

  const handleKeepAwakeChange = useCallback((enabled: boolean) => {
    setSettings((prev) => ({ ...prev, keepScreenAwake: enabled }));
    saveKeepScreenAwake(enabled);
  }, []);

  const handleScriptChange = useCallback((mode: ScriptMode) => {
    setSettings((prev) => ({ ...prev, scriptMode: mode }));
    saveScriptMode(mode);
  }, []);

  const handleShowTransliterationChange = useCallback((enabled: boolean) => {
    setSettings((prev) => ({ ...prev, showTransliteration: enabled }));
    saveShowTransliteration(enabled);
  }, []);

  const handleShowTranslationChange = useCallback((enabled: boolean) => {
    setSettings((prev) => ({ ...prev, showTranslation: enabled }));
    saveShowTranslation(enabled);
  }, []);

  const handleTajweedEnabledChange = useCallback((enabled: boolean) => {
    setSettings((prev) => ({ ...prev, tajweedEnabled: enabled }));
    saveTajweedEnabled(enabled);
  }, []);

  const handleReciterChange = useCallback((id: string) => {
    setSettings((prev) => ({ ...prev, reciterId: id }));
    saveReciterId(id);
  }, []);

  const handlePlaybackSpeedChange = useCallback((speed: PlaybackSpeed) => {
    setSettings((prev) => ({ ...prev, playbackSpeed: speed }));
    savePlaybackSpeed(speed);
  }, []);

  const filteredSurahs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return ALL_SURAHS;
    return ALL_SURAHS.filter((s) => {
  return (
        String(s.id) === q ||
        s.name_simple.toLowerCase().includes(q) ||
        s.translated_name.toLowerCase().includes(q) ||
        s.name_arabic.includes(q)
      );
    });
  }, [searchQuery]);

  const openSurah = (
    surahId: number,
    verseNumber?: number,
    pageNumber?: number
  ) => {
    if (verseNumber || pageNumber) {
      router.push({
        pathname: '/surah/[id]',
        params: {
          id: String(surahId),
          ...(verseNumber ? { verse: String(verseNumber) } : {}),
          ...(pageNumber ? { page: String(pageNumber) } : {}),
        },
      });
    } else {
      router.push({
        pathname: '/surah/[id]',
        params: { id: String(surahId) },
      });
    }
  };

  const openBookmark = useCallback(
    (item: BookmarkItem) => {
      if (item.type === 'page' && item.pageNumber) {
        router.push({
          pathname: '/surah/[id]',
          params: {
            id: String(item.surahId),
            page: String(item.pageNumber),
            mode: 'pages',
          },
        });
      } else {
        router.push({
          pathname: '/surah/[id]',
          params: {
            id: String(item.surahId),
            verse: String(item.verseNumber ?? 1),
          },
        });
      }
    },
    [router]
  );

  const handleRemoveBookmark = useCallback((id: string) => {
    setBookmarks((prev) => {
      const next = prev.filter((b) => b.id !== id);
      saveBookmarks(next);
      return next;
    });
  }, []);

  const renderBookmarkItem = ({ item }: { item: BookmarkItem }) => (
    <Pressable
      onPress={() => openBookmark(item)}
      style={({ pressed }) => [
        styles.bookmarkCard,
        {
          backgroundColor: theme.surface,
          borderColor: theme.border,
          opacity: pressed ? 0.78 : 1,
        },
      ]}
    >
      <View style={styles.bookmarkBody}>
        <View style={styles.bookmarkTitleRow}>
          <Text style={[styles.bookmarkTitle, { color: theme.textPrimary }]}>
            {item.surahName} •{' '}
            {item.type === 'page'
              ? `Page ${item.pageNumber}`
              : `Verse ${item.verseNumber}`}
          </Text>
          <Text
            style={[
              styles.bookmarkArabicBadge,
              { color: theme.accent, fontFamily: 'UthmaniHafs' },
            ]}
          >
            {item.surahArabic}
          </Text>
        </View>
        <Text
          numberOfLines={1}
          style={[
            styles.bookmarkSnippet,
            {
              color: theme.textSecondary,
              fontFamily: item.type === 'verse' ? 'UthmaniHafs' : undefined,
            },
          ]}
        >
          {item.snippet}
        </Text>
      </View>

      <Pressable
        onPress={() => handleRemoveBookmark(item.id)}
        hitSlop={10}
        accessibilityLabel="Remove bookmark"
        style={[
          styles.bookmarkRemoveBtn,
          { backgroundColor: theme.surfaceElevated },
        ]}
      >
        <Text
          style={[styles.bookmarkRemoveText, { color: theme.textSecondary }]}
        >
          <Ionicons name="close" size={16} color={theme.textSecondary} />
        </Text>
      </Pressable>
    </Pressable>
  );

  const renderSurahItem = ({ item }: { item: Surah }) => {
    const isCached = Boolean(cachedSurahs[item.id]);
    return (
      <Pressable
        onPress={() => openSurah(item.id)}
        style={({ pressed }) => [
          styles.surahCard,
          {
            backgroundColor: theme.surface,
            borderColor: theme.border,
            opacity: pressed ? 0.78 : 1,
          },
        ]}
      >
        <View
          style={[
            styles.numberBadge,
            { backgroundColor: theme.accentSoft, borderColor: theme.accent },
          ]}
        >
          <Text style={[styles.numberText, { color: theme.accent }]}>
            {item.id}
          </Text>
        </View>

        <View style={styles.surahInfo}>
          <Text style={[styles.surahNameEn, { color: theme.textPrimary }]}>
            {item.name_simple}
          </Text>
          <Text style={[styles.surahMeta, { color: theme.textSecondary }]}>
            {item.translated_name} • {formatRevelationPlace(item.revelation_place)} •{' '}
            {item.verses_count} verses
          </Text>
        </View>

        <View style={styles.surahRightGroup}>
          <Text
            style={[
              styles.surahNameAr,
              {
                color: theme.textPrimary,
                fontFamily: 'UthmaniHafs',
              },
            ]}
          >
            {item.name_arabic}
          </Text>
          <Pressable
            onPress={() => setAudioManagerOpen(true)}
            hitSlop={8}
            accessibilityLabel={
              isCached
                ? `${item.name_simple} downloaded for offline`
                : `Download ${item.name_simple} for offline`
            }
            style={styles.surahDownloadIconBtn}
          >
            <Ionicons
              name={isCached ? 'checkmark-circle' : 'cloud-download-outline'}
              size={18}
              color={isCached ? theme.accent : theme.textSecondary}
            />
          </Pressable>
        </View>
      </Pressable>
    );
  };

  const renderContinueAndTabs = () => (
    <View style={styles.listHeaderStack}>
      {lastRead ? (
        <Pressable
          onPress={() =>
            openSurah(
              lastRead.surahId,
              lastRead.verseNumber,
              lastRead.pageNumber
            )
          }
          style={({ pressed }) => [
            styles.continueCard,
            {
              backgroundColor: theme.accent,
              opacity: pressed ? 0.88 : 1,
            },
          ]}
        >
          <View style={styles.continueLeft}>
            <Text style={styles.continueLabel}>CONTINUE READING</Text>
            <Text style={styles.continueSurah}>{lastRead.surahName}</Text>
            <Text style={styles.continueVerse}>
              Surah {lastRead.surahId} • Aya {lastRead.verseNumber} •{' '}
              {Math.round(lastRead.progressPercent ?? 0)}% read
            </Text>
            <View style={styles.continueProgressTrack}>
              <View
                style={[
                  styles.continueProgressFill,
                  {
                    width: `${Math.min(
                      100,
                      Math.max(0, Math.round(lastRead.progressPercent ?? 0))
                    )}%`,
                  },
                ]}
              />
            </View>
          </View>
          <Text style={[styles.continueArabic, { fontFamily: 'UthmaniHafs' }]}>
            {lastRead.surahArabic}
          </Text>
        </Pressable>
      ) : null}

      <View
        style={[
          styles.homeTabBar,
          {
            backgroundColor: theme.surface,
            borderColor: theme.border,
          },
        ]}
      >
        <Pressable
          onPress={() => setHomeTab('surahs')}
          style={[
            styles.homeTabBtn,
            homeTab === 'surahs' && { backgroundColor: theme.accent },
          ]}
        >
          <Text
            style={[
              styles.homeTabText,
              {
                color: homeTab === 'surahs' ? '#FFFFFF' : theme.textSecondary,
              },
            ]}
          >
            Surahs
          </Text>
        </Pressable>
        <Pressable
          onPress={() => setHomeTab('bookmarks')}
          style={[
            styles.homeTabBtn,
            homeTab === 'bookmarks' && { backgroundColor: theme.accent },
          ]}
        >
          <Text
            style={[
              styles.homeTabText,
              {
                color:
                  homeTab === 'bookmarks' ? '#FFFFFF' : theme.textSecondary,
              },
            ]}
          >
            {bookmarks.length > 0
              ? `Bookmarks (${bookmarks.length})`
              : 'Bookmarks'}
          </Text>
        </Pressable>
      </View>
    </View>
  );

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: theme.background }]}
      edges={['top', 'left', 'right']}
    >
      <StatusBar style={theme.statusBarStyle} />

      <View style={styles.header}>
        <View style={styles.headerTopRow}>
          <View style={styles.headerTitleGroup}>
            <Text style={[styles.title, { color: theme.textPrimary }]}>
              Al-Qur’an
            </Text>
            <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
              Offline Dual-Script Mushaf • 114 Surahs
            </Text>
          </View>

          <View style={styles.headerActions}>
            <Pressable
              onPress={() => setAudioManagerOpen(true)}
              hitSlop={8}
              accessibilityLabel="Offline audio manager"
              style={({ pressed }) => [
                styles.settingsButton,
                {
                  backgroundColor: theme.surfaceElevated,
                  borderColor: theme.border,
                  opacity: pressed ? 0.75 : 1,
                },
              ]}
            >
              <Ionicons
                name="cloud-download-outline"
                size={20}
                color={
                  Object.values(cachedSurahs).some(Boolean)
                    ? theme.accent
                    : theme.textPrimary
                }
              />
            </Pressable>

            <Pressable
              onPress={() => setSettingsOpen(true)}
              hitSlop={8}
              accessibilityLabel="App settings"
              style={({ pressed }) => [
                styles.settingsButton,
                {
                  backgroundColor: theme.surfaceElevated,
                  borderColor: theme.border,
                  opacity: pressed ? 0.75 : 1,
                },
              ]}
            >
              <Ionicons
                name="settings-outline"
                size={20}
                color={theme.textPrimary}
              />
            </Pressable>
          </View>
        </View>

        <View
          style={[
            styles.searchContainer,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search Surah by name, meaning, or number..."
            placeholderTextColor={theme.textSecondary}
            style={[styles.searchInput, { color: theme.textPrimary }]}
            clearButtonMode="while-editing"
            autoCorrect={false}
          />
        </View>
      </View>

      {homeTab === 'surahs' ? (
        <FlatList
          data={filteredSurahs}
          extraData={{ cachedSurahs, theme }}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderSurahItem}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={renderContinueAndTabs()}
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
                No Surahs match "{searchQuery}"
              </Text>
            </View>
          }
        />
      ) : (
        <FlatList
          data={bookmarks}
          keyExtractor={(item) => item.id}
          renderItem={renderBookmarkItem}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={renderContinueAndTabs()}
          ListEmptyComponent={
            <View style={styles.emptyBookmarksState}>
              <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
                No bookmarks yet. Tap{' '}
              </Text>
              <Ionicons
                name="bookmark-outline"
                size={16}
                color={theme.textSecondary}
              />
              <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
                {' '}
                on any verse or page while reading.
              </Text>
            </View>
          }
        />
      )}

      <ReaderSettingsSheet
        visible={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        theme={theme}
        themeMode={settings.themeMode}
        onThemeChange={handleThemeChange}
        fontSize={settings.fontSize}
        onZoomChange={handleZoomChange}
        readingLayout={settings.readingLayout}
        onLayoutChange={handleLayoutChange}
        keepScreenAwake={settings.keepScreenAwake}
        onKeepScreenAwakeChange={handleKeepAwakeChange}
        scriptMode={settings.scriptMode}
        onScriptChange={handleScriptChange}
        showTransliteration={settings.showTransliteration}
        onShowTransliterationChange={handleShowTransliterationChange}
        showTranslation={settings.showTranslation}
        onShowTranslationChange={handleShowTranslationChange}
        tajweedEnabled={settings.tajweedEnabled}
        onTajweedEnabledChange={handleTajweedEnabledChange}
        reciterId={settings.reciterId}
        onReciterChange={handleReciterChange}
        playbackSpeed={settings.playbackSpeed}
        onPlaybackSpeedChange={handlePlaybackSpeedChange}
      />

      <OfflineAudioManagerModal
        visible={audioManagerOpen}
        onClose={() => setAudioManagerOpen(false)}
        theme={theme}
        reciterId={settings.reciterId}
        onReciterChange={(id) => {
          handleReciterChange(id);
          refreshCachedSurahs(id);
        }}
        onCacheUpdated={() => refreshCachedSurahs(settings.reciterId)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 10,
  },
  headerTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  headerTitleGroup: {
    flex: 1,
    paddingRight: 12,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  surahRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  surahDownloadIconBtn: {
    padding: 4,
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  subtitle: {
    fontSize: 13,
    marginTop: 2,
  },
  settingsButton: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchContainer: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  searchInput: {
    fontSize: 15,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 32,
    gap: 10,
  },
  continueCard: {
    borderRadius: 16,
    padding: 18,
    marginBottom: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  continueLeft: {
    flex: 1,
    paddingRight: 12,
  },
  continueLabel: {
    color: 'rgba(255,255,255,0.82)',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    marginBottom: 4,
  },
  continueSurah: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '700',
  },
  continueVerse: {
    color: 'rgba(255,255,255,0.9)',
    fontSize: 13,
    marginTop: 2,
  },
  continueProgressTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.28)',
    marginTop: 8,
    overflow: 'hidden',
  },
  continueProgressFill: {
    height: '100%',
    borderRadius: 2,
    backgroundColor: '#FFFFFF',
  },
  continueArabic: {
    color: '#FFFFFF',
    fontSize: 26,
    lineHeight: 52,
    writingDirection: 'rtl',
    textAlign: 'right',
  },
  surahCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
    gap: 12,
  },
  numberBadge: {
    width: 38,
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numberText: {
    fontSize: 14,
    fontWeight: '700',
  },
  surahInfo: {
    flex: 1,
  },
  surahNameEn: {
    fontSize: 16,
    fontWeight: '600',
  },
  surahMeta: {
    fontSize: 12,
    marginTop: 3,
  },
  surahNameAr: {
    fontSize: 22,
    lineHeight: 44,
    writingDirection: 'rtl',
    textAlign: 'right',
  },
  emptyState: {
    paddingVertical: 40,
    paddingHorizontal: 20,
    alignItems: 'center',
  },
  emptyBookmarksState: {
    paddingVertical: 40,
    paddingHorizontal: 20,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    fontSize: 15,
    textAlign: 'center',
  },
  listHeaderStack: {
    gap: 10,
    marginBottom: 4,
  },
  homeTabBar: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: 12,
    padding: 3,
  },
  homeTabBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 9,
    alignItems: 'center',
  },
  homeTabText: {
    fontSize: 13,
    fontWeight: '700',
  },
  bookmarkCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
    gap: 12,
  },
  bookmarkBody: {
    flex: 1,
  },
  bookmarkTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  bookmarkTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  bookmarkArabicBadge: {
    fontSize: 18,
    lineHeight: 34,
    writingDirection: 'rtl',
  },
  bookmarkSnippet: {
    fontSize: 13,
    marginTop: 2,
  },
  bookmarkRemoveBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bookmarkRemoveText: {
    fontSize: 13,
    fontWeight: '700',
  },
});
