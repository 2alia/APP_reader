import type { ReaderThemeMode } from '@/types/quran';

export interface ReaderTheme {
  mode: ReaderThemeMode;
  label: string;
  background: string;
  surface: string;
  surfaceElevated: string;
  textPrimary: string;
  arabicInk: string;
  arabicInkShadow: string;
  textSecondary: string;
  transliterationColor: string;
  translationColor: string;
  studyBlockBg: string;
  studyGuideBar: string;
  studyDivider: string;
  accent: string;
  accentSoft: string;
  activeBarColor: string;
  mushafActiveHighlight: string;
  border: string;
  markerColor: string;
  statusBarStyle: 'dark' | 'light';
}

export const READER_THEMES: Record<ReaderThemeMode, ReaderTheme> = {
  light: {
    mode: 'light',
    label: 'Light',
    background: '#FAF8F5',
    surface: '#FFFFFF',
    surfaceElevated: '#F2EFE9',
    textPrimary: '#111827',
    arabicInk: '#000000',
    arabicInkShadow: 'rgba(0, 0, 0, 0.08)',
    textSecondary: '#66615B',
    transliterationColor: '#2E6F5E',
    translationColor: '#374151',
    studyBlockBg: '#F4F1EA',
    studyGuideBar: 'rgba(46, 111, 94, 0.55)',
    studyDivider: 'rgba(17, 24, 39, 0.08)',
    accent: '#1B6B4A',
    accentSoft: '#E6F2EC',
    activeBarColor: 'rgba(27, 107, 74, 0.45)',
    mushafActiveHighlight: 'rgba(27, 107, 74, 0.06)',
    border: '#E6E0D6',
    markerColor: '#1B6B4A',
    statusBarStyle: 'dark',
  },
  sepia: {
    mode: 'sepia',
    label: 'Paper',
    background: '#F4ECD8',
    surface: '#EFE4CA',
    surfaceElevated: '#E7D9B9',
    textPrimary: '#231A12',
    arabicInk: '#0A0704',
    arabicInkShadow: 'rgba(0, 0, 0, 0.08)',
    textSecondary: '#6E5D4B',
    transliterationColor: '#3B6E5C',
    translationColor: '#4A3E31',
    studyBlockBg: '#EFE6D5',
    studyGuideBar: 'rgba(140, 90, 43, 0.55)',
    studyDivider: 'rgba(35, 26, 18, 0.08)',
    accent: '#8C5A2B',
    accentSoft: '#E5D3B3',
    activeBarColor: 'rgba(140, 90, 43, 0.45)',
    mushafActiveHighlight: 'rgba(140, 90, 43, 0.06)',
    border: '#DDD0B3',
    markerColor: '#8C5A2B',
    statusBarStyle: 'dark',
  },
  dark: {
    mode: 'dark',
    label: 'OLED Dark',
    background: '#000000',
    surface: '#0C0C0C',
    surfaceElevated: '#161616',
    textPrimary: '#F3F4F6',
    arabicInk: '#FFFFFF',
    arabicInkShadow: 'transparent',
    textSecondary: '#9A9A9A',
    transliterationColor: '#74B49B',
    translationColor: '#B0B7C3',
    studyBlockBg: '#121417',
    studyGuideBar: 'rgba(116, 180, 155, 0.55)',
    studyDivider: 'rgba(243, 244, 246, 0.08)',
    accent: '#34D399',
    accentSoft: '#0D2B22',
    activeBarColor: 'rgba(52, 211, 153, 0.45)',
    mushafActiveHighlight: 'rgba(52, 211, 153, 0.06)',
    border: '#1F1F1F',
    markerColor: '#34D399',
    statusBarStyle: 'light',
  },
};
