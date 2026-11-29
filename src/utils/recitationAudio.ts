import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

import { getReciterById } from '@/constants/reciters';
import { ALL_SURAHS } from '@/data/quran';

const WEB_AUDIO_CACHE_NAME = 'quran-audio-v1';
const DOWNLOAD_WORKERS = 6;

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
  scope: 'surah' | 'full'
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
      (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext })
        .AudioContext ??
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
  return getNativeVerseFile(
    reciterId,
    Number(surahStr),
    Number(ayahStr)
  );
}

export async function isSurahCached(
  reciterId: string,
  surahId: number,
  verseCount: number
): Promise<boolean> {
  if (verseCount <= 0) return false;

  if (Platform.OS === 'web') {
    if (typeof caches === 'undefined') return false;
    try {
      const cache = await caches.open(WEB_AUDIO_CACHE_NAME);
      const urls = getSurahAudioUrls(reciterId, surahId, verseCount);
      for (const url of urls) {
        const hit = await cache.match(url);
        if (!hit) return false;
      }
      return true;
    } catch {
      return false;
    }
  }

  try {
    for (let v = 1; v <= verseCount; v++) {
      const file = getNativeVerseFile(reciterId, surahId, v);
      if (!file.exists) return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function downloadSurahOffline(
  reciterId: string,
  surahId: number,
  verseCount: number,
  onProgress?: (percent: number) => void,
  signal?: AbortSignal
): Promise<'completed' | 'cancelled'> {
  if (verseCount <= 0) return 'cancelled';

  const urls = getSurahAudioUrls(reciterId, surahId, verseCount);
  if (surahId > 1 && surahId !== 9) {
    const bismillahUrl = resolveBismillahAudioUrl(reciterId);
    if (!urls.includes(bismillahUrl)) {
      urls.unshift(bismillahUrl);
    }
  }

  const downloadKey = `${reciterId}:surah`;
  const { controller, generation } = createLinkedController(downloadKey, signal);
  const effectiveSignal = controller.signal;

  const isStale = () =>
    effectiveSignal.aborted ||
    downloadGenerationMap.get(downloadKey) !== generation;

  const total = urls.length;
  let completed = 0;
  let lastReportTime = 0;

  const emitProgress = (force = false) => {
    if (isStale()) return;
    const now = Date.now();
    if (!force && completed < total && now - lastReportTime < 100) return;
    lastReportTime = now;
    onProgress?.(Math.min(100, Math.round((completed / total) * 100)));
  };

  if (Platform.OS === 'web') {
    if (typeof caches === 'undefined') {
      activeDownloadControllers.delete(downloadKey);
      return 'cancelled';
    }
    try {
      const cache = await caches.open(WEB_AUDIO_CACHE_NAME);
      const existingKeys = await cache.keys();
      const urlSet = new Set(existingKeys.map((req) => req.url));
      for (const u of urlSet) knownCachedUrls.add(u);

      const queue: string[] = [];
      for (const url of urls) {
        if (urlSet.has(url)) {
          completed += 1;
        } else {
          queue.push(url);
        }
      }

      await new Promise<void>((r) => setTimeout(r, 0));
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
            const url = queue[idx];
            const response = await fetch(url, {
              mode: 'cors',
              signal: effectiveSignal,
            });
            if (isStale()) return;
            if (!response.ok) {
              throw new Error(`Failed to fetch ${url}: ${response.status}`);
            }
            await cache.put(url, response);
            knownCachedUrls.add(url);
            completed += 1;
            emitProgress();
          }
        })
      );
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
      if (activeDownloadControllers.get(downloadKey) === controller) {
        activeDownloadControllers.delete(downloadKey);
      }
    }
  }

  try {
    const dir = getNativeReciterDir(reciterId);
    if (!dir.exists) {
      dir.create({ intermediates: true, idempotent: true });
    }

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
          completed += 1;
          emitProgress();
        })
      );
    }
    return isStale() ? 'cancelled' : 'completed';
  } finally {
    if (activeDownloadControllers.get(downloadKey) === controller) {
      activeDownloadControllers.delete(downloadKey);
    }
  }
}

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

export async function getPlayableAudioUri(remoteUrl: string): Promise<string> {
  if (Platform.OS === 'web') {
    revokeActiveAudioObjectUrl();
    if (typeof caches !== 'undefined') {
      try {
        const cache = await caches.open(WEB_AUDIO_CACHE_NAME);
        const cachedResponse =
          (await cache.match(remoteUrl)) ?? (await caches.match(remoteUrl));
        if (cachedResponse) {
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

export interface FullQuranDownloadProgress {
  surahIndex: number;
  totalSurahs: number;
  percent: number;
}

const TOTAL_QURAN_VERSES = ALL_SURAHS.reduce(
  (sum, s) => sum + s.verses_count,
  0
);

export async function isFullQuranCached(reciterId: string): Promise<boolean> {
  const reciter = getReciterById(reciterId);

  if (Platform.OS === 'web') {
    if (typeof caches === 'undefined') return false;
    try {
      const cache = await caches.open(WEB_AUDIO_CACHE_NAME);
      const keys = await cache.keys();
      const urlSet = new Set(keys.map((req) => req.url));
      for (const surah of ALL_SURAHS) {
        for (let v = 1; v <= surah.verses_count; v++) {
          if (!urlSet.has(resolveVerseAudioUrl(reciter.id, surah.id, v))) {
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
    const entries = dir.list();
    if (entries.length < TOTAL_QURAN_VERSES) return false;
    for (const surah of ALL_SURAHS) {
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

export async function downloadFullQuranOffline(
  reciterId: string,
  onProgress?: (progress: FullQuranDownloadProgress) => void,
  signal?: AbortSignal
): Promise<'completed' | 'cancelled'> {
  const reciter = getReciterById(reciterId);
  const totalSurahs = ALL_SURAHS.length;
  const downloadKey = `${reciter.id}:full`;
  const { controller, generation } = createLinkedController(downloadKey, signal);
  const effectiveSignal = controller.signal;
  let completedVerses = 0;
  let lastReportTime = 0;

  const isStale = () =>
    effectiveSignal.aborted ||
    downloadGenerationMap.get(downloadKey) !== generation;

  if (Platform.OS === 'web') {
    if (typeof caches === 'undefined') {
      activeDownloadControllers.delete(downloadKey);
      return 'cancelled';
    }
    let wakeLock: { release: () => Promise<void> } | null = null;
    try {
      const cache = await caches.open(WEB_AUDIO_CACHE_NAME);
      const existingKeys = await cache.keys();
      const urlSet = new Set(existingKeys.map((req) => req.url));
      for (const u of urlSet) knownCachedUrls.add(u);

      const queue: Array<{ surahIndex: number; url: string }> = [];
      for (let sIdx = 0; sIdx < totalSurahs; sIdx++) {
        const surah = ALL_SURAHS[sIdx];
        for (let v = 1; v <= surah.verses_count; v++) {
          const url = resolveVerseAudioUrl(reciter.id, surah.id, v);
          if (urlSet.has(url)) {
            completedVerses += 1;
          } else {
            queue.push({ surahIndex: sIdx + 1, url });
          }
        }
      }

      await new Promise<void>((r) => setTimeout(r, 0));
      if (isStale()) return 'cancelled';

      if (queue.length === 0) {
        onProgress?.({ surahIndex: totalSurahs, totalSurahs, percent: 100 });
        return 'completed';
      }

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
        if (nav?.wakeLock) {
          wakeLock = await nav.wakeLock.request('screen');
        }
      } catch {
        // Wake Lock not supported or rejected; continue download normally
      }

      let nextIndex = 0;

      const reportProgress = (surahIndex: number, force = false) => {
        if (isStale()) return;
        const now = Date.now();
        if (!force && completedVerses < TOTAL_QURAN_VERSES && now - lastReportTime < 100) {
          return;
        }
        lastReportTime = now;
        const pct = Math.min(
          100,
          Math.round((completedVerses / TOTAL_QURAN_VERSES) * 100)
        );
        onProgress?.({ surahIndex, totalSurahs, percent: pct });
      };

      reportProgress(queue[0].surahIndex, true);

      const workerCount = Math.min(DOWNLOAD_WORKERS, queue.length);
      await Promise.all(
        Array.from({ length: workerCount }, async () => {
          while (true) {
            if (isStale()) return;
            const idx = nextIndex++;
            if (idx >= queue.length) return;
            const item = queue[idx];
            const response = await fetch(item.url, {
              mode: 'cors',
              signal: effectiveSignal,
            });
            if (isStale()) return;
            if (!response.ok) {
              throw new Error(`Failed to fetch ${item.url}: ${response.status}`);
            }
            await cache.put(item.url, response);
            knownCachedUrls.add(item.url);
            completedVerses += 1;
            reportProgress(item.surahIndex);
          }
        })
      );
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

    for (let sIdx = 0; sIdx < totalSurahs; sIdx++) {
      if (isStale()) return 'cancelled';
      const surah = ALL_SURAHS[sIdx];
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
        if (isStale()) return 'cancelled';
        onProgress?.({
          surahIndex: sIdx + 1,
          totalSurahs,
          percent: Math.min(
            100,
            Math.round((completedVerses / TOTAL_QURAN_VERSES) * 100)
          ),
        });
      }
    }

    return isStale() ? 'cancelled' : 'completed';
  } finally {
    if (activeDownloadControllers.get(downloadKey) === controller) {
      activeDownloadControllers.delete(downloadKey);
    }
  }
}

export async function deleteFullQuranOffline(reciterId: string): Promise<void> {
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

export const isFullReciterCached = isFullQuranCached;
export const downloadFullReciterOffline = downloadFullQuranOffline;
export const deleteFullReciterOffline = deleteFullQuranOffline;
