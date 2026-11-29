export type ScriptMode = 'uthmani' | 'indopak';

export type ReaderThemeMode = 'light' | 'sepia' | 'dark';

export type ReadingLayout = 'list' | 'pages';

export interface Verse {
  id: number;
  verse_number: number;
  verse_key: string;
  page_number: number;
  juz_number: number;
  text_uthmani: string;
  text_indopak: string;
  translation_en: string;
  transliteration: string;
}

export interface MushafPageSegment {
  surahId: number;
  surahNameSimple: string;
  surahNameArabic: string;
  surahTranslatedName: string;
  startsSurah: boolean;
  showBismillah: boolean;
  verses: Verse[];
}

export interface MushafPage {
  pageNumber: number;
  juzNumber: number;
  primarySurahId: number;
  primarySurahName: string;
  primarySurahArabic: string;
  segments: MushafPageSegment[];
}

export interface Surah {
  id: number;
  name_simple: string;
  name_complex: string;
  name_arabic: string;
  translated_name: string;
  revelation_place: 'makkah' | 'madinah' | string;
  revelation_order: number;
  bismillah_pre: boolean;
  verses_count: number;
  verses: Verse[];
}

export interface QuranData {
  surahs: Surah[];
}

export interface LastReadPosition {
  surahId: number;
  verseNumber: number;
  pageNumber?: number;
  surahName: string;
  surahArabic: string;
  progressPercent?: number;
  updatedAt: number;
}

export interface BookmarkItem {
  id: string;
  type: 'verse' | 'page';
  surahId: number;
  surahName: string;
  surahArabic: string;
  verseNumber?: number;
  pageNumber?: number;
  juzNumber?: number;
  snippet: string;
  createdAt: number;
}

export interface RecentSurahItem {
  surahId: number;
  surahName: string;
  arabicName: string;
  lastAya: number;
  lastPage: number;
  updatedAt: number;
}

export interface FlatQuranVerse {
  surahId: number;
  surahName: string;
  arabicName: string;
  englishMeaning: string;
  revelationPlace: string;
  totalVersesInSurah: number;
  bismillahPre: boolean;
  verse: Verse;
}
