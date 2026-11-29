import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

import { getReciterById } from '@/constants/reciters';
import { ALL_SURAHS } from '@/data/quran';
import type { Surah } from '@/types/quran';

const WEB_AUDIO_CACHE_NAME = 'quran-audio-v1';
const CHAPTER_META_PREFIX = '@quran_reader/chapter_audio_v1:';
const DOWNLOAD_WORKERS = 8;

export type DownloadScope = 'surah' | 'full';

export interface VerseTiming {
  verseNumber: number;
  fromMs: number;
  toMs: number;
}

interface StoredChapterAudioMeta {
  audioUrl: string;
  timings: VerseTiming[];
}

export interface ScopedDownloadProgress {
  completedVerses: number;
  totalVerses: number;
  completedSurahs: number;
  totalSurahs: number;
  percent: number;
}

let activeObjectUrl: string | null = null;
let webAudioUnlocked = false;
const knownCachedUrls = new Set<string>();
const knownOfflineSurahs = new Set<string>();
const activeDownloadControllers = new Map<string, AbortController>();
const downloadGenerationMap = new Map<string, number>();

function chapterMetaKey(reciterId: string, surahId: number): string {
  return `${CHAPTER_META_PREFIX}${reciterId}:${surahId}`;
}

if (Platform.OS === 'web' && typeof caches !== 'undefined') {
  caches
    .open(WEB_AUDIO_CACHE_NAME)
    .then((cache) => cache.keys())
    .then((keys) => {
      for (const req of keys) {
        knownCachedUrls.add(req.url);
      }
    })
    .catch(() => {});
}

export function isUrlKnownCachedSync(remoteUrl: string): boolean {
  return Platform.OS === 'web' && knownCachedUrls.has(remoteUrl);
}

export function hasOfflineSurahSync(
  reciterId: string,
  surahId: number
): boolean {
  return knownOfflineSurahs.has(`${reciterId}:${surahId}`);
}

export function cancelReciterDownload(
  reciterId: string,
  scope: DownloadScope
): void {
  const key = `${reciterId}:${scope}`;
  downloadGenerationMap.set(key, (downloadGenerationMap.get(key) ?? 0) + 1);
  const controller = activeDownloadControllers.get(key);
  if (controller) {
    controller.abort();
    activeDownloadControllers.delete(key);
  }
}

function createLinkedController(
  key: string,
  externalSignal?: AbortSignal
): { controller: AbortController; generation: number } {
  const existing = activeDownloadControllers.get(key);
  if (existing) {
    existing.abort();
  }
  const generation = (downloadGenerationMap.get(key) ?? 0) + 1;
  downloadGenerationMap.set(key, generation);
  const controller = new AbortController();
  activeDownloadControllers.set(key, controller);
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', () => controller.abort(), {
        once: true,
      });
    }
  }
  return { controller, generation };
}

export function unlockWebAudio(): void {
  if (Platform.OS !== 'web' || webAudioUnlocked || typeof window === 'undefined') {
    return;
  }
  webAudioUnlocked = true;
  try {
    const AudioCtx =
      (
        window as unknown as {
          AudioContext?: typeof AudioContext;
          webkitAudioContext?: typeof AudioContext;
        }
      ).AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (AudioCtx) {
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const buffer = ctx.createBuffer(1, 1, 22050);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.start(0);
    }
  } catch {
    // Ignore web audio unlock errors
  }
}

export function revokeActiveAudioObjectUrl(): void {
  if (
    Platform.OS === 'web' &&
    activeObjectUrl &&
    typeof URL !== 'undefined' &&
    typeof URL.revokeObjectURL === 'function'
  ) {
    try {
      URL.revokeObjectURL(activeObjectUrl);
    } catch {
      // Ignore revoke errors
    }
    activeObjectUrl = null;
  }
}

export function resolveVerseAudioUrl(
  reciterId: string,
  surahId: number,
  verseNumber: number
): string {
  const reciter = getReciterById(reciterId);
  const paddedSurah = String(surahId).padStart(3, '0');
  const paddedAya = String(verseNumber).padStart(3, '0');
  return `${reciter.baseUrl}/${paddedSurah}${paddedAya}.mp3`;
}

export function resolveBismillahAudioUrl(reciterId: string): string {
  return resolveVerseAudioUrl(reciterId, 1, 1);
}

function getSurahAudioUrls(
  reciterId: string,
  surahId: number,
  verseCount: number
): string[] {
  const urls: string[] = [];
  for (let v = 1; v <= verseCount; v++) {
    urls.push(resolveVerseAudioUrl(reciterId, surahId, v));
  }
  return urls;
}

function getNativeReciterDir(reciterId: string): Directory {
  return new Directory(Paths.document, 'quran-audio', reciterId);
}

function getNativeChapterFile(reciterId: string, surahId: number): File {
  const paddedSurah = String(surahId).padStart(3, '0');
  return new File(getNativeReciterDir(reciterId), `surah_${paddedSurah}.mp3`);
}

function getNativeVerseFile(
  reciterId: string,
  surahId: number,
  verseNumber: number
): File {
  const paddedSurah = String(surahId).padStart(3, '0');
  const paddedAya = String(verseNumber).padStart(3, '0');
  return new File(
    getNativeReciterDir(reciterId),
    `${paddedSurah}${paddedAya}.mp3`
  );
}

function getNativeFileForRemoteUrl(remoteUrl: string): File | null {
  const match = /\/data\/([^/]+)\/(\d{3})(\d{3})\.mp3$/i.exec(remoteUrl);
  if (!match) return null;
  const [, reciterId, surahStr, ayahStr] = match;
  return getNativeVerseFile(reciterId, Number(surahStr), Number(ayahStr));
}

async function fetchWithTimeout(
  url: string,
  userSignal: AbortSignal,
  timeoutMs = 15000,
  mode: RequestMode = 'cors'
): Promise<Response> {
  const timeoutController = new AbortController();
  const timer = setTimeout(() => timeoutController.abort(), timeoutMs);
  const onUserAbort = () => timeoutController.abort();
  if (userSignal.aborted) {
    timeoutController.abort();
  } else {
    userSignal.addEventListener('abort', onUserAbort, { once: true });
  }
  try {
    const response = await fetch(url, {
      mode,
      signal: timeoutController.signal,
    });
    if (response.ok || response.type === 'opaque') {
      return response;
    }
    throw new Error(`HTTP ${response.status}`);
  } finally {
    clearTimeout(timer);
    userSignal.removeEventListener('abort', onUserAbort);
  }
}

async function fetchMp3WithFallback(
  url: string,
  userSignal: AbortSignal,
  isStale: () => boolean
): Promise<Response | null> {
  try {
    return await fetchWithTimeout(url, userSignal, 20000, 'cors');
  } catch {
    if (isStale() || userSignal.aborted) return null;
    try {
      return await fetchWithTimeout(url, userSignal, 20000, 'no-cors');
    } catch {
      return null;
    }
  }
}

async function fetchChapterAudioMeta(
  quranComId: number,
  surahId: number,
  userSignal: AbortSignal
): Promise<StoredChapterAudioMeta | null> {
  const endpoint = `https://api.quran.com/api/v4/chapter_recitations/${quranComId}/${surahId}?segments=true`;
  const res = await fetchWithTimeout(endpoint, userSignal, 12000, 'cors');
  const json = await res.json();
  const audioFile = json?.audio_file;
  const audioUrl = audioFile?.audio_url;
  if (!audioUrl || typeof audioUrl !== 'string') return null;

  const rawTimestamps = Array.isArray(audioFile?.timestamps)
    ? audioFile.timestamps
    : [];
  const timings: VerseTiming[] = [];
  for (const t of rawTimestamps) {
    const parts = String(t?.verse_key ?? '').split(':');
    const verseNumber = Number(parts[1]);
    if (
      Number.isFinite(verseNumber) &&
      verseNumber > 0 &&
      typeof t?.timestamp_from === 'number' &&
      typeof t?.timestamp_to === 'number'
    ) {
      timings.push({
        verseNumber,
        fromMs: t.timestamp_from,
        toMs: t.timestamp_to,
      });
    }
  }
  return { audioUrl, timings };
}

async function loadStoredChapterMeta(
  reciterId: string,
  surahId: number
): Promise<StoredChapterAudioMeta | null> {
  try {
    const raw = await AsyncStorage.getItem(chapterMetaKey(reciterId, surahId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredChapterAudioMeta;
    if (parsed?.audioUrl && Array.isArray(parsed?.timings)) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export async function getOfflineSurahPlayback(
  reciterId: string,
  surahId: number
): Promise<{ uri: string; timings: VerseTiming[] } | null> {
  const meta = await loadStoredChapterMeta(reciterId, surahId);
  if (!meta || meta.timings.length === 0) return null;

  if (Platform.OS === 'web') {
    if (typeof caches === 'undefined') return null;
    try {
      const cache = await caches.open(WEB_AUDIO_CACHE_NAME);
      const cachedResponse =
        (await cache.match(meta.audioUrl)) ??
        (await caches.match(meta.audioUrl));
      if (!cachedResponse) return null;
      knownOfflineSurahs.add(`${reciterId}:${surahId}`);
      revokeActiveAudioObjectUrl();
      const blob = await cachedResponse.blob();
      if (blob.size > 0 && typeof URL !== 'undefined') {
        activeObjectUrl = URL.createObjectURL(blob);
        return { uri: activeObjectUrl, timings: meta.timings };
      }
      return { uri: meta.audioUrl, timings: meta.timings };
    } catch {
      return null;
    }
  }

  try {
    const file = getNativeChapterFile(reciterId, surahId);
    if (file.exists) {
      knownOfflineSurahs.add(`${reciterId}:${surahId}`);
      return { uri: file.uri, timings: meta.timings };
    }
  } catch {
    // Ignore native error
  }
  return null;
}

export async function isSurahsSetCached(
  reciterId: string,
  surahs: Array<Pick<Surah, 'id' | 'verses_count'>>
): Promise<boolean> {
  const reciter = getReciterById(reciterId);
  if (surahs.length === 0) return false;

  // Check full-Surah chapter MP3s first when supported by this reciter
  if (reciter.quranComChapterRecitationId) {
    try {
      const metaKeys = surahs.map((s) => chapterMetaKey(reciter.id, s.id));
      const pairs = await AsyncStorage.multiGet(metaKeys);

      let webCacheSet: Set<string> | null = null;
      if (Platform.OS === 'web') {
        if (typeof caches === 'undefined') return false;
        const cache = await caches.open(WEB_AUDIO_CACHE_NAME);
        webCacheSet = new Set((await cache.keys()).map((r) => r.url));
      }

      let allChapterReady = true;
      for (let i = 0; i < surahs.length; i++) {
        const surah = surahs[i];
        const raw = pairs[i]?.[1];
        if (!raw) {
          allChapterReady = false;
          break;
        }
        const parsed = JSON.parse(raw) as StoredChapterAudioMeta;
        if (!parsed?.audioUrl) {
          allChapterReady = false;
          break;
        }
        if (Platform.OS === 'web') {
          if (!webCacheSet?.has(parsed.audioUrl)) {
            allChapterReady = false;
            break;
          }
        } else {
          if (!getNativeChapterFile(reciter.id, surah.id).exists) {
            allChapterReady = false;
            break;
          }
        }
        knownOfflineSurahs.add(`${reciter.id}:${surah.id}`);
      }
      if (allChapterReady) return true;
    } catch {
      // Fall through to check legacy verse-by-verse cache
    }
  }

  // Fallback check for verse-by-verse reciters (Yasser Al-Dosari, Muhammad Ayyub)
  if (Platform.OS === 'web') {
    if (typeof caches === 'undefined') return false;
    try {
      const cache = await caches.open(WEB_AUDIO_CACHE_NAME);
      const cachedSet = new Set((await cache.keys()).map((r) => r.url));
      for (const surah of surahs) {
        for (let v = 1; v <= surah.verses_count; v++) {
          if (!cachedSet.has(resolveVerseAudioUrl(reciter.id, surah.id, v))) {
            return false;
          }
        }
      }
      return true;
    } catch {
      return false;
    }
  }

  try {
    const dir = getNativeReciterDir(reciter.id);
    if (!dir.exists) return false;
    for (const surah of surahs) {
      for (let v = 1; v <= surah.verses_count; v++) {
        if (!getNativeVerseFile(reciter.id, surah.id, v).exists) {
          return false;
        }
      }
    }
    return true;
  } catch {
    return false;
  }
}

export async function isSurahCached(
  reciterId: string,
  surahId: number,
  verseCount: number
): Promise<boolean> {
  if (verseCount <= 0) return false;
  return isSurahsSetCached(reciterId, [{ id: surahId, verses_count: verseCount }]);
}

export async function isFullReciterCached(reciterId: string): Promise<boolean> {
  return isSurahsSetCached(reciterId, ALL_SURAHS);
}

export async function downloadSurahsOffline(
  reciterId: string,
  scope: DownloadScope,
  surahs: Array<Pick<Surah, 'id' | 'verses_count'>>,
  onProgress?: (progress: ScopedDownloadProgress) => void,
  signal?: AbortSignal
): Promise<'completed' | 'cancelled'> {
  const reciter = getReciterById(reciterId);
  const downloadKey = `${reciter.id}:${scope}`;
  const { controller, generation } = createLinkedController(downloadKey, signal);
  const effectiveSignal = controller.signal;

  const isStale = () =>
    effectiveSignal.aborted ||
    downloadGenerationMap.get(downloadKey) !== generation;

  // Shortest Surahs first so dozens of Surahs finish in the first few seconds
  const sortedSurahs = [...surahs].sort(
    (a, b) => a.verses_count - b.verses_count
  );
  const totalSurahs = sortedSurahs.length;
  const totalVerses = sortedSurahs.reduce((sum, s) => sum + s.verses_count, 0);
  if (totalSurahs <= 0 || totalVerses <= 0) {
    activeDownloadControllers.delete(downloadKey);
    return 'cancelled';
  }

  let completedSurahs = 0;
  let completedVerses = 0;
  let lastReportTime = 0;

  const emitProgress = (force = false) => {
    if (isStale()) return;
    const now = Date.now();
    if (!force && completedSurahs < totalSurahs && now - lastReportTime < 100) {
      return;
    }
    lastReportTime = now;
    const pct =
      totalSurahs === 1
        ? Math.min(100, Math.round((completedVerses / totalVerses) * 100))
        : Math.min(100, Math.round((completedSurahs / totalSurahs) * 100));
    onProgress?.({
      completedVerses,
      totalVerses,
      completedSurahs,
      totalSurahs,
      percent: pct,
    });
  };

  let wakeLock: { release: () => Promise<void> } | null = null;
  if (Platform.OS === 'web') {
    try {
      const nav =
        typeof navigator !== 'undefined'
          ? (navigator as unknown as {
              wakeLock?: {
                request: (
                  type: 'screen'
                ) => Promise<{ release: () => Promise<void> }>;
              };
            })
          : null;
      nav?.wakeLock
        ?.request('screen')
        .then((sentinel) => {
          if (isStale()) {
            sentinel.release().catch(() => {});
          } else {
            wakeLock = sentinel;
          }
        })
        .catch(() => {});
    } catch {
      // Ignore Wake Lock errors
    }
  }

  try {
    emitProgress(true);

    // Fast 114 full-Surah MP3 + verse timestamps path when supported
    if (reciter.quranComChapterRecitationId) {
      const quranComId = reciter.quranComChapterRecitationId;
      const webCache =
        Platform.OS === 'web' && typeof caches !== 'undefined'
          ? await caches.open(WEB_AUDIO_CACHE_NAME)
          : null;
      const webCachedSet = webCache
        ? new Set((await webCache.keys()).map((r) => r.url))
        : null;
      if (webCachedSet) {
        for (const u of webCachedSet) knownCachedUrls.add(u);
      }

      if (Platform.OS !== 'web') {
        const dir = getNativeReciterDir(reciter.id);
        if (!dir.exists) {
          dir.create({ intermediates: true, idempotent: true });
        }
      }

      let nextIdx = 0;
      const workerCount = Math.min(DOWNLOAD_WORKERS, sortedSurahs.length);

      await Promise.all(
        Array.from({ length: workerCount }, async () => {
          while (true) {
            if (isStale()) return;
            const idx = nextIdx++;
            if (idx >= sortedSurahs.length) return;
            const surah = sortedSurahs[idx];

            // Skip if both metadata and MP3 are already cached
            const existingMeta = await loadStoredChapterMeta(
              reciter.id,
              surah.id
            );
            if (existingMeta?.audioUrl) {
              const mp3Exists =
                Platform.OS === 'web'
                  ? Boolean(webCachedSet?.has(existingMeta.audioUrl))
                  : getNativeChapterFile(reciter.id, surah.id).exists;
              if (mp3Exists) {
                knownOfflineSurahs.add(`${reciter.id}:${surah.id}`);
                completedSurahs += 1;
                completedVerses += surah.verses_count;
                emitProgress();
                continue;
              }
            }

            const meta = await fetchChapterAudioMeta(
              quranComId,
              surah.id,
              effectiveSignal
            ).catch(() => null);
            if (isStale()) return;

            if (meta?.audioUrl) {
              if (Platform.OS === 'web' && webCache) {
                const mp3Resp = await fetchMp3WithFallback(
                  meta.audioUrl,
                  effectiveSignal,
                  isStale
                );
                if (isStale()) return;
                if (mp3Resp) {
                  await webCache.put(meta.audioUrl, mp3Resp).catch(() => {});
                  knownCachedUrls.add(meta.audioUrl);
                  await AsyncStorage.setItem(
                    chapterMetaKey(reciter.id, surah.id),
                    JSON.stringify(meta)
                  ).catch(() => {});
                  knownOfflineSurahs.add(`${reciter.id}:${surah.id}`);
                }
              } else {
                const destFile = getNativeChapterFile(reciter.id, surah.id);
                await File.downloadFileAsync(meta.audioUrl, destFile, {
                  idempotent: true,
                }).catch(() => {});
                if (isStale()) return;
                if (destFile.exists) {
                  await AsyncStorage.setItem(
                    chapterMetaKey(reciter.id, surah.id),
                    JSON.stringify(meta)
                  ).catch(() => {});
                  knownOfflineSurahs.add(`${reciter.id}:${surah.id}`);
                }
              }
            }

            completedSurahs += 1;
            completedVerses += surah.verses_count;
            emitProgress();
          }
        })
      );

      emitProgress(true);
      return isStale() ? 'cancelled' : 'completed';
    }

    // Verse-by-verse EveryAyah fallback (Yasser Al-Dosari, Muhammad Ayyub)
    if (Platform.OS === 'web') {
      if (typeof caches === 'undefined') return 'cancelled';
      const cache = await caches.open(WEB_AUDIO_CACHE_NAME);
      const remainingBySurah = new Map<number, number>();
      const queue: Array<{ surahId: number; url: string }> = [];

      for (const surah of sortedSurahs) {
        let missingInSurah = 0;
        for (let v = 1; v <= surah.verses_count; v++) {
          const url = resolveVerseAudioUrl(reciter.id, surah.id, v);
          if (knownCachedUrls.has(url)) {
            completedVerses += 1;
          } else {
            missingInSurah += 1;
            queue.push({ surahId: surah.id, url });
          }
        }
        if (missingInSurah === 0) {
          completedSurahs += 1;
        } else {
          remainingBySurah.set(surah.id, missingInSurah);
        }
      }

      if (queue.length === 0) {
        emitProgress(true);
        return 'completed';
      }

      let nextIdx = 0;
      const workerCount = Math.min(DOWNLOAD_WORKERS, queue.length);
      await Promise.all(
        Array.from({ length: workerCount }, async () => {
          while (true) {
            if (isStale()) return;
            const idx = nextIdx++;
            if (idx >= queue.length) return;
            const item = queue[idx];
            const response = await fetchMp3WithFallback(
              item.url,
              effectiveSignal,
              isStale
            );
            if (isStale()) return;

            if (response) {
              await cache.put(item.url, response).catch(() => {});
              knownCachedUrls.add(item.url);
            }

            const rem = remainingBySurah.get(item.surahId);
            if (rem !== undefined) {
              if (rem <= 1) {
                remainingBySurah.delete(item.surahId);
                completedSurahs += 1;
              } else {
                remainingBySurah.set(item.surahId, rem - 1);
              }
            }
            if (completedVerses < totalVerses) {
              completedVerses += 1;
            }
            emitProgress();
          }
        })
      );
      emitProgress(true);
      return isStale() ? 'cancelled' : 'completed';
    }

    const dir = getNativeReciterDir(reciter.id);
    if (!dir.exists) {
      dir.create({ intermediates: true, idempotent: true });
    }

    for (const surah of sortedSurahs) {
      if (isStale()) return 'cancelled';
      const urls = getSurahAudioUrls(reciter.id, surah.id, surah.verses_count);
      for (let i = 0; i < urls.length; i += DOWNLOAD_WORKERS) {
        if (isStale()) return 'cancelled';
        const batch = urls.slice(i, i + DOWNLOAD_WORKERS);
        await Promise.all(
          batch.map(async (url) => {
            if (isStale()) return;
            const destFile = getNativeFileForRemoteUrl(url);
            if (destFile && !destFile.exists) {
              await File.downloadFileAsync(url, destFile, { idempotent: true });
            }
            completedVerses += 1;
          })
        );
        emitProgress();
      }
      completedSurahs += 1;
      emitProgress(true);
    }

    return isStale() ? 'cancelled' : 'completed';
  } catch (err) {
    if (isStale() || (err instanceof Error && err.name === 'AbortError')) {
      return 'cancelled';
    }
    throw err;
  } finally {
    if (wakeLock) {
      wakeLock.release().catch(() => {});
    }
    if (activeDownloadControllers.get(downloadKey) === controller) {
      activeDownloadControllers.delete(downloadKey);
    }
  }
}

export async function downloadSurahOffline(
  reciterId: string,
  surahId: number,
  verseCount: number,
  onProgress?: (progress: ScopedDownloadProgress) => void,
  signal?: AbortSignal
): Promise<'completed' | 'cancelled'> {
  return downloadSurahsOffline(
    reciterId,
    'surah',
    [{ id: surahId, verses_count: verseCount }],
    onProgress,
    signal
  );
}

export async function downloadFullReciterOffline(
  reciterId: string,
  onProgress?: (progress: ScopedDownloadProgress) => void,
  signal?: AbortSignal
): Promise<'completed' | 'cancelled'> {
  return downloadSurahsOffline(
    reciterId,
    'full',
    ALL_SURAHS,
    onProgress,
    signal
  );
}

export async function deleteSurahOffline(
  reciterId: string,
  surahId: number,
  verseCount: number
): Promise<void> {
  if (verseCount <= 0) return;
  knownOfflineSurahs.delete(`${reciterId}:${surahId}`);

  const meta = await loadStoredChapterMeta(reciterId, surahId);
  await AsyncStorage.removeItem(chapterMetaKey(reciterId, surahId)).catch(
    () => {}
  );

  if (Platform.OS === 'web') {
    if (typeof caches === 'undefined') return;
    try {
      const cache = await caches.open(WEB_AUDIO_CACHE_NAME);
      const urls = getSurahAudioUrls(reciterId, surahId, verseCount);
      if (meta?.audioUrl) urls.push(meta.audioUrl);
      for (const u of urls) knownCachedUrls.delete(u);
      await Promise.all(urls.map((url) => cache.delete(url)));
    } catch {
      // Ignore cache delete errors
    }
    return;
  }

  try {
    const chFile = getNativeChapterFile(reciterId, surahId);
    if (chFile.exists) chFile.delete();
    for (let v = 1; v <= verseCount; v++) {
      const file = getNativeVerseFile(reciterId, surahId, v);
      if (file.exists) file.delete();
    }
  } catch {
    // Ignore native delete errors
  }
}

export async function deleteFullReciterOffline(
  reciterId: string
): Promise<void> {
  const reciter = getReciterById(reciterId);

  const metaKeys = ALL_SURAHS.map((s) => chapterMetaKey(reciter.id, s.id));
  const pairs = await AsyncStorage.multiGet(metaKeys).catch(() => []);
  const chapterAudioUrls: string[] = [];
  for (const [, raw] of pairs) {
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw) as StoredChapterAudioMeta;
      if (parsed?.audioUrl) chapterAudioUrls.push(parsed.audioUrl);
    } catch {
      // Ignore parse error
    }
  }
  await AsyncStorage.multiRemove(metaKeys).catch(() => {});
  for (const s of ALL_SURAHS) {
    knownOfflineSurahs.delete(`${reciter.id}:${s.id}`);
  }

  if (Platform.OS === 'web') {
    if (typeof caches === 'undefined') return;
    try {
      const cache = await caches.open(WEB_AUDIO_CACHE_NAME);
      const keys = await cache.keys();
      const prefix = `${reciter.baseUrl}/`;
      const chapterSet = new Set(chapterAudioUrls);
      for (const u of knownCachedUrls) {
        if (u.startsWith(prefix) || chapterSet.has(u)) {
          knownCachedUrls.delete(u);
        }
      }
      await Promise.all(
        keys
          .filter(
            (req) => req.url.startsWith(prefix) || chapterSet.has(req.url)
          )
          .map((req) => cache.delete(req))
      );
    } catch {
      // Ignore cache delete errors
    }
    return;
  }

  try {
    const dir = getNativeReciterDir(reciter.id);
    if (dir.exists) {
      dir.delete();
    }
  } catch {
    // Ignore native dir delete errors
  }
}

export async function getPlayableAudioUri(remoteUrl: string): Promise<string> {
  if (Platform.OS === 'web') {
    revokeActiveAudioObjectUrl();
    if (typeof caches !== 'undefined') {
      try {
        const cache = await caches.open(WEB_AUDIO_CACHE_NAME);
        const cachedResponse =
          (await cache.match(remoteUrl)) ?? (await caches.match(remoteUrl));
        if (cachedResponse) {
          knownCachedUrls.add(remoteUrl);
          const blob = await cachedResponse.blob();
          if (blob.size > 0 && typeof URL !== 'undefined') {
            activeObjectUrl = URL.createObjectURL(blob);
            return activeObjectUrl;
          }
        }
      } catch {
        // Fall back to remoteUrl
      }
    }
    return remoteUrl;
  }

  try {
    const localFile = getNativeFileForRemoteUrl(remoteUrl);
    if (localFile && localFile.exists) {
      return localFile.uri;
    }
  } catch {
    // Fall back to remoteUrl
  }
  return remoteUrl;
}
