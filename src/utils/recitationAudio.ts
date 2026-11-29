import { Platform } from 'react-native';

import { getReciterById } from '@/constants/reciters';

let webAudioUnlocked = false;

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

export function getVerseAudioUrl(
  reciterId: string,
  surahId: number,
  ayahNumber: number
): string {
  const reciter = getReciterById(reciterId);
  const paddedSurah = String(surahId).padStart(3, '0');
  const paddedAya = String(ayahNumber).padStart(3, '0');
  return `${reciter.baseUrl}/${paddedSurah}${paddedAya}.mp3`;
}

export const resolveVerseAudioUrl = getVerseAudioUrl;

export function resolveBismillahAudioUrl(reciterId: string): string {
  return getVerseAudioUrl(reciterId, 1, 1);
}

export function getTranslationAudioUrl(
  mode: 'english' | 'urdu',
  surahId: number,
  ayahNumber: number
): string {
  const paddedSurah = String(surahId).padStart(3, '0');
  const paddedAya = String(ayahNumber).padStart(3, '0');
  if (mode === 'urdu') {
    return `https://everyayah.com/data/translations/urdu_shamshad_ali_khan_46kbps/${paddedSurah}${paddedAya}.mp3`;
  }
  return `https://everyayah.com/data/English/Sahih_Intnl_Ibrahim_Walk_192kbps/${paddedSurah}${paddedAya}.mp3`;
}

export function getEnglishTranslationAudioUrl(
  surahId: number,
  ayahNumber: number
): string {
  return getTranslationAudioUrl('english', surahId, ayahNumber);
}
