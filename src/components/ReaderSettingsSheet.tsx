import Ionicons from '@expo/vector-icons/Ionicons';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { READER_THEMES, type ReaderTheme } from '@/constants/readerThemes';
import {
  PLAYBACK_SPEEDS,
  type PlaybackSpeed,
  RECITERS,
} from '@/constants/reciters';
import { ZOOMED_FONT_SIZE } from '@/lib/storage';
import {
  cancelReciterDownload,
  deleteFullReciterOffline,
  deleteJuzAmmaOffline,
  deleteSurahOffline,
  downloadFullReciterOffline,
  downloadJuzAmmaOffline,
  downloadSurahOffline,
  type DownloadScope,
  isFullReciterCached,
  isJuzAmmaCached,
  isSurahCached,
  type ScopedDownloadProgress,
} from '@/utils/recitationAudio';
import type {
  ReaderThemeMode,
  ReadingLayout,
  ScriptMode,
} from '@/types/quran';

type SettingsTab = 'display' | 'text' | 'audio';

interface ReaderSettingsSheetProps {
  visible: boolean;
  onClose: () => void;
  theme: ReaderTheme;
  themeMode: ReaderThemeMode;
  onThemeChange: (mode: ReaderThemeMode) => void;
  fontSize: number;
  onZoomChange: (level: 'normal' | 'large') => void;
  readingLayout: ReadingLayout;
  onLayoutChange: (layout: ReadingLayout) => void;
  keepScreenAwake: boolean;
  onKeepScreenAwakeChange: (enabled: boolean) => void;
  scriptMode: ScriptMode;
  onScriptChange: (mode: ScriptMode) => void;
  showTransliteration: boolean;
  onShowTransliterationChange: (enabled: boolean) => void;
  showTranslation: boolean;
  onShowTranslationChange: (enabled: boolean) => void;
  tajweedEnabled: boolean;
  onTajweedEnabledChange: (enabled: boolean) => void;
  reciterId: string;
  onReciterChange: (id: string) => void;
  playbackSpeed: PlaybackSpeed;
  onPlaybackSpeedChange: (speed: PlaybackSpeed) => void;
  currentSurah?: {
    id: number;
    name: string;
    versesCount: number;
  };
}

const THEME_PREVIEW_CARDS: {
  mode: ReaderThemeMode;
  label: string;
  bg: string;
  fg: string;
}[] = [
  { mode: 'light', label: 'Light', bg: '#FAF8F5', fg: '#1A1A1A' },
  { mode: 'sepia', label: 'Paper', bg: '#F4ECD8', fg: '#3B2F23' },
  { mode: 'dark', label: 'Dark', bg: '#000000', fg: '#F4F4F4' },
];

export function ReaderSettingsSheet({
  visible,
  onClose,
  theme,
  themeMode,
  onThemeChange,
  fontSize,
  onZoomChange,
  readingLayout,
  onLayoutChange,
  keepScreenAwake,
  onKeepScreenAwakeChange,
  scriptMode,
  onScriptChange,
  showTransliteration,
  onShowTransliterationChange,
  showTranslation,
  onShowTranslationChange,
  tajweedEnabled,
  onTajweedEnabledChange,
  reciterId,
  onReciterChange,
  playbackSpeed,
  onPlaybackSpeedChange,
  currentSurah,
}: ReaderSettingsSheetProps) {
  const insets = useSafeAreaInsets();
  const [activeTab, setActiveTab] = useState<SettingsTab>('display');
  const targetSurah = currentSurah ?? {
    id: 1,
    name: 'Al-Fatihah',
    versesCount: 7,
  };
  const [surahCachedByReciter, setSurahCachedByReciter] = useState<
    Record<string, boolean>
  >({});
  const [juzAmmaCachedByReciter, setJuzAmmaCachedByReciter] = useState<
    Record<string, boolean>
  >({});
  const [fullCachedByReciter, setFullCachedByReciter] = useState<
    Record<string, boolean>
  >({});
  const [activeDownload, setActiveDownload] = useState<{
    reciterId: string;
    scope: DownloadScope;
  } | null>(null);
  const [downloadProgress, setDownloadProgress] =
    useState<ScopedDownloadProgress>({
      completedVerses: 0,
      totalVerses: 0,
      completedSurahs: 0,
      totalSurahs: 0,
      percent: 0,
    });
  const [downloadStatusText, setDownloadStatusText] = useState<string>('');
  const abortControllerRef = useRef<AbortController | null>(null);
  const isZoomedIn = fontSize >= ZOOMED_FONT_SIZE;

  const refreshCachedStatus = useCallback(async () => {
    const entries = await Promise.all(
      RECITERS.map(async (r) => {
        const [surahOk, juzAmmaOk, fullOk] = await Promise.all([
          isSurahCached(r.id, targetSurah.id, targetSurah.versesCount),
          isJuzAmmaCached(r.id),
          isFullReciterCached(r.id),
        ]);
        return { id: r.id, surahOk, juzAmmaOk, fullOk };
      })
    );
    const nextSurah: Record<string, boolean> = {};
    const nextJuzAmma: Record<string, boolean> = {};
    const nextFull: Record<string, boolean> = {};
    for (const e of entries) {
      nextSurah[e.id] = e.surahOk;
      nextJuzAmma[e.id] = e.juzAmmaOk;
      nextFull[e.id] = e.fullOk;
    }
    setSurahCachedByReciter(nextSurah);
    setJuzAmmaCachedByReciter(nextJuzAmma);
    setFullCachedByReciter(nextFull);
  }, [targetSurah.id, targetSurah.versesCount]);

  useEffect(() => {
    if (visible && activeTab === 'audio') {
      refreshCachedStatus();
    }
  }, [visible, activeTab, refreshCachedStatus]);

  const startScopedDownload = useCallback(
    async (targetReciterId: string, scope: DownloadScope) => {
      if (activeDownload) return;
      const controller = new AbortController();
      abortControllerRef.current = controller;
      setActiveDownload({ reciterId: targetReciterId, scope });
      setDownloadProgress({
        completedVerses: 0,
        totalVerses: 0,
        completedSurahs: 0,
        totalSurahs: 0,
        percent: 0,
      });
      setDownloadStatusText('Starting download...');

      const handleProgress = (progress: ScopedDownloadProgress) => {
        if (controller.signal.aborted) return;
        setDownloadProgress(progress);
        if (scope === 'surah') {
          setDownloadStatusText(
            `${progress.completedVerses} / ${progress.totalVerses} verses (${progress.percent}%)`
          );
        } else {
          setDownloadStatusText(
            `${progress.completedVerses.toLocaleString()} / ${progress.totalVerses.toLocaleString()} verses • ${progress.completedSurahs} Surahs ready`
          );
        }
      };

      try {
        if (scope === 'surah') {
          await downloadSurahOffline(
            targetReciterId,
            targetSurah.id,
            targetSurah.versesCount,
            handleProgress,
            controller.signal
          );
        } else if (scope === 'juz_amma') {
          await downloadJuzAmmaOffline(
            targetReciterId,
            handleProgress,
            controller.signal
          );
        } else {
          await downloadFullReciterOffline(
            targetReciterId,
            handleProgress,
            controller.signal
          );
        }
      } catch {
        // Ignore partial failure; cached ayahs remain intact
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
          setActiveDownload(null);
          setDownloadProgress({
            completedVerses: 0,
            totalVerses: 0,
            completedSurahs: 0,
            totalSurahs: 0,
            percent: 0,
          });
          setDownloadStatusText('');
          refreshCachedStatus();
        }
      }
    },
    [
      activeDownload,
      targetSurah.id,
      targetSurah.versesCount,
      refreshCachedStatus,
    ]
  );

  const handleCancelDownload = useCallback(
    (targetReciterId: string, scope: DownloadScope) => {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      setActiveDownload(null);
      setDownloadProgress({
        completedVerses: 0,
        totalVerses: 0,
        completedSurahs: 0,
        totalSurahs: 0,
        percent: 0,
      });
      setDownloadStatusText('');
      cancelReciterDownload(targetReciterId, scope);
      refreshCachedStatus();
    },
    [refreshCachedStatus]
  );

  const handleDeleteSurah = useCallback(
    async (targetReciterId: string) => {
      await deleteSurahOffline(
        targetReciterId,
        targetSurah.id,
        targetSurah.versesCount
      );
      refreshCachedStatus();
    },
    [targetSurah.id, targetSurah.versesCount, refreshCachedStatus]
  );

  const handleDeleteJuzAmma = useCallback(
    async (targetReciterId: string) => {
      await deleteJuzAmmaOffline(targetReciterId);
      refreshCachedStatus();
    },
    [refreshCachedStatus]
  );

  const handleDeleteFull = useCallback(
    async (targetReciterId: string) => {
      await deleteFullReciterOffline(targetReciterId);
      refreshCachedStatus();
    },
    [refreshCachedStatus]
  );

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
          {/* Drag Handle & Sheet Header */}
          <View style={styles.handleBarWrapper}>
            <View
              style={[styles.handleBar, { backgroundColor: theme.border }]}
            />
          </View>

          <View style={styles.sheetHeader}>
            <Text style={[styles.sheetTitle, { color: theme.textPrimary }]}>
              Reading Settings
            </Text>
            <Pressable
              onPress={onClose}
              hitSlop={10}
              style={[
                styles.closeBtn,
                { backgroundColor: theme.surfaceElevated },
              ]}
            >
              <Ionicons name="close" size={18} color={theme.textSecondary} />
            </Pressable>
          </View>

          {/* 3 Pill Tabs: Display | Text | Audio */}
          <View
            style={[
              styles.tabsContainer,
              {
                backgroundColor: theme.surfaceElevated,
                borderColor: theme.border,
              },
            ]}
          >
            {(
              [
                { key: 'display', label: 'Display' },
                { key: 'text', label: 'Text' },
                { key: 'audio', label: 'Audio' },
              ] as const
            ).map((tab) => {
              const active = activeTab === tab.key;
              return (
                <Pressable
                  key={tab.key}
                  onPress={() => setActiveTab(tab.key)}
                  style={[
                    styles.tabPill,
                    active && { backgroundColor: theme.accent },
                  ]}
                >
                  <Text
                    style={[
                      styles.tabPillText,
                      { color: active ? '#FFFFFF' : theme.textSecondary },
                    ]}
                  >
                    {tab.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <ScrollView
            style={styles.scrollBody}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="always"
          >
            {activeTab === 'display' && (
              <>
                {/* Themes: 3 Visual Preview Cards */}
                <Text
                  style={[styles.sectionLabel, { color: theme.textSecondary }]}
                >
                  THEME
                </Text>
                <View style={styles.themeGrid}>
                  {THEME_PREVIEW_CARDS.map((card) => {
                    const selected = themeMode === card.mode;
                    const accentColor = READER_THEMES[card.mode].accent;
                    return (
                      <Pressable
                        key={card.mode}
                        onPress={() => onThemeChange(card.mode)}
                        style={[
                          styles.themeCard,
                          {
                            backgroundColor: card.bg,
                            borderColor: selected ? accentColor : theme.border,
                            borderWidth: selected ? 2 : 1,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.themePreviewArabic,
                            { color: card.fg, fontFamily: 'UthmaniHafs' },
                          ]}
                        >
                          بِسْمِ اللَّهِ
                        </Text>
                        <Text
                          style={[
                            styles.themeCardLabel,
                            {
                              color: selected ? accentColor : card.fg,
                              fontWeight: selected ? '700' : '500',
                            },
                          ]}
                        >
                          {card.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                {/* Text Size: Normal | Large */}
                <Text
                  style={[styles.sectionLabel, { color: theme.textSecondary }]}
                >
                  TEXT SIZE
                </Text>
                <View
                  style={[
                    styles.segmentedRow,
                    {
                      backgroundColor: theme.surfaceElevated,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Pressable
                    onPress={() => onZoomChange('normal')}
                    style={[
                      styles.segmentItem,
                      !isZoomedIn && { backgroundColor: theme.accent },
                    ]}
                  >
                    <Text
                      style={[
                        styles.segmentItemText,
                        {
                          color: !isZoomedIn ? '#FFFFFF' : theme.textSecondary,
                        },
                      ]}
                    >
                      Normal
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => onZoomChange('large')}
                    style={[
                      styles.segmentItem,
                      isZoomedIn && { backgroundColor: theme.accent },
                    ]}
                  >
                    <Text
                      style={[
                        styles.segmentItemText,
                        { color: isZoomedIn ? '#FFFFFF' : theme.textSecondary },
                      ]}
                    >
                      Large
                    </Text>
                  </Pressable>
                </View>

                {/* Reading Mode: List | Pages */}
                <Text
                  style={[styles.sectionLabel, { color: theme.textSecondary }]}
                >
                  READING MODE
                </Text>
                <View style={styles.modeGrid}>
                  <Pressable
                    onPress={() => onLayoutChange('list')}
                    style={[
                      styles.modeCard,
                      {
                        backgroundColor:
                          readingLayout === 'list'
                            ? theme.accentSoft
                            : theme.surfaceElevated,
                        borderColor:
                          readingLayout === 'list'
                            ? theme.accent
                            : theme.border,
                        borderWidth: readingLayout === 'list' ? 2 : 1,
                      },
                    ]}
                  >
                    <Ionicons
                      name="list-outline"
                      size={22}
                      color={
                        readingLayout === 'list'
                          ? theme.accent
                          : theme.textPrimary
                      }
                    />
                    <Text
                      style={[
                        styles.modeTitle,
                        {
                          color:
                            readingLayout === 'list'
                              ? theme.accent
                              : theme.textPrimary,
                        },
                      ]}
                    >
                      List
                    </Text>
                    <Text
                      style={[
                        styles.modeSubtitle,
                        { color: theme.textSecondary },
                      ]}
                    >
                      Vertical scroll
                    </Text>
                  </Pressable>

                  <Pressable
                    onPress={() => onLayoutChange('pages')}
                    style={[
                      styles.modeCard,
                      {
                        backgroundColor:
                          readingLayout === 'pages'
                            ? theme.accentSoft
                            : theme.surfaceElevated,
                        borderColor:
                          readingLayout === 'pages'
                            ? theme.accent
                            : theme.border,
                        borderWidth: readingLayout === 'pages' ? 2 : 1,
                      },
                    ]}
                  >
                    <Ionicons
                      name="book-outline"
                      size={22}
                      color={
                        readingLayout === 'pages'
                          ? theme.accent
                          : theme.textPrimary
                      }
                    />
                    <Text
                      style={[
                        styles.modeTitle,
                        {
                          color:
                            readingLayout === 'pages'
                              ? theme.accent
                              : theme.textPrimary,
                        },
                      ]}
                    >
                      Pages
                    </Text>
                    <Text
                      style={[
                        styles.modeSubtitle,
                        { color: theme.textSecondary },
                      ]}
                    >
                      RTL Mushaf book
                    </Text>
                  </Pressable>
                </View>

                {/* Keep Screen On */}
                <View
                  style={[
                    styles.switchRow,
                    {
                      backgroundColor: theme.surfaceElevated,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <View style={styles.switchTextWrap}>
                    <Text
                      style={[styles.switchTitle, { color: theme.textPrimary }]}
                    >
                      Keep screen on while reading
                    </Text>
                    <Text
                      style={[
                        styles.switchSubtitle,
                        { color: theme.textSecondary },
                      ]}
                    >
                      Prevents screen from dimming or locking
                    </Text>
                  </View>
                  <Switch
                    value={keepScreenAwake}
                    onValueChange={onKeepScreenAwakeChange}
                    trackColor={{
                      false: theme.border,
                      true: theme.accent,
                    }}
                    thumbColor="#FFFFFF"
                  />
                </View>
              </>
            )}

            {activeTab === 'text' && (
              <>
                {/* Arabic Script: Uthmani | Indo-Pak */}
                <Text
                  style={[styles.sectionLabel, { color: theme.textSecondary }]}
                >
                  ARABIC SCRIPT
                </Text>
                <View
                  style={[
                    styles.segmentedRow,
                    {
                      backgroundColor: theme.surfaceElevated,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Pressable
                    onPress={() => onScriptChange('uthmani')}
                    style={[
                      styles.segmentItem,
                      scriptMode === 'uthmani' && {
                        backgroundColor: theme.accent,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.segmentItemText,
                        {
                          color:
                            scriptMode === 'uthmani'
                              ? '#FFFFFF'
                              : theme.textSecondary,
                        },
                      ]}
                    >
                      Uthmani
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => onScriptChange('indopak')}
                    style={[
                      styles.segmentItem,
                      scriptMode === 'indopak' && {
                        backgroundColor: theme.accent,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.segmentItemText,
                        {
                          color:
                            scriptMode === 'indopak'
                              ? '#FFFFFF'
                              : theme.textSecondary,
                        },
                      ]}
                    >
                      Indo-Pak
                    </Text>
                  </Pressable>
                </View>

                {/* Tajweed Colors Toggle + Color Key */}
                <View
                  style={[
                    styles.switchRow,
                    {
                      backgroundColor: theme.surfaceElevated,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <View style={styles.switchTextWrap}>
                    <Text
                      style={[styles.switchTitle, { color: theme.textPrimary }]}
                    >
                      Tajweed Colors
                    </Text>
                    <Text
                      style={[
                        styles.switchSubtitle,
                        { color: theme.textSecondary },
                      ]}
                    >
                      Color-coded pronunciation rules (Uthmani & Indo-Pak)
                    </Text>
                  </View>
                  <Switch
                    value={tajweedEnabled}
                    onValueChange={onTajweedEnabledChange}
                    trackColor={{
                      false: theme.border,
                      true: theme.accent,
                    }}
                    thumbColor="#FFFFFF"
                  />
                </View>

                {tajweedEnabled && (
                  <View
                    style={[
                      styles.tajweedLegendCard,
                      {
                        backgroundColor: theme.surfaceElevated,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.tajweedLegendTitle,
                        { color: theme.textSecondary },
                      ]}
                    >
                      TAJWEED COLOR KEY
                    </Text>
                    <View style={styles.tajweedLegendGrid}>
                      {[
                        {
                          label: 'Ghunnah / Ikhfa',
                          color: theme.mode === 'dark' ? '#4ADE80' : '#16A34A',
                        },
                        {
                          label: 'Idgham',
                          color: theme.mode === 'dark' ? '#2DD4BF' : '#0D9488',
                        },
                        {
                          label: 'Qalqalah',
                          color: theme.mode === 'dark' ? '#FBBF24' : '#D97706',
                        },
                        {
                          label: 'Madd (2–4)',
                          color: theme.mode === 'dark' ? '#60A5FA' : '#2563EB',
                        },
                        {
                          label: 'Madd (4–6)',
                          color: theme.mode === 'dark' ? '#C084FC' : '#9333EA',
                        },
                        {
                          label: 'Silent / Wasl',
                          color: theme.mode === 'dark' ? '#6B7280' : '#9CA3AF',
                        },
                      ].map((item) => (
                        <View
                          key={item.label}
                          style={[
                            styles.tajweedLegendPill,
                            {
                              backgroundColor: theme.surface,
                              borderColor: theme.border,
                            },
                          ]}
                        >
                          <View
                            style={[
                              styles.tajweedLegendDot,
                              { backgroundColor: item.color },
                            ]}
                          />
                          <Text
                            style={[
                              styles.tajweedLegendLabel,
                              { color: theme.textPrimary },
                            ]}
                          >
                            {item.label}
                          </Text>
                        </View>
                      ))}
                    </View>
                  </View>
                )}

                <Text
                  style={[styles.sectionLabel, { color: theme.textSecondary }]}
                >
                  STUDY AIDS (LIST MODE)
                </Text>

                {/* Transliteration Toggle */}
                <View
                  style={[
                    styles.switchRow,
                    {
                      backgroundColor: theme.surfaceElevated,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <View style={styles.switchTextWrap}>
                    <Text
                      style={[styles.switchTitle, { color: theme.textPrimary }]}
                    >
                      Transliteration
                    </Text>
                    <Text
                      style={[
                        styles.switchSubtitle,
                        { color: theme.textSecondary },
                      ]}
                    >
                      Phonetic pronunciation below Arabic
                    </Text>
                  </View>
                  <Switch
                    value={showTransliteration}
                    onValueChange={onShowTransliterationChange}
                    trackColor={{
                      false: theme.border,
                      true: theme.accent,
                    }}
                    thumbColor="#FFFFFF"
                  />
                </View>

                {/* English Translation Toggle */}
                <View
                  style={[
                    styles.switchRow,
                    {
                      backgroundColor: theme.surfaceElevated,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <View style={styles.switchTextWrap}>
                    <Text
                      style={[styles.switchTitle, { color: theme.textPrimary }]}
                    >
                      Translation (English)
                    </Text>
                    <Text
                      style={[
                        styles.switchSubtitle,
                        { color: theme.textSecondary },
                      ]}
                    >
                      Sahih International
                    </Text>
                  </View>
                  <Switch
                    value={showTranslation}
                    onValueChange={onShowTranslationChange}
                    trackColor={{
                      false: theme.border,
                      true: theme.accent,
                    }}
                    thumbColor="#FFFFFF"
                  />
                </View>
              </>
            )}

            {activeTab === 'audio' && (
              <>
                <Text
                  style={[styles.sectionLabel, { color: theme.textSecondary }]}
                >
                  PLAYBACK SPEED
                </Text>
                <View
                  style={[
                    styles.segmentedRow,
                    {
                      backgroundColor: theme.surfaceElevated,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  {PLAYBACK_SPEEDS.map((speed) => {
                    const active = playbackSpeed === speed;
                    return (
                      <Pressable
                        key={speed}
                        onPress={() => onPlaybackSpeedChange(speed)}
                        style={[
                          styles.segmentItem,
                          active && { backgroundColor: theme.accent },
                        ]}
                      >
                        <Text
                          style={[
                            styles.segmentItemText,
                            { color: active ? '#FFFFFF' : theme.textSecondary },
                          ]}
                        >
                          {speed}x
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Text
                  style={[styles.sectionLabel, { color: theme.textSecondary }]}
                >
                  RECITER
                </Text>

                {RECITERS.map((reciter) => {
                  const selected = reciterId === reciter.id;
                  const isSurahReady = Boolean(surahCachedByReciter[reciter.id]);
                  const isJuzAmmaReady = Boolean(
                    juzAmmaCachedByReciter[reciter.id]
                  );
                  const isFullReady = Boolean(fullCachedByReciter[reciter.id]);
                  const isDownloadingThis =
                    activeDownload?.reciterId === reciter.id;
                  const anotherDownloading =
                    activeDownload !== null && !isDownloadingThis;
                  return (
                    <View
                      key={reciter.id}
                      style={[
                        styles.reciterCard,
                        {
                          backgroundColor: selected
                            ? theme.accentSoft
                            : theme.surfaceElevated,
                          borderColor: selected ? theme.accent : theme.border,
                        },
                      ]}
                    >
                      <Pressable
                        onPress={() => onReciterChange(reciter.id)}
                        disabled={isDownloadingThis}
                        style={styles.reciterTopRow}
                      >
                        <View style={styles.reciterTextWrap}>
                          <Text
                            style={[
                              styles.reciterName,
                              {
                                color: selected
                                  ? theme.accent
                                  : theme.textPrimary,
                              },
                            ]}
                          >
                            {reciter.name}
                            {reciter.arabicName
                              ? `  •  ${reciter.arabicName}`
                              : ''}
                          </Text>
                          <Text
                            style={[
                              styles.reciterStyle,
                              { color: theme.textSecondary },
                            ]}
                          >
                            {reciter.origin}
                          </Text>
                        </View>
                        {selected && (
                          <Ionicons
                            name="checkmark"
                            size={18}
                            color={theme.accent}
                          />
                        )}
                      </Pressable>

                      <View
                        style={[
                          styles.reciterOfflineRow,
                          { borderTopColor: theme.border },
                        ]}
                      >
                        {isDownloadingThis ? (
                          <View style={styles.offlineProgressWrap}>
                            <View style={styles.offlineProgressHeader}>
                              <View style={styles.offlineSpinnerRow}>
                                <ActivityIndicator
                                  size="small"
                                  color={theme.accent}
                                />
                                <Text
                                  style={[
                                    styles.offlineStatusText,
                                    { color: theme.accent },
                                  ]}
                                >
                                  {downloadStatusText || 'Starting download...'}
                                </Text>
                              </View>
                              <Pressable
                                onPress={(e) => {
                                  e?.stopPropagation?.();
                                  handleCancelDownload(
                                    reciter.id,
                                    activeDownload.scope
                                  );
                                }}
                                hitSlop={10}
                                style={[
                                  styles.offlineCancelBtn,
                                  { borderColor: theme.border },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.offlineCancelText,
                                    { color: theme.textPrimary },
                                  ]}
                                >
                                  Cancel
                                </Text>
                              </Pressable>
                            </View>
                            <View
                              style={[
                                styles.offlineProgressTrack,
                                { backgroundColor: theme.border },
                              ]}
                            >
                              <View
                                style={[
                                  styles.offlineProgressFill,
                                  {
                                    backgroundColor: theme.accent,
                                    width: `${downloadProgress.percent}%`,
                                  },
                                ]}
                              />
                            </View>
                          </View>
                        ) : (
                          <View style={styles.offlineDualActions}>
                            {/* 1. Current Surah */}
                            {isSurahReady ? (
                              <View style={styles.offlineActionsRow}>
                                <View style={styles.offlineCachedBadge}>
                                  <Ionicons
                                    name="checkmark-circle"
                                    size={15}
                                    color={theme.accent}
                                  />
                                  <Text
                                    style={[
                                      styles.offlineStatusText,
                                      { color: theme.accent },
                                    ]}
                                  >
                                    {targetSurah.name} Downloaded ✓
                                  </Text>
                                </View>
                                <Pressable
                                  onPress={() => handleDeleteSurah(reciter.id)}
                                  hitSlop={8}
                                  accessibilityLabel={`Remove ${targetSurah.name} offline audio`}
                                  style={styles.offlineDeleteBtn}
                                >
                                  <Ionicons
                                    name="trash-outline"
                                    size={15}
                                    color={theme.textSecondary}
                                  />
                                </Pressable>
                              </View>
                            ) : (
                              <Pressable
                                onPress={() =>
                                  startScopedDownload(reciter.id, 'surah')
                                }
                                disabled={anotherDownloading}
                                style={[
                                  styles.offlineDownloadBtn,
                                  { opacity: anotherDownloading ? 0.45 : 1 },
                                ]}
                              >
                                <Ionicons
                                  name="cloud-download-outline"
                                  size={15}
                                  color={theme.accent}
                                />
                                <Text
                                  style={[
                                    styles.offlineStatusText,
                                    { color: theme.accent },
                                  ]}
                                >
                                  {targetSurah.name}
                                </Text>
                              </Pressable>
                            )}

                            {/* 2. Juz Amma (78–114) */}
                            {isJuzAmmaReady ? (
                              <View style={styles.offlineActionsRow}>
                                <View style={styles.offlineCachedBadge}>
                                  <Ionicons
                                    name="checkmark-circle"
                                    size={15}
                                    color={theme.accent}
                                  />
                                  <Text
                                    style={[
                                      styles.offlineStatusText,
                                      { color: theme.accent },
                                    ]}
                                  >
                                    Juz Amma (78–114) Downloaded ✓
                                  </Text>
                                </View>
                                <Pressable
                                  onPress={() => handleDeleteJuzAmma(reciter.id)}
                                  hitSlop={8}
                                  accessibilityLabel={`Remove Juz Amma offline audio for ${reciter.name}`}
                                  style={styles.offlineDeleteBtn}
                                >
                                  <Ionicons
                                    name="trash-outline"
                                    size={15}
                                    color={theme.textSecondary}
                                  />
                                </Pressable>
                              </View>
                            ) : (
                              <Pressable
                                onPress={() =>
                                  startScopedDownload(reciter.id, 'juz_amma')
                                }
                                disabled={anotherDownloading}
                                style={[
                                  styles.offlineDownloadBtn,
                                  { opacity: anotherDownloading ? 0.45 : 1 },
                                ]}
                              >
                                <Ionicons
                                  name="bookmark-outline"
                                  size={15}
                                  color={theme.textSecondary}
                                />
                                <Text
                                  style={[
                                    styles.offlineStatusText,
                                    { color: theme.textSecondary },
                                  ]}
                                >
                                  Juz Amma (78–114)
                                </Text>
                              </Pressable>
                            )}

                            {/* 3. All 114 Surahs */}
                            {isFullReady ? (
                              <View style={styles.offlineActionsRow}>
                                <View style={styles.offlineCachedBadge}>
                                  <Ionicons
                                    name="checkmark-circle"
                                    size={15}
                                    color={theme.accent}
                                  />
                                  <Text
                                    style={[
                                      styles.offlineStatusText,
                                      { color: theme.accent },
                                    ]}
                                  >
                                    All 114 Surahs Downloaded ✓
                                  </Text>
                                </View>
                                <Pressable
                                  onPress={() => handleDeleteFull(reciter.id)}
                                  hitSlop={8}
                                  accessibilityLabel={`Remove all offline audio for ${reciter.name}`}
                                  style={styles.offlineDeleteBtn}
                                >
                                  <Ionicons
                                    name="trash-outline"
                                    size={15}
                                    color={theme.textSecondary}
                                  />
                                </Pressable>
                              </View>
                            ) : (
                              <Pressable
                                onPress={() =>
                                  startScopedDownload(reciter.id, 'full')
                                }
                                disabled={anotherDownloading}
                                style={[
                                  styles.offlineDownloadBtn,
                                  { opacity: anotherDownloading ? 0.45 : 1 },
                                ]}
                              >
                                <Ionicons
                                  name="albums-outline"
                                  size={15}
                                  color={theme.textSecondary}
                                />
                                <Text
                                  style={[
                                    styles.offlineStatusText,
                                    { color: theme.textSecondary },
                                  ]}
                                >
                                  All 114 Surahs
                                </Text>
                              </Pressable>
                            )}
                          </View>
                        )}
                      </View>
                    </View>
                  );
                })}
              </>
            )}
          </ScrollView>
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
    maxHeight: '82%',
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
    marginBottom: 12,
  },
  sheetTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  tabsContainer: {
    flexDirection: 'row',
    borderRadius: 12,
    borderWidth: 1,
    padding: 3,
    marginBottom: 14,
  },
  tabPill: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 9,
    alignItems: 'center',
  },
  tabPillText: {
    fontSize: 13,
    fontWeight: '700',
  },
  scrollBody: {
    flexGrow: 0,
  },
  scrollContent: {
    paddingBottom: 8,
    gap: 10,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginTop: 6,
  },
  themeGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  themeCard: {
    flex: 1,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 8,
    alignItems: 'center',
    gap: 4,
  },
  themePreviewArabic: {
    fontSize: 18,
    lineHeight: 34,
  },
  themeCardLabel: {
    fontSize: 12,
  },
  segmentedRow: {
    flexDirection: 'row',
    borderRadius: 12,
    borderWidth: 1,
    padding: 3,
  },
  segmentItem: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 9,
    alignItems: 'center',
  },
  segmentItemText: {
    fontSize: 13,
    fontWeight: '700',
  },
  modeGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  modeCard: {
    flex: 1,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 10,
    alignItems: 'center',
    gap: 3,
  },
  modeIcon: {
    fontSize: 20,
  },
  modeTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  modeSubtitle: {
    fontSize: 11,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 12,
  },
  switchTextWrap: {
    flex: 1,
  },
  switchTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  switchSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  audioHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  comingSoonPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  comingSoonText: {
    fontSize: 11,
    fontWeight: '700',
  },
  reciterCard: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
  },
  reciterTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  reciterOfflineRow: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
  },
  offlineActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  offlineCachedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  offlineDownloadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 2,
  },
  offlineDeleteBtn: {
    padding: 4,
  },
  offlineStatusText: {
    fontSize: 12,
    fontWeight: '600',
  },
  offlineDualActions: {
    gap: 6,
  },
  offlineSpinnerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    paddingRight: 8,
  },
  offlineCancelBtn: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  offlineCancelText: {
    fontSize: 12,
    fontWeight: '700',
  },
  offlineProgressWrap: {
    gap: 6,
  },
  offlineProgressHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  offlineProgressTrack: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
  },
  offlineProgressFill: {
    height: '100%',
    borderRadius: 2,
  },
  reciterTextWrap: {
    flex: 1,
    paddingRight: 10,
  },
  reciterName: {
    fontSize: 14,
    fontWeight: '700',
  },
  reciterStyle: {
    fontSize: 12,
    marginTop: 2,
  },
  reciterCheck: {
    fontSize: 16,
    fontWeight: '700',
  },
  tajweedLegendCard: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  tajweedLegendTitle: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.7,
  },
  tajweedLegendGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  tajweedLegendPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  tajweedLegendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  tajweedLegendLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
});
