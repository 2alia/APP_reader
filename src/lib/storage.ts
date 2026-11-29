import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  DEFAULT_RECITER_ID,
  PLAYBACK_SPEEDS,
  type PlaybackSpeed,
  RECITERS,
} from '@/constants/reciters';
import type {
  BookmarkItem,
  LastReadPosition,
  ReaderThemeMode,
  ReadingLayout,
  RecentSurahItem,
  ScriptMode,
} from '@/types/quran';

const KEYS = {
  SCRIPT_MODE: '@quran_reader/script_mode',
  THEME_MODE: '@quran_reader/theme_mode',
  READING_LAYOUT: '@quran_reader/reading_layout',
  FONT_SIZE: '@quran_reader/font_size',
  SHOW_TRANSLITERATION: '@quran_reader/show_transliteration',
  SHOW_TRANSLATION: '@quran_reader/show_translation',
  TRANSLATION_LANGUAGE: '@quran_reader/translation_language',
  TAJWEED_ENABLED: '@quran_reader/tajweed_enabled',
  KEEP_SCREEN_AWAKE: '@quran_reader/keep_screen_awake',
  RECITER_ID: '@quran_reader/reciter_id',
  PLAYBACK_SPEED: '@quran_reader/playback_speed',
  PLAY_ENGLISH_TRANSLATION: '@quran_reader/play_english_translation',
  AUDIO_LANGUAGE_MODE: '@quran_reader/audio_language_mode',
  LAST_READ: '@quran_reader/last_read',
  RECENTS: '@quran_reader/recents',
  BOOKMARKS: '@quran_bookmarks',
} as const;

export type AudioLanguageMode = 'arabic' | 'english' | 'urdu';
export type TranslationLanguage = 'english' | 'urdu' | 'both';

export const NORMAL_FONT_SIZE = 34;
export const ZOOMED_FONT_SIZE = 42;
export const DEFAULT_FONT_SIZE = NORMAL_FONT_SIZE;

export interface ReaderSettings {
  scriptMode: ScriptMode;
  themeMode: ReaderThemeMode;
  readingLayout: ReadingLayout;
  fontSize: number;
  showTransliteration: boolean;
  showTranslation: boolean;
  translationLanguage: TranslationLanguage;
  tajweedEnabled: boolean;
  keepScreenAwake: boolean;
  reciterId: string;
  playbackSpeed: PlaybackSpeed;
  audioLanguageMode: AudioLanguageMode;
}

export const DEFAULT_SETTINGS: ReaderSettings = {
  scriptMode: 'uthmani',
  themeMode: 'light',
  readingLayout: 'list',
  fontSize: DEFAULT_FONT_SIZE,
  showTransliteration: false,
  showTranslation: false,
  translationLanguage: 'english',
  tajweedEnabled: false,
  keepScreenAwake: true,
  reciterId: DEFAULT_RECITER_ID,
  playbackSpeed: 1,
  audioLanguageMode: 'arabic',
};

export async function loadReaderSettings(): Promise<ReaderSettings> {
  try {
    const pairs = await AsyncStorage.multiGet([
      KEYS.SCRIPT_MODE,
      KEYS.THEME_MODE,
      KEYS.READING_LAYOUT,
      KEYS.FONT_SIZE,
      KEYS.SHOW_TRANSLITERATION,
      KEYS.SHOW_TRANSLATION,
      KEYS.TRANSLATION_LANGUAGE,
      KEYS.TAJWEED_ENABLED,
      KEYS.KEEP_SCREEN_AWAKE,
      KEYS.RECITER_ID,
      KEYS.PLAYBACK_SPEED,
      KEYS.PLAY_ENGLISH_TRANSLATION,
      KEYS.AUDIO_LANGUAGE_MODE,
    ]);
    const map = Object.fromEntries(pairs);

    const scriptMode =
      map[KEYS.SCRIPT_MODE] === 'indopak' ? 'indopak' : 'uthmani';
    const rawTheme = map[KEYS.THEME_MODE];
    const themeMode: ReaderThemeMode =
      rawTheme === 'sepia' || rawTheme === 'dark' ? rawTheme : 'light';
    const readingLayout: ReadingLayout =
      map[KEYS.READING_LAYOUT] === 'pages' || map[KEYS.READING_LAYOUT] === 'mushaf'
        ? 'pages'
        : 'list';
    const parsedSize = Number(map[KEYS.FONT_SIZE]);
    const fontSize =
      Number.isFinite(parsedSize) && parsedSize >= 38
        ? ZOOMED_FONT_SIZE
        : NORMAL_FONT_SIZE;
    const showTransliteration = map[KEYS.SHOW_TRANSLITERATION] === 'true';
    const showTranslation = map[KEYS.SHOW_TRANSLATION] === 'true';
    const rawTransLang = map[KEYS.TRANSLATION_LANGUAGE];
    const translationLanguage: TranslationLanguage =
      rawTransLang === 'urdu' || rawTransLang === 'both'
        ? rawTransLang
        : 'english';
    const tajweedEnabled = map[KEYS.TAJWEED_ENABLED] === 'true';
    const rawKeepAwake = map[KEYS.KEEP_SCREEN_AWAKE];
    const keepScreenAwake =
      rawKeepAwake !== undefined && rawKeepAwake !== null
        ? rawKeepAwake === 'true'
        : true;

    const savedReciter = map[KEYS.RECITER_ID];
    let rawReciter = savedReciter;
    if (
      savedReciter === 'hady_toure' ||
      savedReciter === 'noreen_siddiq'
    ) {
      rawReciter = DEFAULT_RECITER_ID;
      AsyncStorage.setItem(KEYS.RECITER_ID, DEFAULT_RECITER_ID).catch(() => {});
    } else if (
      savedReciter === 'Abdurrahmaan_As-Sudais_64kbps' ||
      savedReciter === 'ar.abdurrahmaansudais'
    ) {
      rawReciter = 'Abdurrahmaan_As-Sudais_192kbps';
    }
    const reciterId =
      rawReciter && RECITERS.some((r) => r.id === rawReciter)
        ? rawReciter
        : DEFAULT_RECITER_ID;

    const parsedSpeed = Number(map[KEYS.PLAYBACK_SPEED]) as PlaybackSpeed;
    const playbackSpeed: PlaybackSpeed = PLAYBACK_SPEEDS.includes(parsedSpeed)
      ? parsedSpeed
      : 1;
    const rawLang = map[KEYS.AUDIO_LANGUAGE_MODE];
    const audioLanguageMode: AudioLanguageMode =
      rawLang === 'urdu'
        ? 'urdu'
        : rawLang === 'english' || rawLang === 'both'
          ? 'english'
          : rawLang === 'arabic'
            ? 'arabic'
            : map[KEYS.PLAY_ENGLISH_TRANSLATION] === 'true'
              ? 'english'
              : 'arabic';

    return {
      scriptMode,
      themeMode,
      readingLayout,
      fontSize,
      showTransliteration,
      showTranslation,
      translationLanguage,
      tajweedEnabled,
      keepScreenAwake,
      reciterId,
      playbackSpeed,
      audioLanguageMode,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function saveScriptMode(mode: ScriptMode): Promise<void> {
  await AsyncStorage.setItem(KEYS.SCRIPT_MODE, mode);
}

export async function saveThemeMode(mode: ReaderThemeMode): Promise<void> {
  await AsyncStorage.setItem(KEYS.THEME_MODE, mode);
}

export async function saveReadingLayout(layout: ReadingLayout): Promise<void> {
  await AsyncStorage.setItem(KEYS.READING_LAYOUT, layout);
}

export async function saveFontSize(size: number): Promise<void> {
  await AsyncStorage.setItem(KEYS.FONT_SIZE, String(size));
}

export async function saveShowTransliteration(enabled: boolean): Promise<void> {
  await AsyncStorage.setItem(KEYS.SHOW_TRANSLITERATION, String(enabled));
}

export async function saveShowTranslation(enabled: boolean): Promise<void> {
  await AsyncStorage.setItem(KEYS.SHOW_TRANSLATION, String(enabled));
}

export async function saveTranslationLanguage(
  language: TranslationLanguage
): Promise<void> {
  await AsyncStorage.setItem(KEYS.TRANSLATION_LANGUAGE, language);
}

export async function saveTajweedEnabled(enabled: boolean): Promise<void> {
  await AsyncStorage.setItem(KEYS.TAJWEED_ENABLED, String(enabled));
}

export async function saveKeepScreenAwake(enabled: boolean): Promise<void> {
  await AsyncStorage.setItem(KEYS.KEEP_SCREEN_AWAKE, String(enabled));
}

export async function saveReciterId(reciterId: string): Promise<void> {
  await AsyncStorage.setItem(KEYS.RECITER_ID, reciterId);
}

export async function savePlaybackSpeed(speed: PlaybackSpeed): Promise<void> {
  await AsyncStorage.setItem(KEYS.PLAYBACK_SPEED, String(speed));
}

export async function saveAudioLanguageMode(
  mode: AudioLanguageMode
): Promise<void> {
  await AsyncStorage.setItem(KEYS.AUDIO_LANGUAGE_MODE, mode);
}

export async function loadLastRead(): Promise<LastReadPosition | null> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.LAST_READ);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LastReadPosition;
    if (
      typeof parsed?.surahId === 'number' &&
      typeof parsed?.verseNumber === 'number'
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export async function saveLastRead(pos: LastReadPosition): Promise<void> {
  await AsyncStorage.setItem(KEYS.LAST_READ, JSON.stringify(pos));
}

export async function loadBookmarks(): Promise<BookmarkItem[]> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.BOOKMARKS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as BookmarkItem[]) : [];
  } catch {
    return [];
  }
}

export async function saveBookmarks(bookmarks: BookmarkItem[]): Promise<void> {
  await AsyncStorage.setItem(KEYS.BOOKMARKS, JSON.stringify(bookmarks));
}

const MAX_RECENTS = 10;

export async function loadRecents(): Promise<RecentSurahItem[]> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.RECENTS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as RecentSurahItem[]) : [];
  } catch {
    return [];
  }
}

export async function upsertRecentSurah(
  entry: RecentSurahItem
): Promise<RecentSurahItem[]> {
  const existing = await loadRecents();
  const filtered = existing.filter((item) => item.surahId !== entry.surahId);
  const next = [entry, ...filtered].slice(0, MAX_RECENTS);
  await AsyncStorage.setItem(KEYS.RECENTS, JSON.stringify(next));
  return next;
}
