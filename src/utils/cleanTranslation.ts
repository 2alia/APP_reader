/**
 * Cleans Quran English translation strings for smooth reading by stripping
 * bracketed translator insertions, inline footnote markers/tags, and stray
 * em-dashes / en-dashes while preserving the underlying JSON data untouched.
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
    // Replace em-dashes, en-dashes, and spaced hyphens with a clean space
    .replace(/\s*[—–]\s*/g, ' ')
    .replace(/\s+-\s+/g, ' ')
    // Collapse multiple spaces
    .replace(/\s{2,}/g, ' ')
    // Fix stray space before punctuation
    .replace(/\s+([,.;:?!])/g, '$1')
    // Collapse duplicate commas/periods left behind after stripping brackets
    .replace(/,\s*,+/g, ',')
    .trim();
}
