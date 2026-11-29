import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

import { getReciterById } from '@/constants/reciters';
import { ALL_SURAHS } from '@/data/quran';
import type { Surah } from '@/types/quran';

const WEB_AUDIO_CACHE_NAME = 'quran-audio-v1';
const DOWNLOAD_WORKERS = 16;

export type DownloadScope = 'surah' | 'juz_amma' | 'full';

export interface ScopedDownloadProgress {
  completedVerses: number;
  totalVerses: number;
  completedSurahs: number;
  totalSurahs: number;
  percent: number;
}

export interface FullQuranDownloadProgress {
  surahIndex: number;
  totalSurahs: number;
  percent: number;
}

let activeObjectUrl: string | null = null;
let webAudioUnlocked = false;
const knownCachedUrls = new Set<string>();
const activeDownloadControllers = new Map<string, AbortController>();
const downloadGenerationMap = new Map<string, number>();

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

async function fetchWithTimeoutAndCorsFallback(
  url: string,
  userSignal: AbortSignal,
  isStale: () => boolean
): Promise<Response | null> {
  const attemptFetch = async (mode: RequestMode): Promise<Response> => {
    const timeoutController = new AbortController();
    const timer = setTimeout(() => timeoutController.abort(), 8000);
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
  };

  try {
    return await attemptFetch('cors');
  } catch (err) {
    if (isStale() || userSignal.aborted) return null;
    // Retry with no-cors fallback (handles CORS restrictions on iOS/Android web)
    try {
      return await attemptFetch('no-cors');
    } catch {
      return null;
    }
  }
}

export async function isSurahsSetCached(
  reciterId: string,
  surahs: Array<Pick<Surah, 'id' | 'verses_count'>>
): Promise<boolean> {
  const reciter = getReciterById(reciterId);
  if (surahs.length === 0) return false;

  if (Platform.OS === 'web') {
    if (typeof caches === 'undefined') return false;
    try {
      const cache = await caches.open(WEB_AUDIO_CACHE_NAME);
      const keys = await cache.keys();
      const cachedSet = new Set(keys.map((req) => req.url));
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

export const JUZ_AMMA_SURAHS = ALL_SURAHS.filter((s) => s.id >= 78);

export async function isJuzAmmaCached(reciterId: string): Promise<boolean> {
  return isSurahsSetCached(reciterId, JUZ_AMMA_SURAHS);
}

export async function isFullReciterCached(reciterId: string): Promise<boolean> {
  return isSurahsSetCached(reciterId, ALL_SURAHS);
}

export const isFullQuranCached = isFullReciterCached;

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
  if (totalVerses <= 0) {
    activeDownloadControllers.delete(downloadKey);
    return 'cancelled';
  }

  let completedVerses = 0;
  let completedSurahs = 0;
  let lastReportTime = 0;

  const emitProgress = (force = false) => {
    if (isStale()) return;
    const now = Date.now();
    if (!force && completedVerses < totalVerses && now - lastReportTime < 100) {
      return;
    }
    lastReportTime = now;
    onProgress?.({
      completedVerses,
      totalVerses,
      completedSurahs,
      totalSurahs,
      percent: Math.min(100, Math.round((completedVerses / totalVerses) * 100)),
    });
  };

  if (Platform.OS === 'web') {
    if (typeof caches === 'undefined') {
      activeDownloadControllers.delete(downloadKey);
      return 'cancelled';
    }
    let wakeLock: { release: () => Promise<void> } | null = null;
    try {
      // Fire-and-forget Wake Lock (never await before starting workers)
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
        // Ignore unsupported Wake Lock
      }

      emitProgress(true);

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

      if (
        sortedSurahs.some((s) => s.id > 1 && s.id !== 9) &&
        !knownCachedUrls.has(resolveBismillahAudioUrl(reciter.id))
      ) {
        const bUrl = resolveBismillahAudioUrl(reciter.id);
        if (!queue.some((q) => q.url === bUrl)) {
          queue.unshift({ surahId: 1, url: bUrl });
        }
      }

      if (isStale()) return 'cancelled';

      if (queue.length === 0) {
        emitProgress(true);
        return 'completed';
      }

      emitProgress(true);

      let nextIdx = 0;
      const workerCount = Math.min(DOWNLOAD_WORKERS, queue.length);
      await Promise.all(
        Array.from({ length: workerCount }, async () => {
          while (true) {
            if (isStale()) return;
            const idx = nextIdx++;
            if (idx >= queue.length) return;
            const item = queue[idx];
            const response = await fetchWithTimeoutAndCorsFallback(
              item.url,
              effectiveSignal,
              isStale
            );
            if (isStale()) return;

            if (response) {
              try {
                await cache.put(item.url, response);
                knownCachedUrls.add(item.url);
              } catch {
                // Ignore cache.put failure for individual verse
              }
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
    } catch (err) {
      if (
        isStale() ||
        (err instanceof Error && err.name === 'AbortError')
      ) {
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

  try {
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
  } finally {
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

export async function downloadJuzAmmaOffline(
  reciterId: string,
  onProgress?: (progress: ScopedDownloadProgress) => void,
  signal?: AbortSignal
): Promise<'completed' | 'cancelled'> {
  return downloadSurahsOffline(
    reciterId,
    'juz_amma',
    JUZ_AMMA_SURAHS,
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

export const downloadFullQuranOffline = downloadFullReciterOffline;

export async function deleteSurahOffline(
  reciterId: string,
  surahId: number,
  verseCount: number
): Promise<void> {
  if (verseCount <= 0) return;

  if (Platform.OS === 'web') {
    if (typeof caches === 'undefined') return;
    try {
      const cache = await caches.open(WEB_AUDIO_CACHE_NAME);
      const urls = getSurahAudioUrls(reciterId, surahId, verseCount);
      for (const u of urls) knownCachedUrls.delete(u);
      await Promise.all(urls.map((url) => cache.delete(url)));
    } catch {
      // Ignore cache delete errors
    }
    return;
  }

  try {
    for (let v = 1; v <= verseCount; v++) {
      const file = getNativeVerseFile(reciterId, surahId, v);
      if (file.exists) {
        file.delete();
      }
    }
  } catch {
    // Ignore native file delete errors
  }
}

export async function deleteJuzAmmaOffline(reciterId: string): Promise<void> {
  for (const surah of JUZ_AMMA_SURAHS) {
    await deleteSurahOffline(reciterId, surah.id, surah.verses_count);
  }
}

export async function deleteFullReciterOffline(
  reciterId: string
): Promise<void> {
  const reciter = getReciterById(reciterId);

  if (Platform.OS === 'web') {
    if (typeof caches === 'undefined') return;
    try {
      const cache = await caches.open(WEB_AUDIO_CACHE_NAME);
      const keys = await cache.keys();
      const prefix = `${reciter.baseUrl}/`;
      for (const u of knownCachedUrls) {
        if (u.startsWith(prefix)) knownCachedUrls.delete(u);
      }
      await Promise.all(
        keys
          .filter((req) => req.url.startsWith(prefix))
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

export const deleteFullQuranOffline = deleteFullReciterOffline;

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
