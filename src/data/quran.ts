import rawQuranData from '@/assets/data/quran.json';
import type {
  FlatQuranVerse,
  MushafPage,
  MushafPageSegment,
  QuranData,
  ScriptMode,
  Surah,
  Verse,
} from '@/types/quran';

const quranData = rawQuranData as QuranData;

export const ALL_SURAHS: Surah[] = quranData.surahs;

export function getSurahById(id: number): Surah | undefined {
  return ALL_SURAHS.find((s) => s.id === id);
}

/**
 * Group all 6,236 verses by their printed Mushaf page_number (1..604).
 * Computed once lazily and cached for instant O(1) page lookups.
 */
let cachedPages: MushafPage[] | null = null;

export function getAllMushafPages(): MushafPage[] {
  if (cachedPages) return cachedPages;

  const pageMap = new Map<
    number,
    {
      juzNumber: number;
      segmentsMap: Map<number, { surah: Surah; verses: Verse[] }>;
      orderedSurahIds: number[];
    }
  >();

  for (const surah of ALL_SURAHS) {
    for (const verse of surah.verses) {
      const pageNum = verse.page_number || 1;
      let pageEntry = pageMap.get(pageNum);
      if (!pageEntry) {
        pageEntry = {
          juzNumber: verse.juz_number || 1,
          segmentsMap: new Map(),
          orderedSurahIds: [],
        };
        pageMap.set(pageNum, pageEntry);
      }
      let seg = pageEntry.segmentsMap.get(surah.id);
      if (!seg) {
        seg = { surah, verses: [] };
        pageEntry.segmentsMap.set(surah.id, seg);
        pageEntry.orderedSurahIds.push(surah.id);
      }
      seg.verses.push(verse);
    }
  }

  const pages: MushafPage[] = [];
  const sortedPageNumbers = Array.from(pageMap.keys()).sort((a, b) => a - b);

  for (const pageNumber of sortedPageNumbers) {
    const entry = pageMap.get(pageNumber)!;
    const segments: MushafPageSegment[] = entry.orderedSurahIds.map((sId) => {
      const { surah, verses } = entry.segmentsMap.get(sId)!;
      const startsSurah = verses[0]?.verse_number === 1;
      const showBismillah =
        startsSurah && surah.id !== 1 && surah.id !== 9 && surah.bismillah_pre;

      return {
        surahId: surah.id,
        surahNameSimple: surah.name_simple,
        surahNameArabic: surah.name_arabic,
        surahTranslatedName: surah.translated_name,
        startsSurah,
        showBismillah,
        verses,
      };
    });

    const primarySegment = segments[0];
    pages.push({
      pageNumber,
      juzNumber: entry.juzNumber,
      primarySurahId: primarySegment.surahId,
      primarySurahName: primarySegment.surahNameSimple,
      primarySurahArabic: primarySegment.surahNameArabic,
      segments,
    });
  }

  cachedPages = pages;
  return pages;
}

export function getPageNumberForVerse(
  surahId: number,
  verseNumber: number
): number {
  const surah = getSurahById(surahId);
  if (!surah) return 1;
  const verse =
    surah.verses.find((v) => v.verse_number === verseNumber) ?? surah.verses[0];
  return verse?.page_number ?? 1;
}

export function getJuzNumberForVerse(
  surahId: number,
  verseNumber: number
): number {
  const surah = getSurahById(surahId);
  if (!surah) return 1;
  const verse =
    surah.verses.find((v) => v.verse_number === verseNumber) ?? surah.verses[0];
  return verse?.juz_number ?? 1;
}

export function getPageNumberForJuz(juzNumber: number): number {
  const pages = getAllMushafPages();
  const match = pages.find((p) => p.juzNumber === juzNumber);
  return match?.pageNumber ?? 1;
}

let cachedFlatQuran: {
  items: FlatQuranVerse[];
  surahStartIndexMap: Record<number, number>;
} | null = null;

export function getAllFlatVerses(): {
  items: FlatQuranVerse[];
  surahStartIndexMap: Record<number, number>;
} {
  if (cachedFlatQuran) return cachedFlatQuran;

  const items: FlatQuranVerse[] = [];
  const surahStartIndexMap: Record<number, number> = {};

  for (const surah of ALL_SURAHS) {
    surahStartIndexMap[surah.id] = items.length;
    for (const verse of surah.verses) {
      items.push({
        surahId: surah.id,
        surahName: surah.name_simple,
        arabicName: surah.name_arabic,
        englishMeaning: surah.translated_name,
        revelationPlace: surah.revelation_place,
        totalVersesInSurah: surah.verses_count,
        bismillahPre: surah.bismillah_pre,
        verse,
      });
    }
  }

  cachedFlatQuran = { items, surahStartIndexMap };
  return cachedFlatQuran;
}

const ARABIC_INDIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

export function toArabicIndic(num: number): string {
  return String(num)
    .split('')
    .map((digit) => ARABIC_INDIC_DIGITS[Number(digit)] ?? digit)
    .join('');
}

/**
 * Ornate Arabic End-of-Ayah marker (U+06DD) followed by Arabic-Indic numerals.
 */
export function formatVerseMarker(verseNumber: number): string {
  return `\u06DD${toArabicIndic(verseNumber)}`;
}

export function getVerseText(verse: Verse, script: ScriptMode): string {
  return script === 'uthmani' ? verse.text_uthmani : verse.text_indopak;
}

export function getFontFamilyForScript(script: ScriptMode): string {
  return script === 'uthmani' ? 'UthmaniHafs' : 'IndoPak';
}

export function getArabicLineHeight(script: ScriptMode, fontSize: number): number {
  return Math.round(fontSize * (script === 'indopak' ? 2.2 : 2.0));
}

export function getScriptTypography(
  script: ScriptMode,
  isZoomedIn: boolean,
  layout: 'list' | 'pages'
): { fontSize: number; lineHeight: number } {
  if (script === 'uthmani') {
    const size =
      layout === 'pages' ? (isZoomedIn ? 29 : 23) : isZoomedIn ? 33 : 26;
    return { fontSize: size, lineHeight: getArabicLineHeight('uthmani', size) };
  }

  const size =
    layout === 'pages' ? (isZoomedIn ? 34 : 27) : isZoomedIn ? 42 : 34;
  return { fontSize: size, lineHeight: getArabicLineHeight('indopak', size) };
}

export const BISMILLAH_UTHMANI = 'بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ';
export const BISMILLAH_INDOPAK = 'بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِيْمِ';
