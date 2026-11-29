# Project Rules: Dual-Script Quran Reader (React Native + Expo)

## Tech Stack
- Use React Native with Expo (TypeScript) and Expo Router.
- Use `expo-font` to load custom Arabic/Quranic `.ttf` fonts.
- Store Quran JSON data locally in `assets/data/` for 100% offline support.

## Quran Text & Typography Rules
- NEVER modify, auto-format, or strip diacritics (Tashkeel) from Arabic Quran JSON files.
- Always enforce `writingDirection: 'rtl'` and `textAlign: 'right'` on Quranic verse containers.
- Maintain generous `lineHeight` (at least 1.9x–2.2x of `fontSize`) so upper and lower diacritics (Fatha, Kasra, Maddah, Khadi Zabar, Ulta Pesh) never clip or overlap.
- Support two distinct script modes:
  1. `uthmani` -> renders `text_uthmani` using the Uthmani Hafs font.
  2. `indopak` -> renders `text_indopak` using the Indo-Pak font.
