/**
 * Cleans Quran English translation strings for smooth reading by stripping
 * bracketed translator insertions, inline footnote markers/tags, and stray
 * leading/trailing/spaced dashes while preserving hyphenated compound words.
 */
export function cleanTranslationText(text: string): string {
  if (!text) return '';

  return text
    // Strip HTML-style footnote tags like <sup>1</sup>
    .replace(/<sup[^>]*>[\s\S]*?<\/sup>/gi, '')
    // Strip bracketed translator insertions like [O Muhammad], [are], [1]
    .replace(/\[[^\]]*\]/g, ' ')
    // Strip Unicode superscript footnote digits
    .replace(/[\u00B9\u00B2\u00B3\u2070-\u2079]+/g, '')
    // Remove leading and trailing dashes
    .replace(/^\s*[-–—]+\s*/g, '')
    .replace(/\s*[-–—]+\s*$/g, '')
    // Remove spaced inline dashes and em/en-dashes while preserving hyphenated words
    .replace(/\s+[-–—]+\s+/g, ' ')
    .replace(/\s*[—–]\s*/g, ' ')
    // Collapse multiple spaces
    .replace(/\s{2,}/g, ' ')
    // Fix stray space before punctuation
    .replace(/\s+([.,;:!?])/g, '$1')
    // Collapse duplicate commas left behind after stripping brackets
    .replace(/,\s*,+/g, ',')
    // Final pass for any trailing/leading dash exposed after bracket removal
    .replace(/^\s*[-–—]+\s*/g, '')
    .replace(/\s*[-–—]+\s*$/g, '')
    .trim();
}
