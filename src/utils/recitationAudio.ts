import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

import { getReciterById } from '@/constants/reciters';

const WEB_AUDIO_CACHE_NAME = 'quran-audio-v1';
const DOWNLOAD_BATCH_SIZE = 4;

let activeObjectUrl: string | null = null;
let webAudioUnlocked = false;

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
  onProgress?: (percent: number) => void
): Promise<boolean> {
  if (verseCount <= 0) return false;

  const urls = getSurahAudioUrls(reciterId, surahId, verseCount);
  if (surahId > 1 && surahId !== 9) {
    const bismillahUrl = resolveBismillahAudioUrl(reciterId);
    if (!urls.includes(bismillahUrl)) {
      urls.unshift(bismillahUrl);
    }
  }

  const total = urls.length;
  let completed = 0;
  onProgress?.(0);

  if (Platform.OS === 'web') {
    if (typeof caches === 'undefined') return false;
    const cache = await caches.open(WEB_AUDIO_CACHE_NAME);

    for (let i = 0; i < urls.length; i += DOWNLOAD_BATCH_SIZE) {
      const batch = urls.slice(i, i + DOWNLOAD_BATCH_SIZE);
      await Promise.all(
        batch.map(async (url) => {
          const existing = await cache.match(url);
          if (!existing) {
            const response = await fetch(url, { mode: 'cors' });
            if (!response.ok) {
              throw new Error(`Failed to fetch ${url}: ${response.status}`);
            }
            await cache.put(url, response);
          }
          completed += 1;
          onProgress?.(Math.min(100, Math.round((completed / total) * 100)));
        })
      );
    }
    return true;
  }

  const dir = getNativeReciterDir(reciterId);
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }

  for (let i = 0; i < urls.length; i += DOWNLOAD_BATCH_SIZE) {
    const batch = urls.slice(i, i + DOWNLOAD_BATCH_SIZE);
    await Promise.all(
      batch.map(async (url) => {
        const destFile = getNativeFileForRemoteUrl(url);
        if (destFile && !destFile.exists) {
          await File.downloadFileAsync(url, destFile, { idempotent: true });
        }
        completed += 1;
        onProgress?.(Math.min(100, Math.round((completed / total) * 100)));
      })
    );
  }
  return true;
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
