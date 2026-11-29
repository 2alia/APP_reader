import AsyncStorage from '@react-native-async-storage/async-storage';

import { cleanTranslationText } from '@/utils/cleanTranslation';

const STORAGE_KEY_PREFIX = 'quran-trans-urdu-';

const memoryCache = new Map<number, Record<number, string>>();
const inFlightRequests = new Map<number, Promise<Record<number, string>>>();

interface QuranApiChapterVerse {
  chapter: number;
  verse: number;
  text: string;
}

function getStorageKey(surahId: number): string {
  return `${STORAGE_KEY_PREFIX}${surahId}`;
}

async function readCachedUrduSurah(
  surahId: number
): Promise<Record<number, string> | null> {
  const key = getStorageKey(surahId);
  try {
    let raw: string | null = null;
    if (typeof localStorage !== 'undefined') {
      raw = localStorage.getItem(key);
    } else {
      raw = await AsyncStorage.getItem(key);
    }
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, string>;
    if (!parsed || typeof parsed !== 'object') return null;
    const map: Record<number, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      const num = Number(k);
      if (Number.isFinite(num) && typeof v === 'string') {
        map[num] = v;
      }
    }
    return Object.keys(map).length > 0 ? map : null;
  } catch {
    return null;
  }
}

async function writeCachedUrduSurah(
  surahId: number,
  map: Record<number, string>
): Promise<void> {
  const key = getStorageKey(surahId);
  const serialized = JSON.stringify(map);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, serialized);
    } else {
      await AsyncStorage.setItem(key, serialized);
    }
  } catch {
    // Ignore storage quota errors
  }
}

async function fetchSurahFromUrl(
  url: string
): Promise<Record<number, string>> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const data = (await res.json()) as { chapter?: QuranApiChapterVerse[] };
  const list = Array.isArray(data?.chapter) ? data.chapter : [];
  const map: Record<number, string> = {};
  for (const item of list) {
    if (typeof item?.verse === 'number' && typeof item?.text === 'string') {
      map[item.verse] = cleanTranslationText(item.text);
    }
  }
  if (Object.keys(map).length === 0) {
    throw new Error('Empty Urdu chapter payload');
  }
  return map;
}

export async function getUrduSurahTranslation(
  surahId: number
): Promise<Record<number, string>> {
  const mem = memoryCache.get(surahId);
  if (mem) return mem;

  const cached = await readCachedUrduSurah(surahId);
  if (cached) {
    memoryCache.set(surahId, cached);
    return cached;
  }

  const existing = inFlightRequests.get(surahId);
  if (existing) return existing;

  const primaryUrl = `https://cdn.jsdelivr.net/gh/fawazahmed0/quran-api@1/editions/urd-fatehmuhammadjalandhry/${surahId}.json`;
  const fallbackUrl = `https://raw.githubusercontent.com/fawazahmed0/quran-api/1/editions/urd-fatehmuhammadjalandhry/${surahId}.json`;

  const req = fetchSurahFromUrl(primaryUrl)
    .catch(() => fetchSurahFromUrl(fallbackUrl))
    .then(async (map) => {
      memoryCache.set(surahId, map);
      await writeCachedUrduSurah(surahId, map);
      inFlightRequests.delete(surahId);
      return map;
    })
    .catch(() => {
      inFlightRequests.delete(surahId);
      return {};
    });

  inFlightRequests.set(surahId, req);
  return req;
}
