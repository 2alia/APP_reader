import AsyncStorage from '@react-native-async-storage/async-storage';

import { cleanTranslationText } from '@/utils/cleanTranslation';

const STORAGE_KEY_PREFIX = 'quran-trans-urdu-v2-';

const memoryCache = new Map<number, Record<number, string>>();
const inFlightRequests = new Map<
  number,
  Promise<Record<number, string> | null>
>();

interface AlQuranCloudAyah {
  numberInSurah: number;
  text: string;
}

interface QuranApiVerse {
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
    if (!parsed || typeof parsed !== 'object') {
      await removeCachedUrduSurah(surahId);
      return null;
    }
    const map: Record<number, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      const num = Number(k);
      if (Number.isFinite(num) && typeof v === 'string' && v.trim().length > 0) {
        map[num] = v;
      }
    }
    if (Object.keys(map).length === 0) {
      await removeCachedUrduSurah(surahId);
      return null;
    }
    return map;
  } catch {
    return null;
  }
}

async function removeCachedUrduSurah(surahId: number): Promise<void> {
  const key = getStorageKey(surahId);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(key);
    } else {
      await AsyncStorage.removeItem(key);
    }
  } catch {
    // Ignore storage removal errors
  }
}

async function writeCachedUrduSurah(
  surahId: number,
  map: Record<number, string>
): Promise<void> {
  if (Object.keys(map).length === 0) return;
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

async function fetchFromAlQuranCloud(
  surahId: number
): Promise<Record<number, string>> {
  const res = await fetch(
    `https://api.alquran.cloud/v1/surah/${surahId}/ur.jalandhry`
  );
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const json = (await res.json()) as {
    data?: { ayahs?: AlQuranCloudAyah[] };
  };
  const ayahs = Array.isArray(json?.data?.ayahs) ? json.data.ayahs : [];
  const map: Record<number, string> = {};
  for (const ayah of ayahs) {
    if (
      typeof ayah?.numberInSurah === 'number' &&
      typeof ayah?.text === 'string'
    ) {
      const cleaned = cleanTranslationText(ayah.text);
      if (cleaned.length > 0) {
        map[ayah.numberInSurah] = cleaned;
      }
    }
  }
  if (Object.keys(map).length === 0) {
    throw new Error('Empty Al-Quran Cloud Urdu payload');
  }
  return map;
}

async function fetchFromQuranApiFallback(
  url: string
): Promise<Record<number, string>> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    chapter?: QuranApiVerse[];
    quran?: QuranApiVerse[];
  };
  const list = Array.isArray(data?.chapter)
    ? data.chapter
    : Array.isArray(data?.quran)
      ? data.quran
      : [];
  const map: Record<number, string> = {};
  for (const item of list) {
    if (typeof item?.verse === 'number' && typeof item?.text === 'string') {
      const cleaned = cleanTranslationText(item.text);
      if (cleaned.length > 0) {
        map[item.verse] = cleaned;
      }
    }
  }
  if (Object.keys(map).length === 0) {
    throw new Error('Empty fallback Urdu payload');
  }
  return map;
}

export async function getUrduSurahTranslation(
  surahId: number
): Promise<Record<number, string> | null> {
  const mem = memoryCache.get(surahId);
  if (mem && Object.keys(mem).length > 0) return mem;

  const cached = await readCachedUrduSurah(surahId);
  if (cached) {
    memoryCache.set(surahId, cached);
    return cached;
  }

  const existing = inFlightRequests.get(surahId);
  if (existing) return existing;

  const jsDelivrSlugUrl = `https://cdn.jsdelivr.net/gh/fawazahmed0/quran-api@1/editions/urd-fatehmuhammadja/${surahId}.json`;
  const jsDelivrLegacyUrl = `https://cdn.jsdelivr.net/gh/fawazahmed0/quran-api@1/editions/urd-fatehmuhammadjalandhry/${surahId}.json`;

  const req = fetchFromAlQuranCloud(surahId)
    .catch(() => fetchFromQuranApiFallback(jsDelivrSlugUrl))
    .catch(() => fetchFromQuranApiFallback(jsDelivrLegacyUrl))
    .then(async (map) => {
      if (Object.keys(map).length === 0) return null;
      memoryCache.set(surahId, map);
      await writeCachedUrduSurah(surahId, map);
      inFlightRequests.delete(surahId);
      return map;
    })
    .catch(() => {
      inFlightRequests.delete(surahId);
      return null;
    });

  inFlightRequests.set(surahId, req);
  return req;
}
