import Ionicons from '@expo/vector-icons/Ionicons';
import {
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
} from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  FlatList,
  type GestureResponderEvent,
  KeyboardAvoidingView,
  Modal,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';

import { MushafPager } from '@/components/MushafPager';
import { ReaderSettingsSheet } from '@/components/ReaderSettingsSheet';
import { TajweedText } from '@/components/TajweedText';
import {
  getReciterById,
  type PlaybackSpeed,
} from '@/constants/reciters';
import { cleanTranslationText } from '@/utils/cleanTranslation';
import {
  getTranslationAudioUrl,
  getVerseAudioUrl,
  resolveBismillahAudioUrl,
  unlockWebAudio,
} from '@/utils/recitationAudio';
import { getUrduSurahTranslation } from '@/utils/urduTranslation';
import { READER_THEMES } from '@/constants/readerThemes';
import {
  ALL_SURAHS,
  BISMILLAH_INDOPAK,
  BISMILLAH_UTHMANI,
  formatVerseMarker,
  getAllFlatVerses,
  getAllMushafPages,
  getArabicLineHeight,
  getFontFamilyForScript,
  getJuzNumberForVerse,
  getPageNumberForJuz,
  getPageNumberForVerse,
  getScriptTypography,
  getSurahById,
  getVerseText,
} from '@/data/quran';
import {
  DEFAULT_SETTINGS,
  loadBookmarks,
  loadReaderSettings,
  NORMAL_FONT_SIZE,
  saveBookmarks,
  type AudioLanguageMode,
  saveAudioLanguageMode,
  saveFontSize,
  saveKeepScreenAwake,
  saveLastRead,
  savePlaybackSpeed,
  saveReadingLayout,
  saveReciterId,
  saveScriptMode,
  saveShowTranslation,
  saveShowTransliteration,
  saveTajweedEnabled,
  saveThemeMode,
  saveTranslationLanguage,
  type TranslationLanguage,
  upsertRecentSurah,
  ZOOMED_FONT_SIZE,
} from '@/lib/storage';
import type {
  BookmarkItem,
  LastReadPosition,
  MushafPage,
  ReaderThemeMode,
  ReadingLayout,
  RecentSurahItem,
  ScriptMode,
  Verse,
} from '@/types/quran';

const TOP_PULL_THRESHOLD = 48;
const MAX_TOP_RUBBER_STRETCH = 72;

export default function SurahReaderScreen() {
  const router = useRouter();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{
    id?: string;
    verse?: string;
    page?: string;
    mode?: string;
  }>();
  const routeSurahId = Number(params.id ?? '1');
  const [activeSurahId, setActiveSurahId] = useState<number>(routeSurahId);
  const surahId = activeSurahId;

  const initialVerseParam = params.verse ? Number(params.verse) : 1;
  const initialPageParamRaw = params.page ? Number(params.page) : null;
  const initialVerse = activeSurahId === routeSurahId ? initialVerseParam : 1;
  const initialPageParam =
    activeSurahId === routeSurahId ? initialPageParamRaw : null;
  const initialModeParam =
    params.mode === 'pages' ? 'pages' : params.mode === 'list' ? 'list' : null;

  useEffect(() => {
    setActiveSurahId(routeSurahId);
  }, [routeSurahId]);

  const surah = getSurahById(surahId);

  const [scriptMode, setScriptMode] = useState<ScriptMode>(
    DEFAULT_SETTINGS.scriptMode
  );
  const [themeMode, setThemeMode] = useState<ReaderThemeMode>(
    DEFAULT_SETTINGS.themeMode
  );
  const [readingLayout, setReadingLayout] = useState<ReadingLayout>(
    DEFAULT_SETTINGS.readingLayout
  );
  const [fontSize, setFontSize] = useState<number>(DEFAULT_SETTINGS.fontSize);
  const [showTransliteration, setShowTransliteration] = useState<boolean>(
    DEFAULT_SETTINGS.showTransliteration
  );
  const [showTranslation, setShowTranslation] = useState<boolean>(
    DEFAULT_SETTINGS.showTranslation
  );
  const [translationLanguage, setTranslationLanguage] =
    useState<TranslationLanguage>(DEFAULT_SETTINGS.translationLanguage);
  const [urduTranslations, setUrduTranslations] = useState<
    Record<number, string>
  >({});
  const [urduLoading, setUrduLoading] = useState<boolean>(false);
  const [urduError, setUrduError] = useState<boolean>(false);
  const [tajweedEnabled, setTajweedEnabled] = useState<boolean>(
    DEFAULT_SETTINGS.tajweedEnabled
  );
  const [keepScreenAwake, setKeepScreenAwake] = useState<boolean>(
    DEFAULT_SETTINGS.keepScreenAwake
  );
  const [reciterId, setReciterId] = useState<string>(
    DEFAULT_SETTINGS.reciterId
  );
  const [playbackSpeed, setPlaybackSpeed] = useState<PlaybackSpeed>(
    DEFAULT_SETTINGS.playbackSpeed
  );
  const [audioLanguageMode, setAudioLanguageMode] = useState<AudioLanguageMode>(
    DEFAULT_SETTINGS.audioLanguageMode
  );

  // Audio player state
  const [playerVisible, setPlayerVisible] = useState<boolean>(false);
  const [repeatVerse, setRepeatVerse] = useState<boolean>(false);
  const [playingSurahId, setPlayingSurahId] = useState<number>(surahId);
  const [playingVerse, setPlayingVerse] = useState<number>(initialVerse);
  const [playingBismillahForSurah, setPlayingBismillahForSurah] = useState<
    number | null
  >(null);
  const [playbackPhase, setPlaybackPhase] = useState<'arabic' | 'translation'>(
    'arabic'
  );
  const audioRequestIdRef = useRef<number>(0);
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>([]);

  const player = useAudioPlayer(null);
  const status = useAudioPlayerStatus(player);
  const isPlaying = status.playing;
  const isBuffering = playerVisible && status.isBuffering;

  const [activeVerse, setActiveVerse] = useState<number>(initialVerse);
  const [progressPercent, setProgressPercent] = useState<number>(0);
  const [headerSurah, setHeaderSurah] = useState<{
    id: number;
    name: string;
  } | null>(null);
  const [currentPageNum, setCurrentPageNum] = useState<number>(() =>
    initialPageParam && initialPageParam >= 1 && initialPageParam <= 604
      ? initialPageParam
      : getPageNumberForVerse(surahId, initialVerse)
  );
  const [currentJuzNum, setCurrentJuzNum] = useState<number>(() =>
    getJuzNumberForVerse(surahId, initialVerse)
  );
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [surahSwitcherOpen, setSurahSwitcherOpen] = useState(false);
  const [surahSearch, setSurahSearch] = useState('');

  const [jumpModalVisible, setJumpModalVisible] = useState(false);
  const [jumpMode, setJumpMode] = useState<'verse' | 'page' | 'juz'>('verse');
  const [jumpTargetSurahId, setJumpTargetSurahId] = useState<number>(surahId);
  const [jumpInput, setJumpInput] = useState<string>('1');
  const [jumpToPageRequest, setJumpToPageRequest] = useState<{
    pageNumber: number;
    nonce: number;
  } | null>(null);

  const flatListRef = useRef<FlatList<Verse>>(null);
  const progressAnim = useRef(new Animated.Value(0)).current;
  const saveScrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestPositionRef = useRef<LastReadPosition | null>(null);
  const currentVisibleAyaRef = useRef<RecentSurahItem | null>(
    surah
      ? {
          surahId: surah.id,
          surahName: surah.name_simple,
          arabicName: surah.name_arabic,
          lastAya: initialVerse,
          lastPage:
            initialPageParam && initialPageParam >= 1 && initialPageParam <= 604
              ? initialPageParam
              : getPageNumberForVerse(surah.id, initialVerse),
          updatedAt: Date.now(),
        }
      : null
  );
  const hasSavedOnExitRef = useRef<boolean>(false);
  const hasAutoScrolledListRef = useRef<boolean>(false);
  const isJumpingRef = useRef<boolean>(
    initialVerse > 1 || (initialPageParam !== null && initialPageParam > 1)
  );
  const isSurahTransitioningRef = useRef<boolean>(false);
  const listFadeAnim = useRef(new Animated.Value(1)).current;
  const scrollOffsetRef = useRef<number>(0);
  const isAtBottomRef = useRef<boolean>(false);
  const topPullArmedRef = useRef<boolean>(false);
  const bottomPullArmedRef = useRef<boolean>(false);
  const [topPullReady, setTopPullReady] = useState<boolean>(false);
  const [topPullActive, setTopPullActive] = useState<boolean>(false);
  const [bottomPullReady, setBottomPullReady] = useState<boolean>(false);
  const [bottomPullActive, setBottomPullActive] = useState<boolean>(false);
  const topPullReadyRef = useRef<boolean>(false);
  const bottomPullReadyRef = useRef<boolean>(false);
  const topPullAnim = useRef(new Animated.Value(0)).current;
  const topPullRatioAnim = useRef(new Animated.Value(0)).current;
  const bottomPullAnim = useRef(new Animated.Value(0)).current;
  const bottomPullRatioAnim = useRef(new Animated.Value(0)).current;
  const jumpUnlockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const listJumpStepTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const surahRef = useRef(surah);
  surahRef.current = surah;
  const progressPercentRef = useRef<number>(progressPercent);
  progressPercentRef.current = progressPercent;

  const lockJumpFor = useCallback((ms: number) => {
    isJumpingRef.current = true;
    if (jumpUnlockTimerRef.current) {
      clearTimeout(jumpUnlockTimerRef.current);
    }
    jumpUnlockTimerRef.current = setTimeout(() => {
      isJumpingRef.current = false;
      jumpUnlockTimerRef.current = null;
    }, ms);
  }, []);

  const activePlaybackTokenRef = useRef<number>(0);
  const handledFinishForTokenRef = useRef<number>(-1);
  const isAdvancingRef = useRef<boolean>(false);
  const autoAdvanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const repeatVerseRef = useRef<boolean>(repeatVerse);
  repeatVerseRef.current = repeatVerse;
  const reciterIdRef = useRef<string>(reciterId);
  reciterIdRef.current = reciterId;
  const playbackSpeedRef = useRef<PlaybackSpeed>(playbackSpeed);
  playbackSpeedRef.current = playbackSpeed;
  const audioLanguageModeRef = useRef<AudioLanguageMode>(audioLanguageMode);
  audioLanguageModeRef.current = audioLanguageMode;
  const playbackPhaseRef = useRef<'arabic' | 'translation'>('arabic');
  const readingLayoutRef = useRef<ReadingLayout>(readingLayout);
  readingLayoutRef.current = readingLayout;
  const currentPageNumRef = useRef<number>(currentPageNum);
  currentPageNumRef.current = currentPageNum;
  const currentVisiblePageRef = useRef<MushafPage | null>(
    getAllMushafPages().find((p) => p.pageNumber === currentPageNum) ?? null
  );

  useEffect(() => {
    if (readingLayout === 'pages') {
      const matched = getAllMushafPages().find(
        (p) => p.pageNumber === currentPageNum
      );
      if (matched) {
        currentVisiblePageRef.current = matched;
      }
    }
  }, [readingLayout, currentPageNum]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      const [saved, savedBookmarks] = await Promise.all([
        loadReaderSettings(),
        loadBookmarks(),
      ]);
      if (!mounted) return;
      setScriptMode(saved.scriptMode);
      setThemeMode(saved.themeMode);
      setReadingLayout(initialModeParam ?? saved.readingLayout);
      setFontSize(saved.fontSize);
      setShowTransliteration(saved.showTransliteration);
      setShowTranslation(saved.showTranslation);
      setTranslationLanguage(saved.translationLanguage);
      setTajweedEnabled(saved.tajweedEnabled);
      setKeepScreenAwake(saved.keepScreenAwake);
      setReciterId(saved.reciterId);
      setPlaybackSpeed(saved.playbackSpeed);
      setAudioLanguageMode(saved.audioLanguageMode);
      setBookmarks(savedBookmarks);
      setSettingsLoaded(true);
    })();
    return () => {
      mounted = false;
    };
  }, [initialModeParam]);

  useEffect(() => {
    if (!showTranslation || translationLanguage !== 'urdu') {
      return;
    }
    let active = true;
    setUrduTranslations({});
    setUrduError(false);
    setUrduLoading(true);
    getUrduSurahTranslation(surahId)
      .then((map) => {
        if (!active) return;
        if (map && Object.keys(map).length > 0) {
          setUrduTranslations(map);
          setUrduError(false);
        } else {
          setUrduError(true);
        }
      })
      .catch(() => {
        if (active) setUrduError(true);
      })
      .finally(() => {
        if (active) setUrduLoading(false);
      });
    return () => {
      active = false;
    };
  }, [surahId, showTranslation, translationLanguage]);

  useEffect(() => {
    setAudioModeAsync({
      playsInSilentMode: true,
    }).catch(() => {});

    return () => {
      if (autoAdvanceTimerRef.current) {
        clearTimeout(autoAdvanceTimerRef.current);
      }
      if (jumpUnlockTimerRef.current) {
        clearTimeout(jumpUnlockTimerRef.current);
      }
      if (listJumpStepTimerRef.current) {
        clearTimeout(listJumpStepTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (keepScreenAwake || (playerVisible && isPlaying)) {
      activateKeepAwakeAsync('quran-reader').catch(() => {});
    } else {
      deactivateKeepAwake('quran-reader').catch(() => {});
    }
    return () => {
      deactivateKeepAwake('quran-reader').catch(() => {});
    };
  }, [keepScreenAwake, playerVisible, isPlaying]);

  useEffect(() => {
    if (!surah) return;
    const verseToSave =
      initialVerse >= 1 && initialVerse <= surah.verses_count ? initialVerse : 1;
    const initialPercent =
      surah.verses_count > 0 && verseToSave > 1
        ? Math.min(
            100,
            Math.max(0, Math.round((verseToSave / surah.verses_count) * 100))
          )
        : 0;
    const targetPage =
      initialPageParam && initialPageParam >= 1 && initialPageParam <= 604
        ? initialPageParam
        : getPageNumberForVerse(surah.id, verseToSave);
    setActiveVerse(verseToSave);
    setHeaderSurah({ id: surah.id, name: surah.name_simple });
    setCurrentPageNum(targetPage);
    setCurrentJuzNum(getJuzNumberForVerse(surah.id, verseToSave));
    setProgressPercent(initialPercent);
    progressAnim.setValue(initialPercent / 100);
    const initialPos: LastReadPosition = {
      surahId: surah.id,
      verseNumber: verseToSave,
      pageNumber: targetPage,
      surahName: surah.name_simple,
      surahArabic: surah.name_arabic,
      progressPercent: initialPercent,
      updatedAt: Date.now(),
    };
    const initialRecent: RecentSurahItem = {
      surahId: surah.id,
      surahName: surah.name_simple,
      arabicName: surah.name_arabic,
      lastAya: verseToSave,
      lastPage: targetPage,
      updatedAt: Date.now(),
    };
    latestPositionRef.current = initialPos;
    currentVisibleAyaRef.current = initialRecent;
    hasSavedOnExitRef.current = false;
    hasAutoScrolledListRef.current = false;
    saveLastRead(initialPos);

    if (verseToSave > 1 || (initialPageParam !== null && initialPageParam > 1)) {
      lockJumpFor(1000);
    } else {
      isJumpingRef.current = false;
    }
  }, [surah, initialVerse, initialPageParam, progressAnim, lockJumpFor]);

  const flushExitPosition = useCallback(async () => {
    if (saveScrollTimerRef.current) {
      clearTimeout(saveScrollTimerRef.current);
      saveScrollTimerRef.current = null;
    }
    const now = Date.now();
    if (latestPositionRef.current) {
      saveLastRead({
        ...latestPositionRef.current,
        updatedAt: now,
      });
    }
    if (!hasSavedOnExitRef.current && currentVisibleAyaRef.current) {
      hasSavedOnExitRef.current = true;
      await upsertRecentSurah({
        ...currentVisibleAyaRef.current,
        updatedAt: now,
      });
    }
  }, []);

  // Save current visible Aya strictly on back-out / unmount
  useEffect(() => {
    const unsubscribe = (
      navigation as unknown as {
        addListener: (event: string, cb: () => void) => () => void;
      }
    ).addListener('beforeRemove', () => {
      flushExitPosition();
    });
    return () => {
      unsubscribe();
      flushExitPosition();
    };
  }, [navigation, flushExitPosition]);

  const handleBackPress = useCallback(async () => {
    await flushExitPosition();
    router.back();
  }, [flushExitPosition, router]);

  const performListJump = useCallback(
    (targetIndex: number) => {
      if (!surah) return;
      const clampedIndex = Math.min(
        Math.max(targetIndex, 0),
        surah.verses.length - 1
      );
      lockJumpFor(900);
      if (listJumpStepTimerRef.current) {
        clearTimeout(listJumpStepTimerRef.current);
      }
      flatListRef.current?.scrollToOffset({
        offset: clampedIndex * 180,
        animated: false,
      });
      listJumpStepTimerRef.current = setTimeout(() => {
        listJumpStepTimerRef.current = null;
        flatListRef.current?.scrollToIndex({
          index: clampedIndex,
          animated: false,
          viewPosition: 0.08,
        });
        lockJumpFor(600);
      }, 200);
    },
    [surah, lockJumpFor]
  );

  const scrollToInitialListVerse = useCallback(() => {
    if (
      hasAutoScrolledListRef.current ||
      !settingsLoaded ||
      !surah ||
      readingLayout !== 'list' ||
      initialVerse <= 1
    ) {
      return;
    }
    hasAutoScrolledListRef.current = true;
    performListJump(Number(initialVerse) - 1);
  }, [settingsLoaded, surah, readingLayout, initialVerse, performListJump]);

  useEffect(() => {
    scrollToInitialListVerse();
  }, [scrollToInitialListVerse]);

  const handleScriptChange = useCallback((mode: ScriptMode) => {
    setScriptMode(mode);
    saveScriptMode(mode);
  }, []);

  const handleTajweedEnabledChange = useCallback((enabled: boolean) => {
    setTajweedEnabled(enabled);
    saveTajweedEnabled(enabled);
  }, []);

  const handleThemeChange = useCallback((mode: ReaderThemeMode) => {
    setThemeMode(mode);
    saveThemeMode(mode);
  }, []);

  const computePagesSurahProgress = useCallback(
    (targetSurahId: number, pageNumber: number): number => {
      const targetSurah = getSurahById(targetSurahId);
      if (!targetSurah || targetSurah.verses.length === 0) return 0;
      const firstPage = targetSurah.verses[0].page_number || 1;
      const lastPage =
        targetSurah.verses[targetSurah.verses.length - 1].page_number ||
        firstPage;
      const totalPagesInSurah = Math.max(1, lastPage - firstPage + 1);
      const currentPageIndex = Math.min(
        totalPagesInSurah - 1,
        Math.max(0, pageNumber - firstPage)
      );
      return Math.min(
        100,
        Math.max(0, Math.round(((currentPageIndex + 1) / totalPagesInSurah) * 100))
      );
    },
    []
  );

  const handleLayoutChange = useCallback(
    (layout: ReadingLayout) => {
      if (layout === 'pages' && surah) {
        const page = getPageNumberForVerse(surah.id, activeVerse);
        const juz = getJuzNumberForVerse(surah.id, activeVerse);
        setCurrentPageNum(page);
        setCurrentJuzNum(juz);
        const pct = computePagesSurahProgress(surah.id, page);
        setProgressPercent(pct);
        progressAnim.setValue(pct / 100);
      } else if (layout === 'list' && surah) {
        const pct = Math.min(
          100,
          Math.max(0, Math.round((activeVerse / surah.verses_count) * 100))
        );
        setProgressPercent(pct);
        progressAnim.setValue(pct / 100);
      }
      setReadingLayout(layout);
      saveReadingLayout(layout);
    },
    [surah, activeVerse, progressAnim, computePagesSurahProgress]
  );

  const handleZoomChange = useCallback(
    (level: 'normal' | 'large') => {
      const target = level === 'large' ? ZOOMED_FONT_SIZE : NORMAL_FONT_SIZE;
      if (target !== fontSize) {
        setFontSize(target);
        saveFontSize(target);
      }
    },
    [fontSize]
  );

  const handleKeepAwakeChange = useCallback((enabled: boolean) => {
    setKeepScreenAwake(enabled);
    saveKeepScreenAwake(enabled);
  }, []);

  const handleShowTransliterationChange = useCallback((enabled: boolean) => {
    setShowTransliteration(enabled);
    saveShowTransliteration(enabled);
  }, []);

  const handleShowTranslationChange = useCallback((enabled: boolean) => {
    setShowTranslation(enabled);
    saveShowTranslation(enabled);
  }, []);

  const handleTranslationLanguageChange = useCallback(
    (lang: TranslationLanguage) => {
      setTranslationLanguage(lang);
      saveTranslationLanguage(lang);
    },
    []
  );

  const playBismillahPreRoll = useCallback(
    (nextSurahId: number) => {
      const nextSurah = getSurahById(nextSurahId);
      if (!nextSurah) return;

      if (autoAdvanceTimerRef.current) {
        clearTimeout(autoAdvanceTimerRef.current);
        autoAdvanceTimerRef.current = null;
      }

      const requestId = ++activePlaybackTokenRef.current;
      audioRequestIdRef.current = requestId;
      isAdvancingRef.current = true;
      playbackPhaseRef.current = 'arabic';
      setPlaybackPhase('arabic');
      setPlayerVisible(true);
      setPlayingBismillahForSurah(nextSurahId);
      setPlayingSurahId(nextSurahId);
      setPlayingVerse(1);

      // Sync screen, header, progress, and scroll/page to the new Surah's Aya 1
      lockJumpFor(500);
      setActiveSurahId(nextSurahId);
      setHeaderSurah({ id: nextSurah.id, name: nextSurah.name_simple });
      setActiveVerse(1);
      const firstPage = getPageNumberForVerse(nextSurahId, 1);
      setCurrentPageNum(firstPage);
      setCurrentJuzNum(getJuzNumberForVerse(nextSurahId, 1));
      setProgressPercent(0);
      progressAnim.setValue(0);

      if (readingLayoutRef.current === 'list') {
        flatListRef.current?.scrollToOffset({ offset: 0, animated: false });
      } else if (readingLayoutRef.current === 'pages') {
        setJumpToPageRequest({ pageNumber: firstPage, nonce: Date.now() });
      }

      const uri = resolveBismillahAudioUrl(reciterIdRef.current);
      player.pause();
      player.replace({ uri });
      player.setPlaybackRate(playbackSpeedRef.current);
      player.play();
    },
    [lockJumpFor, progressAnim, player]
  );

  const playVerse = useCallback(
    (targetSurahId: number, targetVerseNumber: number, shouldPlay = true) => {
      const targetSurah = getSurahById(targetSurahId);
      if (!targetSurah) return;

      const clampedVerse = Math.max(
        1,
        Math.min(targetSurah.verses_count, targetVerseNumber)
      );

      if (autoAdvanceTimerRef.current) {
        clearTimeout(autoAdvanceTimerRef.current);
        autoAdvanceTimerRef.current = null;
      }

      const requestId = ++activePlaybackTokenRef.current;
      audioRequestIdRef.current = requestId;
      isAdvancingRef.current = shouldPlay;
      playbackPhaseRef.current = 'arabic';
      setPlaybackPhase('arabic');
      setPlayingBismillahForSurah(null);
      setPlayerVisible(true);
      setPlayingSurahId(targetSurahId);
      setPlayingVerse(clampedVerse);

      // Sync active verse highlight, Surah state, & scroll/page
      const switchedSurah = targetSurahId !== surahRef.current?.id;
      if (switchedSurah) {
        lockJumpFor(500);
        setActiveSurahId(targetSurahId);
        setHeaderSurah({
          id: targetSurah.id,
          name: targetSurah.name_simple,
        });
      }
      setActiveVerse(clampedVerse);

      const pct =
        targetSurah.verses_count > 0 && clampedVerse > 1
          ? Math.min(
              100,
              Math.max(
                0,
                Math.round((clampedVerse / targetSurah.verses_count) * 100)
              )
            )
          : 0;
      setProgressPercent(pct);
      progressAnim.setValue(pct / 100);

      const versePage = getPageNumberForVerse(targetSurahId, clampedVerse);
      setCurrentPageNum(versePage);

      if (readingLayoutRef.current === 'list') {
        if (switchedSurah && clampedVerse === 1) {
          flatListRef.current?.scrollToOffset({ offset: 0, animated: false });
        } else {
          setTimeout(() => {
            flatListRef.current?.scrollToIndex({
              index: clampedVerse - 1,
              animated: true,
              viewPosition: 0.2,
            });
          }, switchedSurah ? 80 : 0);
        }
      } else if (readingLayoutRef.current === 'pages') {
        if (versePage !== currentPageNumRef.current) {
          setJumpToPageRequest({ pageNumber: versePage, nonce: Date.now() });
        }
      }

      const uri = getVerseAudioUrl(
        reciterIdRef.current,
        targetSurahId,
        clampedVerse
      );
      player.pause();
      player.replace({ uri });
      player.setPlaybackRate(playbackSpeedRef.current);
      if (shouldPlay) {
        player.play();
      }
    },
    [lockJumpFor, progressAnim, player]
  );

  const playTranslationForVerse = useCallback(
    (
      mode: 'english' | 'urdu',
      targetSurahId: number,
      targetVerseNumber: number
    ) => {
      const requestId = ++activePlaybackTokenRef.current;
      audioRequestIdRef.current = requestId;
      isAdvancingRef.current = true;
      playbackPhaseRef.current = 'translation';
      setPlaybackPhase('translation');

      const uri = getTranslationAudioUrl(
        mode,
        targetSurahId,
        targetVerseNumber
      );
      player.pause();
      player.replace({ uri });
      player.setPlaybackRate(playbackSpeedRef.current);
      player.play();
    },
    [player]
  );

  // Reset advancing guard only once the new track is loaded and actively playing
  useEffect(() => {
    if (status.isLoaded && status.playing) {
      isAdvancingRef.current = false;
    }
  }, [status.isLoaded, status.playing]);

  // Auto-advance (with 120ms breathing pause + optional English/Urdu translation + Surah-to-Surah progression) or repeat
  useEffect(() => {
    if (!status.didJustFinish || !playerVisible || isAdvancingRef.current) {
      return;
    }
    const currentToken = activePlaybackTokenRef.current;
    if (handledFinishForTokenRef.current === currentToken) {
      return;
    }
    handledFinishForTokenRef.current = currentToken;
    isAdvancingRef.current = true;

    if (playingBismillahForSurah !== null) {
      const targetSurahId = playingBismillahForSurah;
      setPlayingBismillahForSurah(null);
      autoAdvanceTimerRef.current = setTimeout(() => {
        autoAdvanceTimerRef.current = null;
        playVerse(targetSurahId, 1, true);
      }, 120);
      return;
    }

    const activeLangMode = audioLanguageModeRef.current;
    if (
      (activeLangMode === 'english' || activeLangMode === 'urdu') &&
      playbackPhaseRef.current === 'arabic'
    ) {
      autoAdvanceTimerRef.current = setTimeout(() => {
        autoAdvanceTimerRef.current = null;
        playTranslationForVerse(activeLangMode, playingSurahId, playingVerse);
      }, 120);
      return;
    }

    if (repeatVerseRef.current) {
      autoAdvanceTimerRef.current = setTimeout(() => {
        autoAdvanceTimerRef.current = null;
        playVerse(playingSurahId, playingVerse, true);
      }, 120);
      return;
    }

    const targetSurah = getSurahById(playingSurahId);
    if (!targetSurah) {
      isAdvancingRef.current = false;
      return;
    }

    if (playingVerse < targetSurah.verses_count) {
      const nextVerse = playingVerse + 1;
      autoAdvanceTimerRef.current = setTimeout(() => {
        autoAdvanceTimerRef.current = null;
        playVerse(playingSurahId, nextVerse, true);
      }, 120);
    } else if (playingSurahId < 114) {
      const nextSurahId = playingSurahId + 1;
      autoAdvanceTimerRef.current = setTimeout(() => {
        autoAdvanceTimerRef.current = null;
        if (nextSurahId !== 1 && nextSurahId !== 9) {
          playBismillahPreRoll(nextSurahId);
        } else {
          playVerse(nextSurahId, 1, true);
        }
      }, 120);
    } else {
      // Finished Surah 114 (An-Nas) -> reset cleanly to idle
      isAdvancingRef.current = false;
      playbackPhaseRef.current = 'arabic';
      setPlaybackPhase('arabic');
      player.pause();
      setPlayerVisible(false);
    }
  }, [
    playerVisible,
    status.didJustFinish,
    playingBismillahForSurah,
    playingSurahId,
    playingVerse,
    player,
    playVerse,
    playBismillahPreRoll,
    playTranslationForVerse,
  ]);

  const handleTogglePlayPause = useCallback(() => {
    unlockWebAudio();
    if (!playerVisible) {
      const startSurahId =
        readingLayout === 'pages' && headerSurah ? headerSurah.id : surahId;
      playVerse(startSurahId, activeVerse, true);
      return;
    }

    if (isPlaying) {
      player.pause();
    } else {
      player.setPlaybackRate(playbackSpeedRef.current);
      player.play();
    }
  }, [
    playerVisible,
    readingLayout,
    headerSurah,
    surahId,
    activeVerse,
    isPlaying,
    player,
    playVerse,
  ]);

  const handleHeaderHeadphonesPress = useCallback(() => {
    unlockWebAudio();
    let targetSurahId = surahId;
    let targetAya = activeVerse;
    let isAtStartOfSurah = false;

    if (readingLayout === 'pages') {
      const page =
        currentVisiblePageRef.current ??
        getAllMushafPages().find(
          (p) => p.pageNumber === currentPageNumRef.current
        ) ??
        null;
      const firstSegment = page?.segments[0];
      const firstVerse = firstSegment?.verses[0];
      targetSurahId = firstSegment?.surahId ?? headerSurah?.id ?? surahId;
      const firstPageOfSurah = getPageNumberForVerse(targetSurahId, 1);
      const currentPage = page?.pageNumber ?? currentPageNumRef.current;
      isAtStartOfSurah = currentPage === firstPageOfSurah;
      targetAya = isAtStartOfSurah
        ? 1
        : (firstVerse?.verse_number ?? activeVerse);
    } else {
      const visible = currentVisibleAyaRef.current;
      const visibleAya =
        visible && visible.surahId === surahId ? visible.lastAya : activeVerse;
      isAtStartOfSurah = scrollOffsetRef.current <= 60 || visibleAya <= 1;
      targetSurahId = surahId;
      targetAya = isAtStartOfSurah ? 1 : visibleAya;
    }

    const shouldPlayBismillah =
      isAtStartOfSurah && targetSurahId !== 1 && targetSurahId !== 9;

    const isAlreadyPlayingThisTarget = shouldPlayBismillah
      ? playerVisible &&
        (playingBismillahForSurah === targetSurahId ||
          (playingBismillahForSurah === null &&
            playingSurahId === targetSurahId &&
            playingVerse === 1))
      : playerVisible &&
        playingBismillahForSurah === null &&
        playingSurahId === targetSurahId &&
        playingVerse === targetAya;

    if (!isAlreadyPlayingThisTarget) {
      if (shouldPlayBismillah) {
        playBismillahPreRoll(targetSurahId);
      } else {
        playVerse(targetSurahId, targetAya, true);
      }
      return;
    }

    if (isPlaying) {
      player.pause();
    } else {
      player.setPlaybackRate(playbackSpeedRef.current);
      player.play();
    }
  }, [
    surahId,
    activeVerse,
    readingLayout,
    headerSurah,
    playerVisible,
    playingBismillahForSurah,
    playingSurahId,
    playingVerse,
    isPlaying,
    player,
    playVerse,
    playBismillahPreRoll,
  ]);

  const handlePrevVerse = useCallback(() => {
    if (playingVerse > 1) {
      playVerse(playingSurahId, playingVerse - 1, true);
    }
  }, [playingSurahId, playingVerse, playVerse]);

  const handleNextVerse = useCallback(() => {
    const targetSurah = getSurahById(playingSurahId);
    if (targetSurah && playingVerse < targetSurah.verses_count) {
      playVerse(playingSurahId, playingVerse + 1, true);
    }
  }, [playingSurahId, playingVerse, playVerse]);

  const bookmarkedIds = useMemo(
    () => new Set(bookmarks.map((b) => b.id)),
    [bookmarks]
  );

  const handleToggleVerseBookmark = useCallback(
    (verse: Verse) => {
      if (!surah) return;
      const id = `verse:${surah.id}:${verse.verse_number}`;
      setBookmarks((prev) => {
        const exists = prev.some((b) => b.id === id);
        const next = exists
          ? prev.filter((b) => b.id !== id)
          : [
              {
                id,
                type: 'verse' as const,
                surahId: surah.id,
                surahName: surah.name_simple,
                surahArabic: surah.name_arabic,
                verseNumber: verse.verse_number,
                pageNumber: verse.page_number,
                juzNumber: verse.juz_number,
                snippet: verse.text_uthmani.slice(0, 65),
                createdAt: Date.now(),
              },
              ...prev,
            ];
        saveBookmarks(next);
        return next;
      });
    },
    [surah]
  );

  const handleTogglePageBookmark = useCallback(() => {
    const activeSurahObj =
      (headerSurah ? getSurahById(headerSurah.id) : surah) ?? surah;
    if (!activeSurahObj) return;
    const id = `page:${currentPageNum}`;
    setBookmarks((prev) => {
      const exists = prev.some((b) => b.id === id);
      const next = exists
        ? prev.filter((b) => b.id !== id)
        : [
            {
              id,
              type: 'page' as const,
              surahId: activeSurahObj.id,
              surahName: activeSurahObj.name_simple,
              surahArabic: activeSurahObj.name_arabic,
              pageNumber: currentPageNum,
              juzNumber: currentJuzNum,
              snippet: `Juz ${currentJuzNum} • Surah ${activeSurahObj.name_simple}`,
              createdAt: Date.now(),
            },
            ...prev,
          ];
      saveBookmarks(next);
      return next;
    });
  }, [headerSurah, surah, currentPageNum, currentJuzNum]);

  const handlePlaySpecificVerse = useCallback(
    (verseNumber: number) => {
      if (!surah) return;
      unlockWebAudio();
      if (
        playerVisible &&
        playingSurahId === surah.id &&
        playingVerse === verseNumber
      ) {
        if (isPlaying) {
          player.pause();
        } else {
          player.setPlaybackRate(playbackSpeedRef.current);
          player.play();
        }
        return;
      }
      playVerse(surah.id, verseNumber, true);
    },
    [
      surah,
      playerVisible,
      playingSurahId,
      playingVerse,
      isPlaying,
      player,
      playVerse,
    ]
  );

  const handleDismissPlayer = useCallback(() => {
    if (autoAdvanceTimerRef.current) {
      clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    const nextToken = activePlaybackTokenRef.current + 1;
    activePlaybackTokenRef.current = nextToken;
    audioRequestIdRef.current = nextToken;
    isAdvancingRef.current = false;
    playbackPhaseRef.current = 'arabic';
    setPlaybackPhase('arabic');
    setPlayingBismillahForSurah(null);
    player.pause();
    setPlayerVisible(false);
  }, [player]);

  const handleReciterChange = useCallback(
    (id: string) => {
      setReciterId(id);
      reciterIdRef.current = id;
      saveReciterId(id);
      if (playerVisible) {
        playVerse(playingSurahId, playingVerse, isPlaying);
      }
    },
    [playerVisible, playingSurahId, playingVerse, isPlaying, playVerse]
  );

  const handlePlaybackSpeedChange = useCallback(
    (speed: PlaybackSpeed) => {
      setPlaybackSpeed(speed);
      playbackSpeedRef.current = speed;
      savePlaybackSpeed(speed);
      if (playerVisible) {
        player.setPlaybackRate(speed);
      }
    },
    [playerVisible, player]
  );

  const handleAudioLanguageModeChange = useCallback(
    (mode: AudioLanguageMode) => {
      setAudioLanguageMode(mode);
      audioLanguageModeRef.current = mode;
      saveAudioLanguageMode(mode);
      if (
        playerVisible &&
        mode === 'arabic' &&
        playbackPhaseRef.current === 'translation'
      ) {
        playVerse(playingSurahId, playingVerse, isPlaying);
      }
    },
    [playerVisible, playingSurahId, playingVerse, isPlaying, playVerse]
  );

  const handleMushafPageChange = useCallback(
    (page: MushafPage) => {
      if (isJumpingRef.current) return;
      currentVisiblePageRef.current = page;
      setCurrentPageNum(page.pageNumber);
      setCurrentJuzNum(page.juzNumber);
      setHeaderSurah({
        id: page.primarySurahId,
        name: page.primarySurahName,
      });
      const pct = computePagesSurahProgress(page.primarySurahId, page.pageNumber);
      setProgressPercent(pct);
      progressAnim.setValue(pct / 100);

      const firstSegment = page.segments[0];
      const firstVerse = firstSegment?.verses[0];
      if (firstSegment && firstVerse) {
        setActiveVerse(firstVerse.verse_number);
        const nextPos: LastReadPosition = {
          surahId: firstSegment.surahId,
          verseNumber: firstVerse.verse_number,
          pageNumber: page.pageNumber,
          surahName: firstSegment.surahNameSimple,
          surahArabic: firstSegment.surahNameArabic,
          progressPercent: pct,
          updatedAt: Date.now(),
        };
        const nextRecent: RecentSurahItem = {
          surahId: firstSegment.surahId,
          surahName: firstSegment.surahNameSimple,
          arabicName: firstSegment.surahNameArabic,
          lastAya: firstVerse.verse_number,
          lastPage: page.pageNumber,
          updatedAt: Date.now(),
        };
        latestPositionRef.current = nextPos;
        currentVisibleAyaRef.current = nextRecent;
        if (saveScrollTimerRef.current) {
          clearTimeout(saveScrollTimerRef.current);
        }
        saveScrollTimerRef.current = setTimeout(() => {
          saveLastRead(nextPos);
        }, 400);
      }
    },
    [progressAnim, computePagesSurahProgress]
  );

  const resetTopPull = useCallback(() => {
    topPullReadyRef.current = false;
    setTopPullReady(false);
    setTopPullActive(false);
    Animated.parallel([
      Animated.spring(topPullAnim, {
        toValue: 0,
        damping: 18,
        stiffness: 180,
        useNativeDriver: false,
      }),
      Animated.spring(topPullRatioAnim, {
        toValue: 0,
        damping: 18,
        stiffness: 180,
        useNativeDriver: false,
      }),
    ]).start();
  }, [topPullAnim, topPullRatioAnim]);

  const resetBottomPull = useCallback(() => {
    bottomPullReadyRef.current = false;
    setBottomPullReady(false);
    setBottomPullActive(false);
    Animated.parallel([
      Animated.spring(bottomPullAnim, {
        toValue: 0,
        damping: 18,
        stiffness: 180,
        useNativeDriver: false,
      }),
      Animated.spring(bottomPullRatioAnim, {
        toValue: 0,
        damping: 18,
        stiffness: 180,
        useNativeDriver: false,
      }),
    ]).start();
  }, [bottomPullAnim, bottomPullRatioAnim]);

  const switchSurahInList = useCallback(
    (targetSurahId: number) => {
      if (
        targetSurahId < 1 ||
        targetSurahId > 114 ||
        isSurahTransitioningRef.current
      ) {
        return;
      }
      isSurahTransitioningRef.current = true;
      resetTopPull();
      resetBottomPull();
      lockJumpFor(500);
      Haptics.selectionAsync().catch(() => {});

      Animated.timing(listFadeAnim, {
        toValue: 0.25,
        duration: 75,
        useNativeDriver: true,
      }).start(() => {
        const nextSurah = getSurahById(targetSurahId);
        if (nextSurah) {
          currentVisibleAyaRef.current = {
            surahId: nextSurah.id,
            surahName: nextSurah.name_simple,
            arabicName: nextSurah.name_arabic,
            lastAya: 1,
            lastPage: getPageNumberForVerse(nextSurah.id, 1),
            updatedAt: Date.now(),
          };
        }
        setActiveSurahId(targetSurahId);
        scrollOffsetRef.current = 0;
        isAtBottomRef.current = false;
        flatListRef.current?.scrollToOffset({ offset: 0, animated: false });
        Animated.timing(listFadeAnim, {
          toValue: 1,
          duration: 75,
          useNativeDriver: true,
        }).start(() => {
          isSurahTransitioningRef.current = false;
        });
      });
    },
    [resetTopPull, resetBottomPull, lockJumpFor, listFadeAnim]
  );

  const advanceToNextSurah = useCallback(() => {
    if (!surah || surah.id >= 114) return;
    switchSurahInList(surah.id + 1);
  }, [surah, switchSurahInList]);

  const regressToPrevSurah = useCallback(() => {
    if (!surah || surah.id <= 1) return;
    switchSurahInList(surah.id - 1);
  }, [surah, switchSurahInList]);

  const updateTopPull = useCallback(
    (dy: number) => {
      const clampedDist = Math.max(0, dy);
      const visualStretch = Math.min(
        MAX_TOP_RUBBER_STRETCH,
        clampedDist * 0.45
      );
      const ratio = Math.min(1, clampedDist / TOP_PULL_THRESHOLD);
      const isReady = clampedDist >= TOP_PULL_THRESHOLD;

      topPullAnim.setValue(visualStretch);
      topPullRatioAnim.setValue(ratio);
      setTopPullActive(clampedDist > 2);
      if (isReady !== topPullReadyRef.current) {
        topPullReadyRef.current = isReady;
        setTopPullReady(isReady);
        if (isReady) {
          Haptics.selectionAsync().catch(() => {});
        }
      }
    },
    [topPullAnim, topPullRatioAnim]
  );

  const updateBottomPull = useCallback(
    (dy: number) => {
      const clampedDist = Math.max(0, dy);
      const visualStretch = Math.min(
        MAX_TOP_RUBBER_STRETCH,
        clampedDist * 0.45
      );
      const ratio = Math.min(1, clampedDist / TOP_PULL_THRESHOLD);
      const isReady = clampedDist >= TOP_PULL_THRESHOLD;

      bottomPullAnim.setValue(visualStretch);
      bottomPullRatioAnim.setValue(ratio);
      setBottomPullActive(clampedDist > 2);
      if (isReady !== bottomPullReadyRef.current) {
        bottomPullReadyRef.current = isReady;
        setBottomPullReady(isReady);
        if (isReady) {
          Haptics.selectionAsync().catch(() => {});
        }
      }
    },
    [bottomPullAnim, bottomPullRatioAnim]
  );

  const listNativeGesture = useMemo(() => Gesture.Native(), []);

  const topPullGesture = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetY(12)
        .failOffsetY(-5)
        .simultaneousWithExternalGesture(listNativeGesture)
        .runOnJS(true)
        .onStart(() => {
          const current = surahRef.current;
          topPullArmedRef.current =
            scrollOffsetRef.current <= 2 &&
            Boolean(current && current.id > 1) &&
            !isSurahTransitioningRef.current;
        })
        .onUpdate((e) => {
          if (!topPullArmedRef.current || scrollOffsetRef.current > 2) return;
          updateTopPull(e.translationY);
        })
        .onEnd(() => {
          if (topPullArmedRef.current && topPullReadyRef.current) {
            regressToPrevSurah();
          } else {
            resetTopPull();
          }
          topPullArmedRef.current = false;
        })
        .onFinalize(() => {
          topPullArmedRef.current = false;
        }),
    [listNativeGesture, updateTopPull, regressToPrevSurah, resetTopPull]
  );

  const bottomPullGesture = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetY(-12)
        .failOffsetY(5)
        .simultaneousWithExternalGesture(listNativeGesture)
        .runOnJS(true)
        .onStart(() => {
          const current = surahRef.current;
          bottomPullArmedRef.current =
            isAtBottomRef.current &&
            Boolean(current && current.id < 114) &&
            !isSurahTransitioningRef.current;
        })
        .onUpdate((e) => {
          if (!bottomPullArmedRef.current || !isAtBottomRef.current) return;
          updateBottomPull(-e.translationY);
        })
        .onEnd(() => {
          if (bottomPullArmedRef.current && bottomPullReadyRef.current) {
            advanceToNextSurah();
          } else {
            resetBottomPull();
          }
          bottomPullArmedRef.current = false;
        })
        .onFinalize(() => {
          bottomPullArmedRef.current = false;
        }),
    [listNativeGesture, updateBottomPull, advanceToNextSurah, resetBottomPull]
  );

  const listBoundaryGesture = useMemo(
    () => Gesture.Simultaneous(topPullGesture, bottomPullGesture),
    [topPullGesture, bottomPullGesture]
  );

  const handleListScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, contentSize, layoutMeasurement } =
        event.nativeEvent;
      scrollOffsetRef.current = contentOffset.y;
      isAtBottomRef.current =
        contentOffset.y + layoutMeasurement.height >= contentSize.height - 6;

      if (surahRef.current && surahRef.current.id < 114) {
        const bottomOverscroll = Math.max(
          0,
          contentOffset.y + layoutMeasurement.height - contentSize.height
        );
        if (bottomOverscroll > 0) {
          updateBottomPull(bottomOverscroll);
        }
      }
    },
    [updateBottomPull]
  );

  const handleSelectVerse = useCallback(
    (verseNumber: number) => {
      if (!surah) return;
      const pct =
        surah.verses_count > 0
          ? Math.min(
              100,
              Math.max(0, Math.round((verseNumber / surah.verses_count) * 100))
            )
          : 100;
      const pageNum = getPageNumberForVerse(surah.id, verseNumber);
      setActiveVerse(verseNumber);
      setCurrentPageNum(pageNum);
      setProgressPercent(pct);
      progressAnim.setValue(pct / 100);
      const nextPos: LastReadPosition = {
        surahId: surah.id,
        verseNumber,
        pageNumber: pageNum,
        surahName: surah.name_simple,
        surahArabic: surah.name_arabic,
        progressPercent: pct,
        updatedAt: Date.now(),
      };
      const nextRecent: RecentSurahItem = {
        surahId: surah.id,
        surahName: surah.name_simple,
        arabicName: surah.name_arabic,
        lastAya: verseNumber,
        lastPage: pageNum,
        updatedAt: Date.now(),
      };
      latestPositionRef.current = nextPos;
      currentVisibleAyaRef.current = nextRecent;
      saveLastRead(nextPos);
    },
    [surah, progressAnim]
  );

  const listViewabilityConfig = useRef({
    itemVisiblePercentThreshold: 25,
  }).current;

  const handleListViewableItemsChanged = useRef(
    ({
      viewableItems,
    }: {
      viewableItems: Array<{ isViewable: boolean; item: Verse | null }>;
    }) => {
      if (isJumpingRef.current || isSurahTransitioningRef.current) return;
      const currentSurah = surahRef.current;
      if (!currentSurah) return;

      const visibleVerses = viewableItems
        .filter((v): v is { isViewable: true; item: Verse } =>
          Boolean(v.isViewable && v.item)
        )
        .sort((a, b) => a.item.verse_number - b.item.verse_number);
      const visibleVerse = visibleVerses[0]?.item;
      if (!visibleVerse) return;

      const vNum = visibleVerse.verse_number;
      const pNum = visibleVerse.page_number || 1;
      const pct =
        currentSurah.verses_count > 0
          ? Math.min(
              100,
              Math.max(0, Math.round((vNum / currentSurah.verses_count) * 100))
            )
          : 100;

      setActiveVerse((prev) => (prev === vNum ? prev : vNum));
      setCurrentPageNum((prev) => (prev === pNum ? prev : pNum));
      progressAnim.setValue(pct / 100);
      setProgressPercent((prev) => (prev === pct ? prev : pct));

      const nextPos: LastReadPosition = {
        surahId: currentSurah.id,
        verseNumber: vNum,
        pageNumber: pNum,
        surahName: currentSurah.name_simple,
        surahArabic: currentSurah.name_arabic,
        progressPercent: pct,
        updatedAt: Date.now(),
      };
      const nextRecent: RecentSurahItem = {
        surahId: currentSurah.id,
        surahName: currentSurah.name_simple,
        arabicName: currentSurah.name_arabic,
        lastAya: vNum,
        lastPage: pNum,
        updatedAt: Date.now(),
      };
      latestPositionRef.current = nextPos;
      currentVisibleAyaRef.current = nextRecent;

      if (saveScrollTimerRef.current) {
        clearTimeout(saveScrollTimerRef.current);
      }
      saveScrollTimerRef.current = setTimeout(() => {
        saveLastRead(nextPos);
      }, 500);
    }
  ).current;

  const openJumpModal = useCallback(
    (
      initialMode: 'verse' | 'page' | 'juz',
      targetSurah: number,
      initialVerseNum: number
    ) => {
      setJumpMode(initialMode);
      setJumpTargetSurahId(targetSurah);
      setJumpInput(
        initialMode === 'page'
          ? String(currentPageNum)
          : initialMode === 'juz'
            ? String(currentJuzNum)
            : String(initialVerseNum)
      );
      setJumpModalVisible(true);
    },
    [currentPageNum, currentJuzNum]
  );

  const handleJumpSubmit = useCallback(() => {
    const parsed = parseInt(jumpInput.trim(), 10);
    if (!Number.isFinite(parsed) || parsed < 1) return;

    if (jumpMode === 'page') {
      const clampedPage = Math.max(1, Math.min(604, parsed));
      setJumpModalVisible(false);
      setCurrentPageNum(clampedPage);
      if (readingLayout !== 'pages') {
        setReadingLayout('pages');
        saveReadingLayout('pages');
      }
      setJumpToPageRequest({ pageNumber: clampedPage, nonce: Date.now() });
      return;
    }

    if (jumpMode === 'juz') {
      const clampedJuz = Math.max(1, Math.min(30, parsed));
      const targetPage = getPageNumberForJuz(clampedJuz);
      setJumpModalVisible(false);
      setCurrentJuzNum(clampedJuz);
      setCurrentPageNum(targetPage);
      if (readingLayout !== 'pages') {
        setReadingLayout('pages');
        saveReadingLayout('pages');
      }
      setJumpToPageRequest({ pageNumber: targetPage, nonce: Date.now() });
      return;
    }

    const targetSurah = getSurahById(jumpTargetSurahId) ?? surah;
    if (!targetSurah) return;
    const clampedVerse = Math.max(
      1,
      Math.min(targetSurah.verses_count, parsed)
    );
    setJumpModalVisible(false);

    if (readingLayout === 'pages') {
      const pageNum = getPageNumberForVerse(targetSurah.id, clampedVerse);
      setCurrentPageNum(pageNum);
      setJumpToPageRequest({ pageNumber: pageNum, nonce: Date.now() });
    } else if (targetSurah.id === surah?.id) {
      handleSelectVerse(clampedVerse);
      performListJump(clampedVerse - 1);
    } else {
      router.replace({
        pathname: '/surah/[id]',
        params: { id: String(targetSurah.id), verse: String(clampedVerse) },
      });
    }
  }, [
    jumpInput,
    jumpMode,
    jumpTargetSurahId,
    surah,
    readingLayout,
    handleSelectVerse,
    performListJump,
    router,
  ]);

  const filteredSurahs = useMemo(() => {
    const q = surahSearch.trim().toLowerCase();
    if (!q) return ALL_SURAHS;
    return ALL_SURAHS.filter(
      (s) =>
        String(s.id) === q ||
        s.name_simple.toLowerCase().includes(q) ||
        s.translated_name.toLowerCase().includes(q) ||
        s.name_arabic.includes(q)
    );
  }, [surahSearch]);

  const theme = READER_THEMES[themeMode];
  const activeFontFamily = getFontFamilyForScript(scriptMode);
  const isZoomedIn = fontSize >= ZOOMED_FONT_SIZE;
  const { fontSize: listFontSize, lineHeight: arabicLineHeight } =
    getScriptTypography(scriptMode, isZoomedIn, 'list');
  const bottomBreathingRoom = Math.max(insets.bottom + 32, 48);

  if (!surah) {
    return (
      <SafeAreaView
        style={[styles.safeArea, { backgroundColor: theme.background }]}
      >
        <View style={styles.notFound}>
          <Text style={[styles.notFoundText, { color: theme.textPrimary }]}>
            Surah not found.
          </Text>
          <Pressable
            onPress={() => router.back()}
            style={[styles.backPill, { backgroundColor: theme.accent }]}
          >
            <Text style={styles.backPillText}>Go Back</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const showBismillah = surah.id !== 1 && surah.id !== 9 && surah.bismillah_pre;
  const bismillahText =
    scriptMode === 'uthmani' ? BISMILLAH_UTHMANI : BISMILLAH_INDOPAK;
  const arabicInkPopStyle =
    theme.mode !== 'dark'
      ? {
          textShadowColor: theme.arabicInkShadow,
          textShadowOffset: { width: 0, height: 0.5 },
          textShadowRadius: 0.5,
        }
      : undefined;

  const renderBismillahHeader = () => (
    <View
      style={[
        styles.surahBanner,
        {
          backgroundColor: theme.surface,
          borderBottomColor: theme.border,
        },
      ]}
    >
      <Text
        style={[
          styles.bannerArabic,
          arabicInkPopStyle,
          { color: theme.arabicInk, fontFamily: 'UthmaniHafs' },
        ]}
      >
        سورة {surah.name_arabic}
      </Text>
      <Text style={[styles.bannerMeta, { color: theme.textSecondary }]}>
        {surah.name_simple} • {surah.translated_name} • {surah.verses_count}{' '}
        Verses
      </Text>

      {showBismillah && (
        <View style={styles.bismillahContainer}>
          {tajweedEnabled ? (
            <TajweedText
              surahId={1}
              verseNumber={1}
              scriptMode={scriptMode}
              fallbackText={bismillahText}
              isDark={theme.mode === 'dark'}
              selectable={false}
              style={[
                styles.bismillahText,
                arabicInkPopStyle,
                {
                  color: theme.arabicInk,
                  fontFamily: activeFontFamily,
                  fontSize: Math.max(listFontSize - 2, 22),
                  lineHeight: getArabicLineHeight(
                    scriptMode,
                    Math.max(listFontSize - 2, 22)
                  ),
                },
              ]}
            />
          ) : (
            <Text
              style={[
                styles.bismillahText,
                arabicInkPopStyle,
                {
                  color: theme.arabicInk,
                  fontFamily: activeFontFamily,
                  fontSize: Math.max(listFontSize - 2, 22),
                  lineHeight: getArabicLineHeight(
                    scriptMode,
                    Math.max(listFontSize - 2, 22)
                  ),
                },
              ]}
            >
              {bismillahText}
            </Text>
          )}
        </View>
      )}
    </View>
  );

  const renderListHeader = () => {
    const prevSurah = surah.id > 1 ? getSurahById(surah.id - 1) : null;
    const topArrowRotate = topPullRatioAnim.interpolate({
      inputRange: [0, 1],
      outputRange: ['0deg', '180deg'],
    });
    const topBarWidth = topPullRatioAnim.interpolate({
      inputRange: [0, 1],
      outputRange: ['0%', '100%'],
    });

    return (
      <View>
        {prevSurah && (
          <Animated.View
            style={[
              styles.boundaryWrap,
              { paddingTop: Animated.add(12, topPullAnim) },
            ]}
          >
            <Pressable
              onPress={regressToPrevSurah}
              style={({ pressed }) => [
                styles.boundaryCard,
                {
                  backgroundColor: topPullReady
                    ? theme.accentSoft
                    : theme.surfaceElevated,
                  borderColor: topPullReady ? theme.accent : theme.border,
                  opacity: pressed ? 0.78 : 1,
                },
              ]}
            >
              <View style={styles.boundaryTextRow}>
                <Animated.View
                  style={{ transform: [{ rotate: topArrowRotate }] }}
                >
                  <Ionicons
                    name="arrow-down"
                    size={16}
                    color={topPullReady ? theme.accent : theme.textSecondary}
                  />
                </Animated.View>
                <View style={styles.boundaryLeft}>
                  <Text
                    style={[
                      styles.boundaryActionText,
                      { color: topPullReady ? theme.accent : theme.textSecondary },
                    ]}
                  >
                    {topPullReady
                      ? `Release to open ${prevSurah.id}. ${prevSurah.name_simple}`
                      : topPullActive
                        ? `Keep pulling for ${prevSurah.id}. ${prevSurah.name_simple}...`
                        : `Pull down for ${prevSurah.id}. ${prevSurah.name_simple}`}
                  </Text>
                  <Text
                    style={[
                      styles.boundaryTitle,
                      { color: theme.textPrimary },
                    ]}
                  >
                    Previous: {prevSurah.id}. {prevSurah.name_simple}
                  </Text>
                </View>
                <Text
                  style={[
                    styles.boundaryArabic,
                    { color: theme.arabicInk, fontFamily: 'UthmaniHafs' },
                  ]}
                >
                  {prevSurah.name_arabic}
                </Text>
              </View>
              <View
                style={[
                  styles.boundaryProgressTrack,
                  { backgroundColor: theme.border },
                ]}
              >
                <Animated.View
                  style={[
                    styles.boundaryProgressFill,
                    {
                      backgroundColor: theme.accent,
                      width: topBarWidth,
                    },
                  ]}
                />
              </View>
            </Pressable>
          </Animated.View>
        )}

        {renderBismillahHeader()}
      </View>
    );
  };

  const renderListFooter = () => {
    if (surah.id < 114) {
      const nextSurah = getSurahById(surah.id + 1);
      if (!nextSurah) return null;
      const bottomArrowRotate = bottomPullRatioAnim.interpolate({
        inputRange: [0, 1],
        outputRange: ['0deg', '180deg'],
      });
      const bottomBarWidth = bottomPullRatioAnim.interpolate({
        inputRange: [0, 1],
        outputRange: ['0%', '100%'],
      });

      return (
        <Animated.View
          style={[
            styles.boundaryWrap,
            { paddingBottom: Animated.add(14, bottomPullAnim) },
          ]}
        >
          <Pressable
            onPress={advanceToNextSurah}
            style={({ pressed }) => [
              styles.boundaryCard,
              {
                backgroundColor: bottomPullReady
                  ? theme.accentSoft
                  : theme.surfaceElevated,
                borderColor: bottomPullReady ? theme.accent : theme.border,
                opacity: pressed ? 0.8 : 1,
              },
            ]}
          >
            <View style={styles.boundaryTextRow}>
              <Animated.View
                style={{ transform: [{ rotate: bottomArrowRotate }] }}
              >
                <Ionicons
                  name="arrow-up"
                  size={16}
                  color={bottomPullReady ? theme.accent : theme.textSecondary}
                />
              </Animated.View>
              <View style={styles.boundaryLeft}>
                <Text
                  style={[
                    styles.boundaryActionText,
                    {
                      color: bottomPullReady
                        ? theme.accent
                        : theme.textSecondary,
                    },
                  ]}
                >
                  {bottomPullReady
                    ? `Release to open ${nextSurah.id}. ${nextSurah.name_simple}`
                    : bottomPullActive
                      ? `Keep pulling for ${nextSurah.id}. ${nextSurah.name_simple}...`
                      : `Next Surah → ${nextSurah.id}. ${nextSurah.name_simple}`}
                </Text>
                <Text
                  style={[styles.nextSurahSub, { color: theme.textSecondary }]}
                >
                  {nextSurah.translated_name} • {nextSurah.verses_count} verses
                </Text>
              </View>
              <Text
                style={[
                  styles.boundaryArabic,
                  { color: theme.arabicInk, fontFamily: 'UthmaniHafs' },
                ]}
              >
                {nextSurah.name_arabic}
              </Text>
            </View>
            <View
              style={[
                styles.boundaryProgressTrack,
                { backgroundColor: theme.border },
              ]}
            >
              <Animated.View
                style={[
                  styles.boundaryProgressFill,
                  {
                    backgroundColor: theme.accent,
                    width: bottomBarWidth,
                  },
                ]}
              />
            </View>
          </Pressable>
        </Animated.View>
      );
    }

    return (
      <View style={styles.boundaryWrap}>
        <View
          style={[
            styles.boundaryCard,
            {
              backgroundColor: theme.surfaceElevated,
              borderColor: theme.border,
              alignItems: 'center',
            },
          ]}
        >
          <Text style={[styles.boundaryActionText, { color: theme.accent }]}>
            END OF AL-QUR’AN
          </Text>
          <Text style={[styles.boundaryTitle, { color: theme.textSecondary }]}>
            May Allah accept your recitation.
          </Text>
        </View>
      </View>
    );
  };

  const renderVerseItem = ({ item }: { item: Verse }) => {
    const isActive = item.verse_number === activeVerse;
    const isActiveRecitation =
      playerVisible &&
      playingBismillahForSurah === null &&
      surah.id === playingSurahId &&
      item.verse_number === playingVerse;
    const isThisVersePlaying = isActiveRecitation && isPlaying;
    const activeRecitationBg =
      theme.mode === 'dark'
        ? 'rgba(52, 211, 153, 0.16)'
        : 'rgba(16, 185, 129, 0.12)';
    const activeRecitationBorder =
      theme.mode === 'dark' ? '#34D399' : '#10B981';
    const isBookmarked = bookmarkedIds.has(
      `verse:${surah.id}:${item.verse_number}`
    );
    const verseText = getVerseText(item, scriptMode);
    const marker = formatVerseMarker(item.verse_number);

    return (
      <Pressable
        onPress={() => handleSelectVerse(item.verse_number)}
        style={[
          styles.verseRow,
          {
            backgroundColor: isActiveRecitation
              ? activeRecitationBg
              : theme.surface,
            borderBottomColor: isActiveRecitation
              ? activeRecitationBorder
              : theme.border,
          },
          isActiveRecitation && {
            borderWidth: 1.5,
            borderColor: activeRecitationBorder,
            borderRadius: 12,
            marginHorizontal: 8,
            marginVertical: 2,
          },
        ]}
      >
        {isActive && (
          <View
            style={[
              styles.activeVerseEdgeBar,
              { backgroundColor: theme.activeBarColor },
            ]}
          />
        )}

        <View style={styles.verseHeaderRow}>
          <Pressable
            onPress={() =>
              openJumpModal('verse', surah.id, item.verse_number)
            }
            hitSlop={8}
            style={[
              styles.verseNumberPill,
              {
                backgroundColor: isActive
                  ? theme.accentSoft
                  : theme.surfaceElevated,
              },
            ]}
          >
            <Text
              style={[
                styles.verseNumberPillText,
                { color: isActive ? theme.accent : theme.textSecondary },
              ]}
            >
              Aya {item.verse_key}
            </Text>
          </Pressable>

          <View style={styles.verseRowActions}>
            <Pressable
              onPress={() => handlePlaySpecificVerse(item.verse_number)}
              hitSlop={8}
              accessibilityLabel={`Play verse ${item.verse_key}`}
              style={[
                styles.verseActionBtn,
                {
                  backgroundColor: isThisVersePlaying
                    ? theme.accentSoft
                    : 'transparent',
                },
              ]}
            >
              <Ionicons
                name={isThisVersePlaying ? 'pause' : 'play-outline'}
                size={17}
                color={
                  isThisVersePlaying ? theme.accent : theme.textSecondary
                }
                style={!isThisVersePlaying ? styles.mutedIcon : undefined}
              />
            </Pressable>

            <Pressable
              onPress={() => handleToggleVerseBookmark(item)}
              hitSlop={8}
              accessibilityLabel={`Bookmark verse ${item.verse_key}`}
              style={[
                styles.verseActionBtn,
                {
                  backgroundColor: isBookmarked
                    ? theme.accentSoft
                    : 'transparent',
                },
              ]}
            >
              <Ionicons
                name={isBookmarked ? 'bookmark' : 'bookmark-outline'}
                size={17}
                color={isBookmarked ? theme.accent : theme.textSecondary}
                style={!isBookmarked ? styles.mutedIcon : undefined}
              />
            </Pressable>
          </View>
        </View>

        {tajweedEnabled ? (
          <TajweedText
            surahId={surah.id}
            verseNumber={item.verse_number}
            scriptMode={scriptMode}
            fallbackText={verseText}
            isDark={theme.mode === 'dark'}
            style={[
              styles.arabicVerseText,
              arabicInkPopStyle,
              {
                color: theme.arabicInk,
                opacity: 1,
                fontFamily: activeFontFamily,
                fontSize: listFontSize,
                lineHeight: arabicLineHeight,
              },
            ]}
            trailing={
              <>
                {' '}
                <Text
                  style={[styles.verseEndMarker, { color: theme.markerColor }]}
                >
                  {marker}
                </Text>
              </>
            }
          />
        ) : (
          <Text
            selectable
            style={[
              styles.arabicVerseText,
              arabicInkPopStyle,
              {
                color: theme.arabicInk,
                opacity: 1,
                fontFamily: activeFontFamily,
                fontSize: listFontSize,
                lineHeight: arabicLineHeight,
              },
            ]}
          >
            {verseText}{' '}
            <Text style={[styles.verseEndMarker, { color: theme.markerColor }]}>
              {marker}
            </Text>
          </Text>
        )}

        {(showTransliteration && Boolean(item.transliteration)) ||
        (showTranslation &&
          (translationLanguage === 'urdu' || Boolean(item.translation_en))) ? (
          <View
            style={[
              styles.studyAidGroup,
              {
                backgroundColor: theme.studyBlockBg,
                borderLeftColor: theme.studyGuideBar,
              },
            ]}
          >
            {showTransliteration && Boolean(item.transliteration) && (
              <Text
                selectable
                style={[
                  styles.transliterationText,
                  { color: theme.transliterationColor },
                ]}
              >
                {item.transliteration}
              </Text>
            )}

            {showTransliteration &&
              Boolean(item.transliteration) &&
              showTranslation && (
                <View
                  style={[
                    styles.studyDivider,
                    { backgroundColor: theme.studyDivider },
                  ]}
                />
              )}

            {showTranslation &&
              translationLanguage === 'english' &&
              Boolean(item.translation_en) && (
                <Text
                  selectable
                  style={[
                    styles.translationText,
                    { color: theme.translationColor },
                  ]}
                >
                  {cleanTranslationText(item.translation_en)}
                </Text>
              )}

            {showTranslation &&
              translationLanguage === 'urdu' &&
              (urduLoading ? (
                <View style={styles.urduLoadingRow}>
                  <ActivityIndicator size="small" color={theme.accent} />
                  <Text
                    style={[
                      styles.urduStatusText,
                      { color: theme.textSecondary },
                    ]}
                  >
                    Loading Urdu translation...
                  </Text>
                </View>
              ) : urduTranslations[item.verse_number] ? (
                <Text
                  selectable
                  style={[
                    styles.urduTranslationText,
                    { color: theme.translationColor },
                  ]}
                >
                  {urduTranslations[item.verse_number]}
                </Text>
              ) : urduError ? (
                <Text
                  style={[
                    styles.urduStatusText,
                    { color: theme.textSecondary },
                  ]}
                >
                  Unable to load Urdu translation — check connection
                </Text>
              ) : null)}
          </View>
        ) : null}
      </Pressable>
    );
  };

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: theme.background }]}
      edges={['top', 'left', 'right']}
    >
      <StatusBar style={theme.statusBarStyle} />

      {/* Minimalist Top Header */}
      <View
        style={[
          styles.topBar,
          { backgroundColor: theme.surface, borderBottomColor: theme.border },
        ]}
      >
        <Pressable
          onPress={handleBackPress}
          hitSlop={10}
          accessibilityLabel="Go back"
          style={[
            styles.headerIconButton,
            {
              backgroundColor: theme.surfaceElevated,
              borderColor: theme.border,
            },
          ]}
        >
          <Ionicons name="arrow-back" size={20} color={theme.textPrimary} />
        </Pressable>

        <View style={styles.topTitleContainer}>
          <Pressable
            onPress={() => {
              setSurahSearch('');
              setSurahSwitcherOpen(true);
            }}
            hitSlop={6}
          >
            <Text
              numberOfLines={1}
              style={[styles.topTitleEn, { color: theme.textPrimary }]}
            >
              {readingLayout === 'pages' && headerSurah
                ? `${headerSurah.id}. ${headerSurah.name}`
                : `${surah.id}. ${surah.name_simple}`}{' '}
              ▾
            </Text>
          </Pressable>

          {readingLayout === 'pages' ? (
            <View style={styles.headerPagesSubRow}>
              <Pressable
                onPress={() => openJumpModal('page', surah.id, activeVerse)}
                hitSlop={6}
              >
                <Text
                  style={[styles.topProgressText, { color: theme.textSecondary }]}
                >
                  Juz {currentJuzNum} | Page {currentPageNum} ⌄
                </Text>
              </Pressable>

              <Pressable
                onPress={handleTogglePageBookmark}
                hitSlop={8}
                accessibilityLabel={`Bookmark page ${currentPageNum}`}
                style={styles.headerPageBookmarkBtn}
              >
                <Ionicons
                  name={
                    bookmarkedIds.has(`page:${currentPageNum}`)
                      ? 'bookmark'
                      : 'bookmark-outline'
                  }
                  size={13}
                  color={
                    bookmarkedIds.has(`page:${currentPageNum}`)
                      ? theme.accent
                      : theme.textSecondary
                  }
                />
              </Pressable>
            </View>
          ) : (
            <Text
              style={[styles.topProgressText, { color: theme.textSecondary }]}
            >
              {progressPercent}% read
            </Text>
          )}
        </View>

        <View style={styles.topRightActions}>
          <Pressable
            onPress={handleHeaderHeadphonesPress}
            hitSlop={8}
            accessibilityLabel="Play Quran audio"
            style={[
              styles.headerIconButton,
              {
                backgroundColor: playerVisible
                  ? theme.accentSoft
                  : theme.surfaceElevated,
                borderColor: playerVisible ? theme.accent : theme.border,
              },
            ]}
          >
            <Ionicons
              name={
                playerVisible && isPlaying
                  ? 'volume-high-outline'
                  : 'headset-outline'
              }
              size={20}
              color={playerVisible ? theme.accent : theme.textPrimary}
            />
          </Pressable>

          <Pressable
            onPress={() => setSettingsOpen(true)}
            hitSlop={8}
            accessibilityLabel="Reader settings"
            style={[
              styles.headerIconButton,
              {
                backgroundColor: theme.surfaceElevated,
                borderColor: theme.border,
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

      {/* Sleek Pinned Reading Progress Bar */}
      <View
        style={[
          styles.progressBarTrack,
          { backgroundColor: theme.surfaceElevated },
        ]}
      >
        <Animated.View
          style={[
            styles.progressBarFill,
            {
              backgroundColor: theme.accent,
              width: progressAnim.interpolate({
                inputRange: [0, 1],
                outputRange: ['0%', '100%'],
              }),
            },
          ]}
        />
      </View>

      {/* Reader Content */}
      <View
        style={[styles.readerContentArea, { backgroundColor: theme.surface }]}
      >
        {!settingsLoaded ? null : readingLayout === 'list' ? (
          <GestureDetector gesture={listBoundaryGesture}>
            <Animated.View
              style={[styles.readerContentArea, { opacity: listFadeAnim }]}
            >
              <GestureDetector gesture={listNativeGesture}>
                <FlatList
                  ref={flatListRef}
                  data={surah.verses}
                  extraData={{
                    playingSurahId,
                    playingVerse,
                    playerVisible,
                    playingBismillahForSurah,
                    isPlaying,
                    activeVerse,
                    tajweedEnabled,
                    scriptMode,
                    translationLanguage,
                    urduTranslations,
                    urduLoading,
                    urduError,
                  }}
                  keyExtractor={(item) => item.verse_key}
                  renderItem={renderVerseItem}
                  ListHeaderComponent={renderListHeader}
                  ListFooterComponent={renderListFooter}
                  contentContainerStyle={[
                    styles.listContent,
                    {
                      paddingBottom: playerVisible ? 20 : bottomBreathingRoom,
                    },
                  ]}
                  initialNumToRender={20}
                  maxToRenderPerBatch={20}
                  windowSize={11}
                  showsVerticalScrollIndicator={false}
                  onLayout={scrollToInitialListVerse}
                  viewabilityConfig={listViewabilityConfig}
                  onViewableItemsChanged={handleListViewableItemsChanged}
                  onScroll={handleListScroll}
                  scrollEventThrottle={16}
                  onScrollToIndexFailed={(info) => {
                    lockJumpFor(800);
                    flatListRef.current?.scrollToOffset({
                      offset: Math.max(info.averageItemLength, 180) * info.index,
                      animated: false,
                    });
                    setTimeout(() => {
                      flatListRef.current?.scrollToIndex({
                        index: info.index,
                        animated: false,
                        viewPosition: 0.08,
                      });
                      lockJumpFor(600);
                    }, 150);
                  }}
                />
              </GestureDetector>
            </Animated.View>
          </GestureDetector>
        ) : (
          <MushafPager
            initialPageNumber={currentPageNum}
            jumpToPageRequest={jumpToPageRequest}
            scriptMode={scriptMode}
            tajweedEnabled={tajweedEnabled}
            theme={theme}
            fontSize={fontSize}
            activePlayingSurahId={
              playerVisible && playingBismillahForSurah === null
                ? playingSurahId
                : null
            }
            activePlayingVerseNumber={
              playerVisible && playingBismillahForSurah === null
                ? playingVerse
                : null
            }
            onPageChange={handleMushafPageChange}
            onPressAyaPill={(sId, vNum) => openJumpModal('page', sId, vNum)}
          />
        )}
      </View>

      {/* Non-Obscuring Docked Bottom Mini-Player */}
      {playerVisible && (
        <View
          style={[
            styles.miniPlayer,
            {
              backgroundColor: theme.surface,
              borderTopColor: theme.border,
              paddingBottom: insets.bottom,
            },
          ]}
        >
          <View style={styles.miniPlayerInner}>
            <View style={styles.miniPlayerLeft}>
              <Pressable
                onPress={handleTogglePlayPause}
                hitSlop={8}
                accessibilityLabel={isPlaying ? 'Pause' : 'Play'}
                style={[
                  styles.miniPlayBtn,
                  { backgroundColor: theme.accent },
                ]}
              >
                {isBuffering ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Ionicons
                    name={isPlaying ? 'pause' : 'play'}
                    size={18}
                    color="#FFFFFF"
                  />
                )}
              </Pressable>

              <View style={styles.miniPlayerInfo}>
                <Text
                  numberOfLines={1}
                  style={[styles.miniPlayerVerse, { color: theme.textPrimary }]}
                >
                  {(getSurahById(playingSurahId) ?? surah).name_simple}{' '}
                  {playingBismillahForSurah !== null
                    ? '• Bismillah'
                    : playbackPhase === 'translation'
                      ? `${playingSurahId}:${playingVerse} • ${
                          audioLanguageMode === 'urdu' ? 'Urdu' : 'English'
                        }`
                      : `${playingSurahId}:${playingVerse}`}
                </Text>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.miniPlayerReciter,
                    { color: theme.textSecondary },
                  ]}
                >
                  {playbackPhase === 'translation'
                    ? audioLanguageMode === 'urdu'
                      ? 'Urdu • Shamshad Ali Khan'
                      : 'Ibrahim Walk • Sahih International'
                    : getReciterById(reciterId).name}
                </Text>
              </View>
            </View>

            <View style={styles.miniPlayerControls}>
              <Pressable
                onPress={() => setRepeatVerse((prev) => !prev)}
                hitSlop={6}
                accessibilityLabel="Repeat verse"
                style={[
                  styles.miniControlBtn,
                  {
                    backgroundColor: repeatVerse
                      ? theme.accentSoft
                      : theme.surfaceElevated,
                    borderColor: repeatVerse ? theme.accent : theme.border,
                    borderWidth: 1,
                  },
                ]}
              >
                <Ionicons
                  name="repeat"
                  size={17}
                  color={repeatVerse ? theme.accent : theme.textSecondary}
                  style={!repeatVerse ? styles.mutedIcon : undefined}
                />
              </Pressable>

              <Pressable
                onPress={handlePrevVerse}
                disabled={playingVerse <= 1}
                hitSlop={6}
                accessibilityLabel="Previous verse"
                style={[
                  styles.miniControlBtn,
                  {
                    backgroundColor: theme.surfaceElevated,
                    borderColor: theme.border,
                    borderWidth: 1,
                    opacity: playingVerse <= 1 ? 0.4 : 1,
                  },
                ]}
              >
                <Ionicons
                  name="play-skip-back"
                  size={16}
                  color={theme.textPrimary}
                  style={styles.mutedIcon}
                />
              </Pressable>

              <Pressable
                onPress={handleNextVerse}
                disabled={
                  playingVerse >=
                  (getSurahById(playingSurahId) ?? surah).verses_count
                }
                hitSlop={6}
                accessibilityLabel="Next verse"
                style={[
                  styles.miniControlBtn,
                  {
                    backgroundColor: theme.surfaceElevated,
                    borderColor: theme.border,
                    borderWidth: 1,
                    opacity:
                      playingVerse >=
                      (getSurahById(playingSurahId) ?? surah).verses_count
                        ? 0.4
                        : 1,
                  },
                ]}
              >
                <Ionicons
                  name="play-skip-forward"
                  size={16}
                  color={theme.textPrimary}
                  style={styles.mutedIcon}
                />
              </Pressable>

              <Pressable
                onPress={handleDismissPlayer}
                hitSlop={6}
                accessibilityLabel="Close audio player"
                style={[
                  styles.miniControlBtn,
                  {
                    backgroundColor: theme.surfaceElevated,
                    borderColor: theme.border,
                    borderWidth: 1,
                  },
                ]}
              >
                <Ionicons
                  name="close"
                  size={18}
                  color={theme.textSecondary}
                  style={styles.mutedIcon}
                />
              </Pressable>
            </View>
          </View>
        </View>
      )}

      {/* Muslim Pro-Style Settings Bottom Sheet Modal */}
      <ReaderSettingsSheet
        visible={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        theme={theme}
        themeMode={themeMode}
        onThemeChange={handleThemeChange}
        fontSize={fontSize}
        onZoomChange={handleZoomChange}
        readingLayout={readingLayout}
        onLayoutChange={handleLayoutChange}
        keepScreenAwake={keepScreenAwake}
        onKeepScreenAwakeChange={handleKeepAwakeChange}
        scriptMode={scriptMode}
        onScriptChange={handleScriptChange}
        showTransliteration={showTransliteration}
        onShowTransliterationChange={handleShowTransliterationChange}
        showTranslation={showTranslation}
        onShowTranslationChange={handleShowTranslationChange}
        translationLanguage={translationLanguage}
        onTranslationLanguageChange={handleTranslationLanguageChange}
        tajweedEnabled={tajweedEnabled}
        onTajweedEnabledChange={handleTajweedEnabledChange}
        reciterId={reciterId}
        onReciterChange={handleReciterChange}
        playbackSpeed={playbackSpeed}
        onPlaybackSpeedChange={handlePlaybackSpeedChange}
        audioLanguageMode={audioLanguageMode}
        onAudioLanguageModeChange={handleAudioLanguageModeChange}
      />

      {/* Quick Surah Switcher Modal */}
      <Modal
        visible={surahSwitcherOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setSurahSwitcherOpen(false)}
      >
        <View style={styles.switcherOverlay}>
          <Pressable
            style={styles.switcherBackdrop}
            onPress={() => setSurahSwitcherOpen(false)}
          />
          <View
            style={[
              styles.switcherSheet,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
                paddingBottom: Math.max(insets.bottom + 12, 20),
              },
            ]}
          >
            <View style={styles.switcherHeader}>
              <Text
                style={[styles.switcherTitle, { color: theme.textPrimary }]}
              >
                Select Surah
              </Text>
              <Pressable
                onPress={() => setSurahSwitcherOpen(false)}
                hitSlop={10}
              >
                <Ionicons name="close" size={20} color={theme.textSecondary} />
              </Pressable>
            </View>

            <TextInput
              value={surahSearch}
              onChangeText={setSurahSearch}
              placeholder="Search Surah by name or number..."
              placeholderTextColor={theme.textSecondary}
              style={[
                styles.switcherSearch,
                {
                  color: theme.textPrimary,
                  backgroundColor: theme.surfaceElevated,
                  borderColor: theme.border,
                },
              ]}
            />

            <FlatList
              data={filteredSurahs}
              keyExtractor={(item) => String(item.id)}
              showsVerticalScrollIndicator={false}
              renderItem={({ item }) => (
                <Pressable
                  onPress={() => {
                    setSurahSwitcherOpen(false);
                    if (readingLayout === 'pages') {
                      const pageNum = getPageNumberForVerse(item.id, 1);
                      setCurrentPageNum(pageNum);
                      setJumpToPageRequest({
                        pageNumber: pageNum,
                        nonce: Date.now(),
                      });
                    } else {
                      switchSurahInList(item.id);
                    }
                  }}
                  style={[
                    styles.switcherRow,
                    { borderBottomColor: theme.border },
                  ]}
                >
                  <Text
                    style={[
                      styles.switcherRowEn,
                      { color: theme.textPrimary },
                    ]}
                  >
                    {item.id}. {item.name_simple}
                  </Text>
                  <Text
                    style={[
                      styles.switcherRowAr,
                      { color: theme.textPrimary, fontFamily: 'UthmaniHafs' },
                    ]}
                  >
                    {item.name_arabic}
                  </Text>
                </Pressable>
              )}
            />
          </View>
        </View>
      </Modal>

      {/* Jump to Verse / Page / Juz Modal */}
      <Modal
        visible={jumpModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setJumpModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}
        >
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
              Jump to{' '}
              {jumpMode === 'verse'
                ? 'Verse'
                : jumpMode === 'page'
                  ? 'Page'
                  : 'Juz'}
            </Text>

            <View
              style={[
                styles.modalSegmented,
                {
                  backgroundColor: theme.surfaceElevated,
                  borderColor: theme.border,
                },
              ]}
            >
              <Pressable
                onPress={() => {
                  setJumpMode('verse');
                  setJumpInput(String(activeVerse));
                }}
                style={[
                  styles.modalSegBtn,
                  jumpMode === 'verse' && { backgroundColor: theme.accent },
                ]}
              >
                <Text
                  style={[
                    styles.modalSegText,
                    {
                      color:
                        jumpMode === 'verse' ? '#FFFFFF' : theme.textSecondary,
                    },
                  ]}
                >
                  Verse
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setJumpMode('page');
                  setJumpInput(String(currentPageNum));
                }}
                style={[
                  styles.modalSegBtn,
                  jumpMode === 'page' && { backgroundColor: theme.accent },
                ]}
              >
                <Text
                  style={[
                    styles.modalSegText,
                    {
                      color:
                        jumpMode === 'page' ? '#FFFFFF' : theme.textSecondary,
                    },
                  ]}
                >
                  Page
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setJumpMode('juz');
                  setJumpInput(String(currentJuzNum));
                }}
                style={[
                  styles.modalSegBtn,
                  jumpMode === 'juz' && { backgroundColor: theme.accent },
                ]}
              >
                <Text
                  style={[
                    styles.modalSegText,
                    {
                      color:
                        jumpMode === 'juz' ? '#FFFFFF' : theme.textSecondary,
                    },
                  ]}
                >
                  Juz
                </Text>
              </Pressable>
            </View>

            <Text style={[styles.modalSubtitle, { color: theme.textSecondary }]}>
              {jumpMode === 'verse'
                ? `Enter verse number (1 – ${
                    (getSurahById(jumpTargetSurahId) ?? surah).verses_count
                  })`
                : jumpMode === 'page'
                  ? 'Enter Mushaf page (1 – 604)'
                  : 'Enter Juz number (1 – 30)'}
            </Text>

            <TextInput
              value={jumpInput}
              onChangeText={setJumpInput}
              keyboardType="number-pad"
              autoFocus
              selectTextOnFocus
              onSubmitEditing={handleJumpSubmit}
              style={[
                styles.modalInput,
                {
                  color: theme.textPrimary,
                  backgroundColor: theme.surfaceElevated,
                  borderColor: theme.border,
                },
              ]}
            />

            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setJumpModalVisible(false)}
                style={[
                  styles.modalButton,
                  { backgroundColor: theme.surfaceElevated },
                ]}
              >
                <Text
                  style={[
                    styles.modalButtonText,
                    { color: theme.textSecondary },
                  ]}
                >
                  Cancel
                </Text>
              </Pressable>
              <Pressable
                onPress={handleJumpSubmit}
                style={[styles.modalButton, { backgroundColor: theme.accent }]}
              >
                <Text style={[styles.modalButtonText, { color: '#FFFFFF' }]}>
                  Go
                </Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 10,
  },
  topTitleContainer: {
    flex: 1,
  },
  topTitleEn: {
    fontSize: 16,
    fontWeight: '700',
  },
  topProgressText: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 1,
  },
  headerPagesSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 1,
  },
  headerPageBookmarkBtn: {
    paddingHorizontal: 2,
    paddingVertical: 1,
  },
  topRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerIconButton: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mutedIcon: {
    opacity: 0.7,
  },
  miniPlayer: {
    borderTopWidth: 1,
  },
  miniPlayerInner: {
    height: 58,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  miniPlayerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  miniPlayBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniPlayBtnIcon: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  miniPlayerInfo: {
    flex: 1,
  },
  miniPlayerVerse: {
    fontSize: 13,
    fontWeight: '700',
  },
  miniPlayerReciter: {
    fontSize: 11,
    marginTop: 1,
  },
  miniPlayerControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  miniControlBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniControlText: {
    fontSize: 13,
    fontWeight: '700',
  },
  progressBarTrack: {
    height: 3,
    width: '100%',
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
  },
  readerContentArea: {
    flex: 1,
  },
  listContent: {
    flexGrow: 1,
  },
  surahBanner: {
    paddingVertical: 18,
    paddingHorizontal: 20,
    borderBottomWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
  },
  bannerArabic: {
    fontSize: 30,
    lineHeight: 60,
    letterSpacing: 0,
    includeFontPadding: true,
    writingDirection: 'rtl',
    textAlign: 'center',
  },
  bannerMeta: {
    fontSize: 12,
    marginTop: 2,
  },
  bismillahContainer: {
    paddingTop: 14,
    paddingBottom: 2,
    alignItems: 'center',
  },
  bismillahText: {
    writingDirection: 'rtl',
    textAlign: 'center',
    letterSpacing: 0,
    includeFontPadding: true,
  },
  verseRow: {
    paddingHorizontal: 20,
    paddingVertical: 20,
    borderBottomWidth: StyleSheet.hairlineWidth,
    position: 'relative',
  },
  activeVerseEdgeBar: {
    position: 'absolute',
    right: 4,
    top: 14,
    bottom: 14,
    width: 3,
    borderRadius: 2,
  },
  verseHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  verseNumberPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  verseNumberPillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  verseRowActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  verseActionBtn: {
    width: 30,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  verseActionIcon: {
    fontSize: 13,
    fontWeight: '700',
  },
  verseActionBookmark: {
    fontSize: 17,
    lineHeight: 20,
  },
  arabicVerseText: {
    writingDirection: 'rtl',
    textAlign: 'right',
    letterSpacing: 0,
    includeFontPadding: true,
  },
  verseEndMarker: {
    fontFamily: 'UthmaniHafs',
    letterSpacing: 0,
    includeFontPadding: true,
    textAlign: 'center',
  },
  studyAidGroup: {
    marginTop: 14,
    padding: 14,
    borderRadius: 12,
    borderLeftWidth: 2.5,
  },
  transliterationText: {
    fontSize: 14.5,
    lineHeight: 22,
    fontStyle: 'italic',
    fontWeight: '500',
    opacity: 0.85,
  },
  studyDivider: {
    height: 1,
    marginVertical: 10,
  },
  translationText: {
    fontSize: 16,
    lineHeight: 26,
    letterSpacing: 0.15,
    maxWidth: 540,
    opacity: 0.85,
  },
  urduTranslationText: {
    fontSize: 18,
    lineHeight: 34,
    writingDirection: 'rtl',
    textAlign: 'right',
    opacity: 0.9,
  },
  urduLoadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
    paddingVertical: 4,
  },
  urduStatusText: {
    fontSize: 13,
    fontWeight: '500',
  },
  prevPillWrap: {
    paddingHorizontal: 16,
    paddingTop: 12,
    alignItems: 'center',
  },
  prevPill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  prevPillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  boundaryTextRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  boundaryProgressTrack: {
    height: 3,
    borderRadius: 2,
    overflow: 'hidden',
    marginTop: 4,
  },
  boundaryProgressFill: {
    height: '100%',
    borderRadius: 2,
  },
  boundaryWrap: {
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  nextSurahCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 16,
    gap: 12,
  },
  nextSurahSub: {
    fontSize: 12,
    marginTop: 2,
  },
  boundaryCard: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 14,
    gap: 4,
  },
  boundaryLeft: {
    flex: 1,
  },
  boundaryActionText: {
    fontSize: 14,
    fontWeight: '700',
  },
  boundaryTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  boundaryArabic: {
    fontSize: 22,
    lineHeight: 38,
    writingDirection: 'rtl',
  },
  switcherOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  switcherBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.42)',
  },
  switcherSheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: 1,
    paddingHorizontal: 18,
    paddingTop: 16,
    height: '72%',
  },
  switcherHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  switcherTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  switcherClose: {
    fontSize: 16,
    fontWeight: '700',
  },
  switcherSearch: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    marginBottom: 10,
  },
  switcherRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  switcherRowEn: {
    fontSize: 15,
    fontWeight: '600',
  },
  switcherRowAr: {
    fontSize: 20,
    lineHeight: 36,
    writingDirection: 'rtl',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  modalCard: {
    width: '100%',
    maxWidth: 320,
    borderRadius: 16,
    borderWidth: 1,
    padding: 20,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 12,
  },
  modalSegmented: {
    flexDirection: 'row',
    borderRadius: 10,
    borderWidth: 1,
    padding: 2,
    marginBottom: 12,
  },
  modalSegBtn: {
    flex: 1,
    paddingVertical: 6,
    borderRadius: 8,
    alignItems: 'center',
  },
  modalSegText: {
    fontSize: 13,
    fontWeight: '700',
  },
  modalSubtitle: {
    fontSize: 13,
    marginBottom: 10,
  },
  modalInput: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
    marginBottom: 16,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
  modalButton: {
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 10,
  },
  modalButtonText: {
    fontSize: 14,
    fontWeight: '700',
  },
  notFound: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
  },
  notFoundText: {
    fontSize: 18,
    fontWeight: '600',
  },
  backPill: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 10,
  },
  backPillText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
});
