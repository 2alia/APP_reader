import { getReciterById } from '@/constants/reciters';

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
