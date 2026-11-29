const fs = require('fs');
const path = require('path');

const CHAPTERS_URL = 'https://api.quran.com/api/v4/chapters';
const OUTPUT_PATH = path.join(__dirname, '..', 'assets', 'data', 'quran.json');

async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${response.statusText} for ${url}`);
  }
  return response.json();
}

function stripHtmlTags(text) {
  if (!text) return '';
  return text
    .replace(/<sup[^>]*>.*?<\/sup>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchAllVersesForChapter(chapterId) {
  const verses = [];
  let page = 1;
  let hasNext = true;

  while (hasNext) {
    const url = `https://api.quran.com/api/v4/verses/by_chapter/${chapterId}?fields=text_uthmani,text_indopak,page_number,juz_number&translations=20,57&per_page=300&page=${page}`;
    const data = await fetchJson(url);

    if (!Array.isArray(data.verses)) {
      throw new Error(`Invalid verses response for chapter ${chapterId}`);
    }

    for (const v of data.verses) {
      const translations = Array.isArray(v.translations) ? v.translations : [];
      const enObj = translations.find((t) => t.resource_id === 20);
      const trObj = translations.find((t) => t.resource_id === 57);

      verses.push({
        id: v.id,
        verse_number: v.verse_number,
        verse_key: v.verse_key,
        page_number: v.page_number,
        juz_number: v.juz_number,
        text_uthmani: v.text_uthmani,
        text_indopak: v.text_indopak,
        translation_en: stripHtmlTags(enObj ? enObj.text : ''),
        transliteration: stripHtmlTags(trObj ? trObj.text : ''),
      });
    }

    if (data.pagination && data.pagination.next_page) {
      page = data.pagination.next_page;
    } else {
      hasNext = false;
    }
  }

  return verses;
}

async function main() {
  console.log('Fetching 114 Surahs metadata...');
  const chaptersData = await fetchJson(CHAPTERS_URL);
  const chapters = chaptersData.chapters;

  if (!Array.isArray(chapters) || chapters.length !== 114) {
    throw new Error(`Expected 114 chapters, got ${chapters ? chapters.length : 0}`);
  }

  const surahs = [];
  let totalVerses = 0;

  for (const ch of chapters) {
    console.log(`Fetching Surah ${ch.id}/114: ${ch.name_simple} (${ch.verses_count} verses)...`);
    const verses = await fetchAllVersesForChapter(ch.id);

    if (verses.length !== ch.verses_count) {
      throw new Error(
        `Verse count mismatch for Surah ${ch.id} (${ch.name_simple}): expected ${ch.verses_count}, got ${verses.length}`
      );
    }

    totalVerses += verses.length;

    surahs.push({
      id: ch.id,
      name_simple: ch.name_simple,
      name_complex: ch.name_complex,
      name_arabic: ch.name_arabic,
      translated_name: ch.translated_name ? ch.translated_name.name : '',
      revelation_place: ch.revelation_place,
      revelation_order: ch.revelation_order,
      bismillah_pre: ch.bismillah_pre,
      verses_count: ch.verses_count,
      verses,
    });
  }

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, JSON.stringify({ surahs }, null, 2), 'utf8');

  console.log(`\nDone! Saved ${surahs.length} Surahs and ${totalVerses} verses to ${OUTPUT_PATH}`);
}

main().catch((err) => {
  console.error('Failed to fetch Quran data:', err);
  process.exit(1);
});
