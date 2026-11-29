import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TajweedText } from '@/components/TajweedText';
import type { ReaderTheme } from '@/constants/readerThemes';
import {
  BISMILLAH_INDOPAK,
  BISMILLAH_UTHMANI,
  formatVerseMarker,
  getAllMushafPages,
  getArabicLineHeight,
  getFontFamilyForScript,
  getScriptTypography,
  getVerseText,
  toArabicIndic,
} from '@/data/quran';
import { ZOOMED_FONT_SIZE } from '@/lib/storage';
import type { MushafPage, ScriptMode } from '@/types/quran';

interface MushafPagerProps {
  initialPageNumber: number;
  jumpToPageRequest?: { pageNumber: number; nonce: number } | null;
  scriptMode: ScriptMode;
  tajweedEnabled?: boolean;
  theme: ReaderTheme;
  fontSize: number;
  activePlayingSurahId?: number | null;
  activePlayingVerseNumber?: number | null;
  onPageChange: (page: MushafPage) => void;
  onPressAyaPill: (surahId: number, verseNumber: number) => void;
}

export function MushafPager({
  initialPageNumber,
  jumpToPageRequest,
  scriptMode,
  tajweedEnabled = false,
  theme,
  fontSize,
  activePlayingSurahId,
  activePlayingVerseNumber,
  onPageChange,
  onPressAyaPill,
}: MushafPagerProps) {
  const insets = useSafeAreaInsets();
  const allPages = useMemo(() => getAllMushafPages(), []);
  const pagesListRef = useRef<FlatList<MushafPage>>(null);

  const [pageViewportWidth, setPageViewportWidth] = useState<number>(0);

  const initialPageIndex = useMemo(() => {
    const idx = allPages.findIndex((p) => p.pageNumber === initialPageNumber);
    return idx >= 0 ? idx : 0;
  }, [allPages, initialPageNumber]);

  const onPageChangeRef = useRef(onPageChange);
  onPageChangeRef.current = onPageChange;

  const lastReportedPageRef = useRef<number>(
    allPages[initialPageIndex]?.pageNumber ?? 1
  );
  const hasInitialJumpedRef = useRef<boolean>(false);
  const isJumpingRef = useRef<boolean>(initialPageIndex > 0);
  const jumpUnlockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const lockJumpFor = useCallback((ms: number) => {
    isJumpingRef.current = true;
    if (jumpUnlockTimerRef.current) {
      clearTimeout(jumpUnlockTimerRef.current);
    }
    jumpUnlockTimerRef.current = setTimeout(() => {
      isJumpingRef.current = false;
      jumpUnlockTimerRef.current = null;
    }, ms);
  }, []);

  useEffect(() => {
    return () => {
      if (jumpUnlockTimerRef.current) {
        clearTimeout(jumpUnlockTimerRef.current);
      }
    };
  }, []);

  const handleContainerLayout = useCallback((event: LayoutChangeEvent) => {
    const measuredWidth = Math.round(event.nativeEvent.layout.width);
    if (measuredWidth > 0) {
      setPageViewportWidth((prev) =>
        prev === measuredWidth ? prev : measuredWidth
      );
    }
  }, []);

  const activeFontFamily = getFontFamilyForScript(scriptMode);
  const isZoomedIn = fontSize >= ZOOMED_FONT_SIZE;
  const { fontSize: pagesFontSize, lineHeight: arabicLineHeight } =
    getScriptTypography(scriptMode, isZoomedIn, 'pages');
  const bismillahText =
    scriptMode === 'uthmani' ? BISMILLAH_UTHMANI : BISMILLAH_INDOPAK;

  const isIndoPak = scriptMode === 'indopak';
  const isDark = theme.mode === 'dark';

  const frameBorderColor = isIndoPak
    ? isDark
      ? '#6E665B'
      : '#2B241D'
    : isDark
      ? '#C29B57'
      : '#B87156';

  const arabicInkPopStyle = !isDark
    ? {
        textShadowColor: theme.arabicInkShadow,
        textShadowOffset: { width: 0, height: 0.5 },
        textShadowRadius: 0.5,
      }
    : undefined;

  const bottomSafePadding = Math.max(insets.bottom + 10, 14);

  // Perform exact fixed-width jump ONCE when viewport is measured on mount
  useEffect(() => {
    if (pageViewportWidth <= 0 || hasInitialJumpedRef.current) return;
    hasInitialJumpedRef.current = true;

    const targetPage = allPages[initialPageIndex];
    if (targetPage) {
      lastReportedPageRef.current = targetPage.pageNumber;
    }

    if (initialPageIndex > 0) {
      lockJumpFor(700);
      pagesListRef.current?.scrollToIndex({
        index: initialPageIndex,
        animated: false,
      });
      const retryTimer = setTimeout(() => {
        pagesListRef.current?.scrollToIndex({
          index: initialPageIndex,
          animated: false,
        });
        lockJumpFor(600);
      }, 100);
      return () => clearTimeout(retryTimer);
    } else {
      isJumpingRef.current = false;
    }
  }, [pageViewportWidth, initialPageIndex, allPages, lockJumpFor]);

  // Handle explicit jump-to-page requests (from Jump modal, Surah switcher, or audio auto-turn)
  useEffect(() => {
    if (!jumpToPageRequest || pageViewportWidth <= 0) return;
    const pageIndex = allPages.findIndex(
      (p) => p.pageNumber === jumpToPageRequest.pageNumber
    );
    const clampedIndex =
      pageIndex >= 0
        ? pageIndex
        : Math.max(
            0,
            Math.min(allPages.length - 1, jumpToPageRequest.pageNumber - 1)
          );
    const targetPage = allPages[clampedIndex];
    if (!targetPage) return;

    lastReportedPageRef.current = targetPage.pageNumber;
    lockJumpFor(600);
    onPageChangeRef.current(targetPage);
    pagesListRef.current?.scrollToIndex({
      index: clampedIndex,
      animated: false,
    });
  }, [jumpToPageRequest, allPages, pageViewportWidth, lockJumpFor]);

  const syncPageFromOffsetX = useCallback(
    (offsetX: number) => {
      if (pageViewportWidth <= 0 || isJumpingRef.current) return;
      const rawIndex = Math.round(offsetX / pageViewportWidth);
      const currentIndex = Math.max(0, Math.min(allPages.length - 1, rawIndex));
      const page = allPages[currentIndex];
      if (page && page.pageNumber !== lastReportedPageRef.current) {
        lastReportedPageRef.current = page.pageNumber;
        onPageChangeRef.current(page);
      }
    },
    [pageViewportWidth, allPages]
  );

  const handleScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      syncPageFromOffsetX(event.nativeEvent.contentOffset.x);
    },
    [syncPageFromOffsetX]
  );

  const handleMomentumScrollEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      syncPageFromOffsetX(event.nativeEvent.contentOffset.x);
    },
    [syncPageFromOffsetX]
  );

  const getItemLayout = useCallback(
    (_: ArrayLike<MushafPage> | null | undefined, index: number) => ({
      length: pageViewportWidth,
      offset: pageViewportWidth * index,
      index,
    }),
    [pageViewportWidth]
  );

  const renderSegments = useCallback(
    (item: MushafPage) => (
      <>
        {item.segments.map((segment, segIdx) => (
          <View
            key={`${item.pageNumber}-${segment.surahId}`}
            style={segIdx > 0 ? styles.midPageSurahGap : undefined}
          >
            {segment.startsSurah && (
              <View
                style={[
                  styles.surahOrnamentBanner,
                  {
                    borderColor: frameBorderColor,
                    backgroundColor: theme.surfaceElevated,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.surahBannerArabic,
                    arabicInkPopStyle,
                    { color: theme.arabicInk, fontFamily: 'UthmaniHafs' },
                  ]}
                >
                  سورة {segment.surahNameArabic}
                </Text>
                <Text
                  style={[
                    styles.surahBannerMeta,
                    { color: theme.textSecondary },
                  ]}
                >
                  {segment.surahNameSimple} • {segment.surahTranslatedName}
                </Text>
              </View>
            )}

            {segment.showBismillah &&
              (tajweedEnabled ? (
                <TajweedText
                  surahId={1}
                  verseNumber={1}
                  scriptMode={scriptMode}
                  fallbackText={bismillahText}
                  isDark={isDark}
                  selectable={false}
                  style={[
                    styles.bismillahText,
                    arabicInkPopStyle,
                    {
                      color: theme.arabicInk,
                      opacity: 1,
                      fontFamily: activeFontFamily,
                      fontSize: Math.max(pagesFontSize - 2, 20),
                      lineHeight: getArabicLineHeight(
                        scriptMode,
                        Math.max(pagesFontSize - 2, 20)
                      ),
                    },
                  ]}
                />
              ) : (
                <Text
                  style={[
                    styles.bismillahText,
                    arabicInkPopStyle,
                    {
                      color: theme.arabicInk,
                      opacity: 1,
                      fontFamily: activeFontFamily,
                      fontSize: Math.max(pagesFontSize - 2, 20),
                      lineHeight: getArabicLineHeight(
                        scriptMode,
                        Math.max(pagesFontSize - 2, 20)
                      ),
                    },
                  ]}
                >
                  {bismillahText}
                </Text>
              ))}

            <Text
              selectable
              style={[
                styles.mushafText,
                arabicInkPopStyle,
                {
                  color: theme.arabicInk,
                  opacity: 1,
                  fontFamily: activeFontFamily,
                  fontSize: pagesFontSize,
                  lineHeight: arabicLineHeight,
                },
              ]}
            >
              {segment.verses.map((verse) => {
                const verseText = getVerseText(verse, scriptMode);
                const marker = formatVerseMarker(verse.verse_number);
                const isRecitingVerse =
                  activePlayingSurahId === segment.surahId &&
                  activePlayingVerseNumber === verse.verse_number;
                const activeHighlightBg = isDark
                  ? 'rgba(52, 211, 153, 0.18)'
                  : 'rgba(16, 185, 129, 0.14)';
                return (
                  <Text
                    key={verse.verse_key}
                    style={
                      isRecitingVerse
                        ? {
                            backgroundColor: activeHighlightBg,
                            borderRadius: 6,
                          }
                        : undefined
                    }
                  >
                    {isRecitingVerse ? ' ' : ''}
                    {tajweedEnabled ? (
                      <TajweedText
                        inline
                        surahId={segment.surahId}
                        verseNumber={verse.verse_number}
                        scriptMode={scriptMode}
                        fallbackText={verseText}
                        isDark={isDark}
                        fontFamily={activeFontFamily}
                        fontSize={pagesFontSize}
                        lineHeight={arabicLineHeight}
                      />
                    ) : (
                      verseText
                    )}{' '}
                    <Text
                      style={[
                        styles.verseEndMarker,
                        {
                          color: isIndoPak
                            ? theme.arabicInk
                            : frameBorderColor,
                        },
                      ]}
                    >
                      {marker}
                    </Text>
                    {isRecitingVerse ? ' ' : ''}
                    {'  '}
                  </Text>
                );
              })}
            </Text>
          </View>
        ))}
      </>
    ),
    [
      isIndoPak,
      frameBorderColor,
      theme,
      arabicInkPopStyle,
      activeFontFamily,
      pagesFontSize,
      arabicLineHeight,
      bismillahText,
      scriptMode,
      tajweedEnabled,
      isDark,
      activePlayingSurahId,
      activePlayingVerseNumber,
    ]
  );

  const renderPage = useCallback(
    ({ item }: { item: MushafPage }) => {
      const firstSeg = item.segments[0];
      const firstVerse = firstSeg?.verses[0];
      const arabicJuzNum = toArabicIndic(item.juzNumber);

      const handleTapPageFooter = () => {
        if (firstSeg && firstVerse) {
          onPressAyaPill(firstSeg.surahId, firstVerse.verse_number);
        }
      };

      return (
        <View
          style={[
            styles.pageContainer,
            {
              width: pageViewportWidth,
              backgroundColor: theme.background,
              paddingBottom: bottomSafePadding,
            },
          ]}
        >
          {/* Subtle inner book-spine shadow along right side */}
          <View
            pointerEvents="none"
            style={[
              styles.bookSpineShadow,
              {
                backgroundColor: isDark
                  ? 'rgba(255,255,255,0.03)'
                  : 'rgba(0,0,0,0.04)',
              },
            ]}
          />

          {/* Double-Line Traditional Mushaf Frame */}
          <View
            style={[
              styles.outerFrame,
              {
                borderColor: frameBorderColor,
                borderRadius: isIndoPak ? 4 : 10,
                backgroundColor: theme.surface,
              },
            ]}
          >
            {isIndoPak && (
              <>
                <View
                  style={[
                    styles.cornerAccent,
                    styles.cornerTL,
                    {
                      borderColor: frameBorderColor,
                      backgroundColor: theme.surface,
                    },
                  ]}
                />
                <View
                  style={[
                    styles.cornerAccent,
                    styles.cornerTR,
                    {
                      borderColor: frameBorderColor,
                      backgroundColor: theme.surface,
                    },
                  ]}
                />
                <View
                  style={[
                    styles.cornerAccent,
                    styles.cornerBL,
                    {
                      borderColor: frameBorderColor,
                      backgroundColor: theme.surface,
                    },
                  ]}
                />
                <View
                  style={[
                    styles.cornerAccent,
                    styles.cornerBR,
                    {
                      borderColor: frameBorderColor,
                      backgroundColor: theme.surface,
                    },
                  ]}
                />
              </>
            )}

            <View
              style={[
                styles.innerFrame,
                {
                  borderColor: frameBorderColor,
                  borderRadius: isIndoPak ? 2 : 6,
                  backgroundColor: theme.surface,
                },
              ]}
            >
              {/* Minimalist Arabic Header Inside Top of Frame */}
              <View
                style={[
                  styles.insideHeader,
                  { borderBottomColor: theme.border },
                ]}
              >
                <Text
                  style={[
                    styles.insideHeaderText,
                    { color: theme.textSecondary, fontFamily: activeFontFamily },
                  ]}
                >
                  الجزء {arabicJuzNum}
                </Text>

                {!isIndoPak && (
                  <Text
                    style={[
                      styles.hizbInlineSymbol,
                      { color: frameBorderColor },
                    ]}
                  >
                    ۞
                  </Text>
                )}

                <Text
                  numberOfLines={1}
                  style={[
                    styles.insideHeaderText,
                    { color: theme.textSecondary, fontFamily: activeFontFamily },
                  ]}
                >
                  {item.primarySurahArabic}
                </Text>
              </View>

              {/* Unified Clean Scrollable Page Body */}
              <ScrollView
                style={styles.pageScroll}
                contentContainerStyle={styles.pageScrollContent}
                showsVerticalScrollIndicator={false}
                nestedScrollEnabled
              >
                {renderSegments(item)}
              </ScrollView>

              {/* Dedicated Non-Overlapping Bottom Footer */}
              <Pressable
                onPress={handleTapPageFooter}
                hitSlop={6}
                style={[
                  styles.insideFooter,
                  { borderTopColor: theme.border },
                ]}
              >
                <Text
                  style={[
                    styles.insideFooterText,
                    { color: theme.textSecondary },
                  ]}
                >
                  Page {item.pageNumber} of {allPages.length}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      );
    },
    [
      pageViewportWidth,
      theme,
      bottomSafePadding,
      isDark,
      isIndoPak,
      frameBorderColor,
      activeFontFamily,
      allPages.length,
      renderSegments,
      onPressAyaPill,
    ]
  );

  return (
    <View style={styles.container} onLayout={handleContainerLayout}>
      {pageViewportWidth > 0 && (
        <FlatList
          ref={pagesListRef}
          data={allPages}
          extraData={{
            activePlayingSurahId,
            activePlayingVerseNumber,
            scriptMode,
            tajweedEnabled,
            theme,
            fontSize,
          }}
          keyExtractor={(item) => String(item.pageNumber)}
          renderItem={renderPage}
          horizontal
          pagingEnabled
          inverted
          decelerationRate="fast"
          showsHorizontalScrollIndicator={false}
          initialScrollIndex={initialPageIndex}
          getItemLayout={getItemLayout}
          onScroll={handleScroll}
          scrollEventThrottle={16}
          onMomentumScrollEnd={handleMomentumScrollEnd}
          windowSize={5}
          maxToRenderPerBatch={3}
          initialNumToRender={3}
          onScrollToIndexFailed={(info) => {
            lockJumpFor(600);
            setTimeout(() => {
              pagesListRef.current?.scrollToIndex({
                index: info.index,
                animated: false,
              });
            }, 150);
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  pageContainer: {
    flex: 1,
    paddingHorizontal: 10,
    paddingTop: 10,
    position: 'relative',
  },
  bookSpineShadow: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: 10,
  },
  outerFrame: {
    flex: 1,
    borderWidth: 1.5,
    padding: 4,
    position: 'relative',
  },
  innerFrame: {
    flex: 1,
    borderWidth: 1,
    overflow: 'hidden',
  },
  cornerAccent: {
    position: 'absolute',
    width: 9,
    height: 9,
    borderWidth: 1.5,
    zIndex: 2,
  },
  cornerTL: { top: -2, left: -2 },
  cornerTR: { top: -2, right: -2 },
  cornerBL: { bottom: -2, left: -2 },
  cornerBR: { bottom: -2, right: -2 },
  insideHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 7,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  insideHeaderText: {
    fontSize: 13,
    lineHeight: 24,
    opacity: 0.78,
    writingDirection: 'rtl',
  },
  hizbInlineSymbol: {
    fontSize: 13,
    opacity: 0.75,
  },
  pageScroll: {
    flex: 1,
  },
  pageScrollContent: {
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 16,
  },
  midPageSurahGap: {
    marginTop: 14,
  },
  surahOrnamentBanner: {
    borderWidth: 1,
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 12,
    alignItems: 'center',
    marginBottom: 10,
  },
  surahBannerArabic: {
    fontSize: 22,
    lineHeight: 44,
    letterSpacing: 0,
    includeFontPadding: true,
    writingDirection: 'rtl',
    textAlign: 'center',
  },
  surahBannerMeta: {
    fontSize: 11,
  },
  bismillahText: {
    writingDirection: 'rtl',
    textAlign: 'center',
    letterSpacing: 0,
    includeFontPadding: true,
    marginBottom: 8,
  },
  mushafText: {
    writingDirection: 'rtl',
    textAlign: 'right',
    letterSpacing: 0,
    includeFontPadding: true,
  },
  verseEndMarker: {
    fontFamily: 'UthmaniHafs',
    letterSpacing: 0,
    includeFontPadding: true,
    textAlign: 'center',
  },
  insideFooter: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingVertical: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  insideFooterText: {
    fontSize: 11,
    fontWeight: '600',
    opacity: 0.78,
  },
});
