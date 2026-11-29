export interface Reciter {
  id: string;
  name: string;
  arabicName: string;
  origin: string;
  baseUrl: string;
  quranicAudioFolder?: string;
}

export const RECITERS: Reciter[] = [
  {
    id: 'Alafasy_128kbps',
    name: 'Mishary Rashid Alafasy',
    arabicName: 'مشاري راشد العفاسي',
    origin: 'Kuwait • Murattal (128 kbps)',
    baseUrl: 'https://everyayah.com/data/Alafasy_128kbps',
    quranicAudioFolder: 'mishaari_raashid_al_3afaasee',
  },
  {
    id: 'Husary_128kbps',
    name: 'Mahmoud Khalil Al-Husary',
    arabicName: 'محمود خليل الحصري',
    origin: 'Egypt • Murattal (128 kbps)',
    baseUrl: 'https://everyayah.com/data/Husary_128kbps',
    quranicAudioFolder: 'mahmood_khaleel_al-husaree',
  },
  {
    id: 'Minshawy_Murattal_128kbps',
    name: 'Mohamed Siddiq Al-Minshawi',
    arabicName: 'محمد صديق المنشاوي',
    origin: 'Egypt • Murattal (128 kbps)',
    baseUrl: 'https://everyayah.com/data/Minshawy_Murattal_128kbps',
    quranicAudioFolder: 'muhammad_siddeeq_al-minshaawee',
  },
  {
    id: 'Abdul_Basit_Murattal_192kbps',
    name: 'Abdul Basit Abdus-Samad',
    arabicName: 'عبد الباسط عبد الصمد',
    origin: 'Egypt • Murattal (192 kbps)',
    baseUrl: 'https://everyayah.com/data/Abdul_Basit_Murattal_192kbps',
    quranicAudioFolder: 'abdul_basit_murattal',
  },
  {
    id: 'Abdurrahmaan_As-Sudais_192kbps',
    name: 'Abdul Rahman Al-Sudais',
    arabicName: 'عبد الرحمن السديس',
    origin: 'Saudi Arabia • Haramain (192 kbps)',
    baseUrl: 'https://everyayah.com/data/Abdurrahmaan_As-Sudais_192kbps',
    quranicAudioFolder: 'abdurrahmaan_as-sudays',
  },
  {
    id: 'MaherAlMuaiqly128kbps',
    name: 'Maher Al-Muaiqly',
    arabicName: 'ماهر المعيقلي',
    origin: 'Saudi Arabia • Haramain (128 kbps)',
    baseUrl: 'https://everyayah.com/data/MaherAlMuaiqly128kbps',
    quranicAudioFolder: 'maher_256',
  },
  {
    id: 'Yasser_Ad-Dussary_128kbps',
    name: 'Yasser Al-Dosari',
    arabicName: 'ياسر الدوسري',
    origin: 'Saudi Arabia • Haramain (128 kbps)',
    baseUrl: 'https://everyayah.com/data/Yasser_Ad-Dussary_128kbps',
  },
  {
    id: 'Muhammad_Ayyoub_128kbps',
    name: 'Muhammad Ayyub',
    arabicName: 'محمد أيوب',
    origin: 'Saudi Arabia • Murattal (128 kbps)',
    baseUrl: 'https://everyayah.com/data/Muhammad_Ayyoub_128kbps',
  },
];

export const DEFAULT_RECITER_ID = 'Alafasy_128kbps';

export const PLAYBACK_SPEEDS = [0.75, 1, 1.25, 1.5] as const;
export type PlaybackSpeed = (typeof PLAYBACK_SPEEDS)[number];

export function getReciterById(id: string): Reciter {
  return RECITERS.find((r) => r.id === id) ?? RECITERS[0];
}

export function buildEveryAyahUrl(
  reciterId: string,
  surahId: number,
  verseNumber: number
): string {
  const reciter = getReciterById(reciterId);
  const surah3 = String(surahId).padStart(3, '0');
  const ayah3 = String(verseNumber).padStart(3, '0');
  return `${reciter.baseUrl}/${surah3}${ayah3}.mp3`;
}
