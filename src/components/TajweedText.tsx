import React, { useMemo } from 'react';
import type { ReactNode } from 'react';
import { StyleSheet, Text, type StyleProp, type TextStyle } from 'react-native';

import type { ScriptMode } from '@/types/quran';
import tajweedMap from '../../assets/data/tajweed.json';

const TAJWEED_VERSES = tajweedMap as Record<string, string>;

export function getTajweedVerseText(
  surahId: number,
  verseNumber: number
): string | undefined {
  return TAJWEED_VERSES[`${surahId}:${verseNumber}`];
}

export function getTajweedRuleColor(
  code: string,
  isDark: boolean
): string | undefined {
  switch (code) {
    // Ghunnah / Ikhfa / Iqlab (Nasalization) in Uthmani bracket tags
    case 'g':
    case 'f':
    case 'c':
    case 'i':
      return isDark ? '#4ADE80' : '#16A34A';

    // Indo-Pak specific Iqlab
    case 'iqlab':
      return isDark ? '#C084FC' : '#9333EA';

    // Idgham (Merging)
    case 'a':
    case 'u':
    case 'd':
    case 'b':
    case 'w':
    case 'idgham':
      return isDark ? '#2DD4BF' : '#0D9488';

    // Qalqalah (Echoing bounce)
    case 'q':
      return isDark ? '#FBBF24' : '#D97706';

    // Madd Normal / Permissible (Prolongation 2–4)
    case 'n':
    case 'p':
    case 'madd':
      return isDark ? '#60A5FA' : '#2563EB';

    // Madd Obligatory / Necessary (Prolongation 4–6)
    case 'o':
    case 'm':
      return isDark ? '#C084FC' : '#9333EA';

    // Silent / Hamzat Wasl / Lam Shamsiyyah
    case 'h':
    case 's':
    case 'l':
      return isDark ? '#6B7280' : '#9CA3AF';

    default:
      return undefined;
  }
}

type TajweedNode =
  | { type: 'text'; text: string }
  | { type: 'rule'; code: string; children: TajweedNode[] };

const TOKEN_OPEN_RE = /^\[([a-zA-Z]+)(?::\d+)?\[/;

export function parseTajweedText(input: string): TajweedNode[] {
  const root: TajweedNode[] = [];
  const stack: Array<{ code: string; children: TajweedNode[] }> = [];

  const currentChildren = () =>
    stack.length > 0 ? stack[stack.length - 1].children : root;

  const pushText = (chunk: string) => {
    if (!chunk) return;
    const list = currentChildren();
    const last = list[list.length - 1];
    if (last && last.type === 'text') {
      last.text += chunk;
    } else {
      list.push({ type: 'text', text: chunk });
    }
  };

  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (ch === '[') {
      const match = TOKEN_OPEN_RE.exec(input.slice(i));
      if (match) {
        stack.push({ code: match[1], children: [] });
        i += match[0].length;
        continue;
      }
    } else if (ch === ']' && stack.length > 0) {
      const frame = stack.pop()!;
      currentChildren().push({
        type: 'rule',
        code: frame.code,
        children: frame.children,
      });
      i += 1;
      continue;
    }

    pushText(ch);
    i += 1;
  }

  while (stack.length > 0) {
    const frame = stack.pop()!;
    currentChildren().push({
      type: 'rule',
      code: frame.code,
      children: frame.children,
    });
  }

  return root;
}

// ---------------------------------------------------------------------------
// Indo-Pak deterministic rule-based Tajweed tokenizer
// ---------------------------------------------------------------------------

const COMBINING_MARK_RE = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/;
const ARABIC_LETTER_RE = /[\u0621-\u064A\u066E-\u066F\u0671-\u06D3\u06D5]/;
const NON_LEFT_JOINING_LETTERS = new Set([
  'ا',
  'أ',
  'إ',
  'آ',
  'ٱ',
  'د',
  'ذ',
  'ر',
  'ز',
  'و',
  'ؤ',
  'ة',
  'ى',
  'ء',
]);

const IDGHAM_LETTERS = new Set(['ي', 'ر', 'م', 'ل', 'و', 'ن']);
const IKHFA_LETTERS = new Set([
  'ت',
  'ث',
  'ج',
  'د',
  'ذ',
  'ز',
  'س',
  'ش',
  'ص',
  'ض',
  'ط',
  'ظ',
  'ف',
  'ق',
  'ك',
]);
const QALQALAH_LETTERS = new Set(['ق', 'ط', 'ب', 'ج', 'د']);

const SHADDAH = '\u0651';
const SUKUN = '\u0652';
const INDOPAK_JAZM = '\u06E1';
const MADDAH = '\u0653';
const STANDING_ALIF = '\u0670';
const TANWEEN_MARKS = ['\u064B', '\u064C', '\u064D']; // ً ٌ ٍ

interface Cluster {
  base: string;
  marks: string;
  raw: string;
  isArabicLetter: boolean;
}

function splitClusters(text: string): Cluster[] {
  const clusters: Cluster[] = [];
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (COMBINING_MARK_RE.test(ch) && clusters.length > 0) {
      const prev = clusters[clusters.length - 1];
      prev.marks += ch;
      prev.raw += ch;
    } else {
      clusters.push({
        base: ch,
        marks: '',
        raw: ch,
        isArabicLetter: ARABIC_LETTER_RE.test(ch),
      });
    }
  }
  return clusters;
}

function findNextArabicLetter(
  clusters: Cluster[],
  fromIndex: number,
  skipSilentFathatanAlif: boolean
): string | null {
  let skippedAlif = false;
  for (let j = fromIndex + 1; j < clusters.length; j++) {
    const c = clusters[j];
    if (!c.isArabicLetter) continue;
    if (
      skipSilentFathatanAlif &&
      !skippedAlif &&
      (c.base === 'ا' || c.base === 'ى') &&
      c.marks === ''
    ) {
      skippedAlif = true;
      continue;
    }
    return c.base;
  }
  return null;
}

export function parseIndoPakTajweed(text: string): TajweedNode[] {
  const clusters = splitClusters(text);
  const segments: Array<{ code: string | null; text: string }> = [];

  for (let i = 0; i < clusters.length; i++) {
    const c = clusters[i];
    let code: string | null = null;

    if (c.isArabicLetter) {
      const hasShaddah = c.marks.includes(SHADDAH);
      const hasSukun =
        c.marks.includes(SUKUN) || c.marks.includes(INDOPAK_JAZM);
      const hasTanween = TANWEEN_MARKS.some((t) => c.marks.includes(t));
      const hasMadd =
        c.marks.includes(MADDAH) || c.marks.includes(STANDING_ALIF);

      // 1. Ghunnah: نّ or مّ with Shaddah
      if ((c.base === 'ن' || c.base === 'م') && hasShaddah) {
        code = 'g';
      }
      // 2. Noon Sakinah or Tanween -> Iqlab / Idgham / Ikhfa
      else if ((c.base === 'ن' && hasSukun) || hasTanween) {
        const hasFathatan = c.marks.includes('\u064B');
        const nextLetter = findNextArabicLetter(clusters, i, hasFathatan);
        if (nextLetter === 'ب') {
          code = 'iqlab';
        } else if (nextLetter && IDGHAM_LETTERS.has(nextLetter)) {
          code = 'idgham';
        } else if (nextLetter && IKHFA_LETTERS.has(nextLetter)) {
          code = 'f';
        }
      }
      // 3. Qalqalah: ق ط ب ج د with jazm/sukun
      else if (QALQALAH_LETTERS.has(c.base) && hasSukun) {
        code = 'q';
      }
      // 4. Madd: Maddah or Standing Alif
      else if (hasMadd) {
        code = 'madd';
      }
      // 5. Silent Hamzat Wasl & Lam Shamsiyyah
      else if (c.base === 'ٱ') {
        code = 'h';
      } else if (
        c.base === 'ا' &&
        c.marks === '' &&
        i > 0 &&
        !clusters[i - 1].isArabicLetter &&
        clusters[i + 1]?.isArabicLetter &&
        (clusters[i + 1].base === 'ل' ||
          clusters[i + 1].marks.includes(SUKUN) ||
          clusters[i + 1].marks.includes(INDOPAK_JAZM) ||
          clusters[i + 1].marks.includes(SHADDAH))
      ) {
        code = 'h';
      } else if (
        c.base === 'ل' &&
        c.marks === '' &&
        i > 0 &&
        (clusters[i - 1].base === 'ا' || clusters[i - 1].base === 'ٱ') &&
        clusters[i + 1]?.marks.includes(SHADDAH)
      ) {
        code = 'l';
      }
    }

    const last = segments[segments.length - 1];
    if (last && last.code === code) {
      last.text += c.raw;
    } else {
      segments.push({ code, text: c.raw });
    }
  }

  return segments.map((seg) =>
    seg.code
      ? { type: 'rule', code: seg.code, children: [{ type: 'text', text: seg.text }] }
      : { type: 'text', text: seg.text }
  );
}

// ---------------------------------------------------------------------------
// Flatten & apply Zero-Width Joiners (\u200D) across mid-word span splits
// ---------------------------------------------------------------------------

interface FlatSpan {
  text: string;
  color?: string;
}

function flattenNodes(
  nodes: TajweedNode[],
  isDark: boolean,
  inheritedColor?: string
): FlatSpan[] {
  const out: FlatSpan[] = [];
  for (const node of nodes) {
    if (node.type === 'text') {
      if (node.text) {
        const last = out[out.length - 1];
        if (last && last.color === inheritedColor) {
          last.text += node.text;
        } else {
          out.push({ text: node.text, color: inheritedColor });
        }
      }
    } else {
      const nextColor = getTajweedRuleColor(node.code, isDark) ?? inheritedColor;
      const childSpans = flattenNodes(node.children, isDark, nextColor);
      for (const s of childSpans) {
        const last = out[out.length - 1];
        if (last && last.color === s.color) {
          last.text += s.text;
        } else {
          out.push(s);
        }
      }
    }
  }
  return out;
}

function getLastBaseChar(str: string): string | null {
  for (let i = str.length - 1; i >= 0; i--) {
    const ch = str[i];
    if (!COMBINING_MARK_RE.test(ch) && ch !== '\u200D') {
      return ch;
    }
  }
  return null;
}

function getFirstBaseChar(str: string): string | null {
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (!COMBINING_MARK_RE.test(ch) && ch !== '\u200D') {
      return ch;
    }
  }
  return null;
}

const ZWJ = '\u200D';

const LEADING_MARKS_RE = /^[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]+/;
const TRAILING_LAM_CLUSTER_RE =
  /(ل[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]*)$/;
const LEADING_ALIF_CLUSTER_RE =
  /^([\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]*(?:[اأإآٱىٲ]|ـ\u0670)[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]*)/;

function preserveLigaturesAndMarks(spans: FlatSpan[]): FlatSpan[] {
  if (spans.length <= 1) return spans;
  const work = spans.map((s) => ({ ...s }));

  for (let i = 0; i < work.length - 1; i++) {
    const left = work[i];
    const right = work[i + 1];
    if (!left.text || !right.text) continue;

    const lamMatch = TRAILING_LAM_CLUSTER_RE.exec(left.text);
    const alifMatch = LEADING_ALIF_CLUSTER_RE.exec(right.text);

    if (lamMatch && alifMatch) {
      if (right.color !== undefined) {
        // Move ل + its diacritics into the colored Alif/Madd span so ل + ا ligature stays intact
        left.text = left.text.slice(0, left.text.length - lamMatch[1].length);
        right.text = lamMatch[1] + right.text;
        continue;
      } else if (left.color !== undefined) {
        // Move the Alif form + its diacritics into the colored ل span
        left.text = left.text + alifMatch[1];
        right.text = right.text.slice(alifMatch[1].length);
        continue;
      }
    }

    // Never leave a combining diacritic stranded at the start of a span
    const marksMatch = LEADING_MARKS_RE.exec(right.text);
    if (marksMatch) {
      left.text = left.text + marksMatch[0];
      right.text = right.text.slice(marksMatch[0].length);
    }
  }

  // Drop empty spans and merge any adjacent spans with identical color
  const merged: FlatSpan[] = [];
  for (const s of work) {
    if (!s.text) continue;
    const prev = merged[merged.length - 1];
    if (prev && prev.color === s.color) {
      prev.text += s.text;
    } else {
      merged.push(s);
    }
  }
  return merged;
}

function applyMidWordZwj(spans: FlatSpan[]): FlatSpan[] {
  if (spans.length <= 1) return spans;
  const result = spans.map((s) => ({ ...s }));

  for (let i = 0; i < result.length - 1; i++) {
    const left = result[i];
    const right = result[i + 1];
    const leftBase = getLastBaseChar(left.text);
    const rightBase = getFirstBaseChar(right.text);

    if (
      leftBase &&
      rightBase &&
      ARABIC_LETTER_RE.test(leftBase) &&
      ARABIC_LETTER_RE.test(rightBase) &&
      !NON_LEFT_JOINING_LETTERS.has(leftBase)
    ) {
      if (!left.text.endsWith(ZWJ)) {
        left.text = left.text + ZWJ;
      }
      if (!right.text.startsWith(ZWJ)) {
        right.text = ZWJ + right.text;
      }
    }
  }

  return result;
}

interface TajweedTextProps {
  surahId: number;
  verseNumber: number;
  scriptMode: ScriptMode;
  fallbackText: string;
  isDark: boolean;
  style?: StyleProp<TextStyle>;
  fontFamily?: string;
  fontSize?: number;
  lineHeight?: number;
  inline?: boolean;
  selectable?: boolean;
  trailing?: ReactNode;
}

export function TajweedText({
  surahId,
  verseNumber,
  scriptMode,
  fallbackText,
  isDark,
  style,
  fontFamily,
  fontSize,
  lineHeight,
  inline = false,
  selectable = true,
  trailing,
}: TajweedTextProps) {
  const flatStyle = useMemo(() => StyleSheet.flatten(style), [style]);
  const resolvedFontFamily = fontFamily ?? flatStyle?.fontFamily;
  const resolvedFontSize = fontSize ?? flatStyle?.fontSize;
  const resolvedLineHeight = lineHeight ?? flatStyle?.lineHeight;

  const spanMetricsStyle = useMemo<TextStyle>(
    () => ({
      ...(resolvedFontFamily ? { fontFamily: resolvedFontFamily } : {}),
      ...(resolvedFontSize ? { fontSize: resolvedFontSize } : {}),
      ...(resolvedLineHeight ? { lineHeight: resolvedLineHeight } : {}),
      letterSpacing: 0,
      includeFontPadding: true,
    }),
    [resolvedFontFamily, resolvedFontSize, resolvedLineHeight]
  );

  const rawUthmaniTajweed =
    scriptMode === 'uthmani'
      ? getTajweedVerseText(surahId, verseNumber)
      : undefined;

  const spans = useMemo(() => {
    const nodes =
      scriptMode === 'indopak'
        ? parseIndoPakTajweed(fallbackText)
        : rawUthmaniTajweed
          ? parseTajweedText(rawUthmaniTajweed)
          : null;

    if (!nodes) return null;
    const flat = flattenNodes(nodes, isDark);
    const preserved = preserveLigaturesAndMarks(flat);
    return applyMidWordZwj(preserved);
  }, [scriptMode, fallbackText, rawUthmaniTajweed, isDark]);

  const content = spans
    ? spans.map((span, idx) =>
        span.color ? (
          <Text
            key={`${surahId}:${verseNumber}-${idx}`}
            style={[spanMetricsStyle, { color: span.color }]}
          >
            {span.text}
          </Text>
        ) : (
          span.text
        )
      )
    : fallbackText;

  if (inline) {
    return (
      <>
        {content}
        {trailing}
      </>
    );
  }

  return (
    <Text
      selectable={selectable}
      style={[
        {
          writingDirection: 'rtl',
          letterSpacing: 0,
          includeFontPadding: true,
        },
        style,
      ]}
    >
      {content}
      {trailing}
    </Text>
  );
}
