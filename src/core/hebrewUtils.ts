import { HEBREW_ALPHABET, HebrewLetter } from '../types/dictionary';

/** Map Hebrew final letters (אותיות סופיות) to their base letters */
const FINAL_TO_BASE_MAP: Record<string, string> = {
  ך: 'כ',
  ם: 'מ',
  ן: 'נ',
  ף: 'פ',
  ץ: 'צ',
};

/** Exact Hebrew alphabet index (0..21) */
const LETTER_ORDER_MAP: Record<string, number> = HEBREW_ALPHABET.reduce(
  (acc, letter, idx) => {
    acc[letter] = idx;
    return acc;
  },
  {} as Record<string, number>
);

/** Unicode range for Hebrew niqqud and cantillation marks (טעמים וניקוד) */
const NIQQUD_REGEX = /[\u0591-\u05C7]/g;

/** Match Hebrew letters (including final forms) */
const HEBREW_LETTER_REGEX = /[\u05D0-\u05EA]/;

/** Match Arabic script characters */
const ARABIC_CHAR_REGEX = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/;

/** Strip all Hebrew niqqud and cantillation marks */
export function stripNiqqud(text: string): string {
  return text.replace(NIQQUD_REGEX, '');
}

/** Detect whether a string contains Hebrew niqqud marks */
export function hasNiqqud(text: string): boolean {
  return /[\u0591-\u05C7]/.test(text);
}

/** Convert Hebrew final letters (ך, ם, ן, ף, ץ) to base letters (כ, מ, נ, פ, צ) */
export function normalizeFinalLetters(text: string): string {
  return text
    .split('')
    .map((ch) => FINAL_TO_BASE_MAP[ch] ?? ch)
    .join('');
}

/** Detect if a string contains at least one Hebrew letter */
export function containsHebrew(text: string): boolean {
  return HEBREW_LETTER_REGEX.test(text);
}

/** Detect if a string contains Arabic characters */
export function containsArabic(text: string): boolean {
  return ARABIC_CHAR_REGEX.test(text);
}

/**
 * Normalize quotes/geresh/gershayim and collapse stray punctuation & spaces
 * while keeping legitimate Hebrew internal characters like geresh ('), gershayim ("),
 * and maqaf (-).
 */
export function cleanWhitespaceAndPunctuation(raw: string): string {
  if (!raw) return '';
  let s = raw
    // Normalize unicode whitespace (NBSP, thin space, etc.)
    .replace(/[\u00A0\u2000-\u200B\u202F\u205F\u3000\uFEFF]/g, ' ')
    // Remove invisible bidi control characters that sneak in from Word/PDF/Excel
    .replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '')
    // Normalize geresh / gershayim / dashes
    .replace(/[״”„]/g, '"')
    .replace(/[׳’‘]/g, "'")
    .replace(/[–—―־]/g, '-')
    // Collapse repeated spaces
    .replace(/\s+/g, ' ')
    .trim();

  // Strip leading/trailing punctuation wrappers (commas, periods, bullets, numbering brackets, quotes)
  s = s.replace(/^[\s.,;:!?()\[\]{}<>"'\-–—•·*/\\|]+/, '');
  s = s.replace(/[\s.,;:!?()\[\]{}<>"'\-–—•·*/\\|]+$/, '');

  return s.trim();
}

/**
 * Clean a Hebrew headword while preserving valid internal gershayim (e.g. צה"ל) or geresh (e.g. ג'יפ)
 * and spaces in multi-word expressions. Separates niqqud version if present.
 */
export function cleanHebrewWord(raw: string): { word: string; niqqud?: string } {
  const cleaned = cleanWhitespaceAndPunctuation(raw)
    // Remove trailing/leading numbering like "1. " or "12) "
    .replace(/^\d+[.)\-:\s]+/, '')
    // Remove trailing question/exclamation marks or colons
    .replace(/[:;!?.,]+$/, '')
    .trim();

  const niqqudPresent = hasNiqqud(cleaned);
  const unvocalized = cleanWhitespaceAndPunctuation(stripNiqqud(cleaned));

  return {
    word: unvocalized,
    niqqud: niqqudPresent ? cleaned : undefined,
  };
}

/**
 * Produce canonical key for exact duplicate detection & Hebrew alphabetical sorting:
 * - No niqqud
 * - Final letters mapped to base letters (ך->כ, ם->מ, ן->נ, ף->פ, ץ->צ)
 * - No spaces, dashes, or quotes inside comparison key
 */
export function toCanonicalKey(text: string): string {
  const plain = stripNiqqud(text);
  const normalized = normalizeFinalLetters(plain);
  return normalized
    .replace(/[\s"'`\-\u200E\u200F\u202A-\u202E.,;:!?()\[\]{}]/g, '')
    .toLowerCase();
}

/**
 * Search-friendly normalization: strips niqqud, ignores extra whitespace/punctuation,
 * normalizes final letters so typing "אדם" or "אדמ" or niqqud matches seamlessly.
 */
export function toSearchKey(text: string): string {
  const plain = stripNiqqud(text);
  const normalized = normalizeFinalLetters(plain);
  return normalized
    .replace(/[\s"'`\-־.,;:!?()\[\]{}\/\\|]/g, '')
    .toLowerCase();
}

/**
 * Extract the first base Hebrew letter (א–ת) for alphabet bar grouping.
 * Handles final letters (e.g. if a rare entry begins with ך/ם/ן/ף/ץ).
 */
export function getFirstHebrewLetter(word: string): HebrewLetter | '#' {
  const plain = stripNiqqud(word);
  for (const ch of plain) {
    const base = FINAL_TO_BASE_MAP[ch] ?? ch;
    if (base in LETTER_ORDER_MAP) {
      return base as HebrewLetter;
    }
  }
  return '#';
}

/**
 * Accurate Hebrew alphabetical comparator:
 * Sorts character-by-character according to א..ת with final letters mapped to base letters.
 * Falls back to standard localeCompare for ties or non-Hebrew characters.
 */
export function compareHebrewWords(a: string, b: string): number {
  const normA = normalizeFinalLetters(stripNiqqud(a)).replace(/["'`\-]/g, '').trim();
  const normB = normalizeFinalLetters(stripNiqqud(b)).replace(/["'`\-]/g, '').trim();

  const len = Math.min(normA.length, normB.length);
  for (let i = 0; i < len; i++) {
    const ca = normA[i];
    const cb = normB[i];
    if (ca === cb) continue;

    // Spaces sort before letters inside multi-word expressions
    if (ca === ' ') return -1;
    if (cb === ' ') return 1;

    const ia = LETTER_ORDER_MAP[ca];
    const ib = LETTER_ORDER_MAP[cb];

    if (ia !== undefined && ib !== undefined) {
      return ia - ib;
    }
    if (ia !== undefined) return -1;
    if (ib !== undefined) return 1;

    return ca.localeCompare(cb, 'he');
  }

  if (normA.length !== normB.length) {
    return normA.length - normB.length;
  }

  return a.localeCompare(b, 'he');
}

/**
 * Produce a consonant skeleton removing matres lectionis (אמות קריאה: ו, י)
 * to detect likely ktiv male / ktiv haser spelling variations (e.g. איכות / אכות, מיליארד / מליארד, שולחן / שלחן).
 */
export function toKtivSkeleton(word: string): string {
  const key = toCanonicalKey(word);
  if (key.length <= 2) return key;
  // Keep the first and last letters, collapse internal ו/י runs & double letters
  const first = key[0];
  const last = key[key.length - 1];
  const middle = key.slice(1, -1).replace(/[וי]/g, '');
  const collapsed = (first + middle + last).replace(/(.)\1+/g, '$1');
  return collapsed;
}

/**
 * Normalize Arabic text for forgiving search:
 * strips tashkeel/tatweel, unifies alef variants, yaa/alef-maqsura, taa-marbuta/haa, and hamza seats.
 */
export function normalizeArabicForSearch(text: string): string {
  return text
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[\s.,;:!?()\[\]{}"'«»،؛؟]/g, '')
    .toLowerCase();
}

/** Common Hebrew proclitic prefixes ordered longest-first for search stem matching */
const HEBREW_PREFIXES = [
  'וכש', 'ובה', 'ולה', 'ומה', 'וש', 'וה', 'וב', 'ול', 'ומ', 'וכ',
  'כש', 'שה', 'שב', 'של', 'שמ', 'שכ', 'מה', 'לה', 'בה', 'כה',
  'ה', 'ב', 'ל', 'מ', 'כ', 'ו', 'ש',
];

/**
 * Generate candidate search stems by stripping common Hebrew prefixes (ה, ב, ל, מ, כ, ו, ש).
 * Also maps Hebrew infinitive queries starting with ל (e.g. "ללמוד" -> "למוד"/"למד")
 * by exposing the inner stem so dictionary past-tense verb entries are found reliably.
 */
export function getHebrewSearchStems(rawWord: string): string[] {
  const key = toSearchKey(rawWord);
  if (!key) return [];
  const stems: string[] = [key];
  const seen = new Set<string>(stems);
  const add = (s: string) => {
    if (s && !seen.has(s)) {
      seen.add(s);
      stems.push(s);
    }
  };

  // Prioritize infinitive "ל..." verb base forms first (e.g. "להבין" -> "הבין", "לאכול" -> "אכל", "לשתות" -> "שתה")
  if (key.startsWith('ל') && key.length >= 4) {
    const rest = key.slice(1);
    if (rest.startsWith('ה')) {
      add(rest);
    }
    const strippedVav = rest.replace(/[וי](?=[^וי]$)/, '');
    if (strippedVav.length >= 2) add(strippedVav);
    if (rest.endsWith('ות') && rest.length >= 4) {
      add(rest.slice(0, -2) + 'ה');
    }
  }

  for (const prefix of HEBREW_PREFIXES) {
    if (key.startsWith(prefix)) {
      const rest = key.slice(prefix.length);
      if (rest.length >= 2) {
        if (prefix.length >= 2 || prefix === 'ה' || rest.length >= 3) {
          add(rest);
        }
      }
    }
  }

  return stems;
}

/**
 * Produce a forgiving spelling key for ktiv male/haser and loanword matching:
 * strips internal ו/י, collapses doubled letters, and unifies final א/ה on words >= 3 chars
 * (so "אמא" <-> "אימא" and "דוגמא" <-> "דוגמה").
 */
export function toFlexibleHebrewKey(text: string): string {
  const key = toSearchKey(text);
  if (key.length <= 2) return key;
  const first = key[0];
  let last = key[key.length - 1];
  if (key.length >= 3 && last === 'א') last = 'ה';
  const middle = key.slice(1, -1).replace(/[וי]/g, '');
  return (first + middle + last).replace(/(.)\1+/g, '$1');
}

/** Normalize common Hebrew loanword ס/ז pairs (e.g. מוסיקה <-> מוזיקה, פיסיקה <-> פיזיקה) */
export function toLoanwordFlexKey(text: string): string {
  return toFlexibleHebrewKey(text).replace(/ז/g, 'ס');
}

/** Standard Levenshtein edit distance */
export function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const prev = new Array<number>(n + 1);
  const curr = new Array<number>(n + 1);

  for (let j = 0; j <= n; j++) prev[j] = j;

  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        prev[j] + 1,
        curr[j - 1] + 1,
        prev[j - 1] + cost
      );
    }
    for (let j = 0; j <= n; j++) prev[j] = curr[j];
  }

  return prev[n];
}

/**
 * Determine if two non-identical Hebrew words are likely spelling variations
 * (e.g. כתיב מלא / חסר such as דוגמא vs דוגמה, תוכנית vs תכנית, אומנות vs אמנות, חוויה vs חויה).
 * Carefully avoids collapsing distinct Hebrew root words (e.g. סיבה vs סביבה, אימייל vs אומלל, שיתוף vs שותף).
 * Returns a human-readable reason string if suspected, otherwise null.
 */
export function detectSpellingVariation(wordA: string, wordB: string): string | null {
  const keyA = toCanonicalKey(wordA);
  const keyB = toCanonicalKey(wordB);
  if (!keyA || !keyB || keyA === keyB) return null;

  // Classic Aramaic/Hebrew ה vs א ending (e.g. דוגמא/דוגמה, קופסא/קופסה, עובדא/עובדה, טבלא/טבלה)
  if (
    keyA.length >= 4 &&
    keyA.length === keyB.length &&
    keyA.slice(0, -1) === keyB.slice(0, -1) &&
    ((keyA.endsWith('א') && keyB.endsWith('ה')) || (keyA.endsWith('ה') && keyB.endsWith('א')))
  ) {
    return 'וריאציית סיומת א׳/ה׳ (כתיב אקדמיה / מסורתי)';
  }

  // Double vav / yod variation (e.g., ציור vs צייור, חויה vs חוויה, מין vs מיין? wait: only >= 4 chars!)
  if (Math.min(keyA.length, keyB.length) >= 4) {
    const singleVY_A = keyA.replace(/וו/g, 'ו').replace(/יי/g, 'י');
    const singleVY_B = keyB.replace(/וו/g, 'ו').replace(/יי/g, 'י');
    if (singleVY_A === singleVY_B) {
      return 'הבדל בהכפלת ו׳ או י׳ בכתיב מלא';
    }
  }

  // True ktiv male / ktiv haser: exact single insertion/deletion of internal ו or י
  // (NOT replacing ו with י, and NOT dropping root consonants like ב in סביבה/סיבה!)
  if (Math.min(keyA.length, keyB.length) >= 4 && Math.abs(keyA.length - keyB.length) === 1) {
    const longer = keyA.length > keyB.length ? keyA : keyB;
    const shorter = keyA.length > keyB.length ? keyB : keyA;
    // Only check internal letters (preserve first & last letter so prefix/suffix inflections don't match)
    if (longer[0] === shorter[0] && longer[longer.length - 1] === shorter[shorter.length - 1]) {
      let i = 0;
      let j = 0;
      let diffChar = '';
      let diffs = 0;
      while (i < longer.length && j < shorter.length) {
        if (longer[i] === shorter[j]) {
          i++;
          j++;
        } else {
          diffChar = longer[i];
          diffs++;
          i++;
          if (diffs > 1) break;
        }
      }
      if (diffs === 1 && (diffChar === 'ו' || diffChar === 'י')) {
        return 'הבדל אפשרי בכתיב מלא / חסר (אות ו׳ או י׳)';
      }
    }
  }

  return null;
}

/**
 * Fix reversed visual Hebrew extracted from certain legacy PDFs.
 * Checks if a token looks like common Hebrew reversed words or starts with a final letter!
 */
export function looksLikeReversedVisualHebrew(text: string): boolean {
  const words = stripNiqqud(text).split(/\s+/).filter((w) => w.length >= 3 && containsHebrew(w));
  if (words.length === 0) return false;
  let finalStartCount = 0;
  for (const w of words) {
    const firstChar = w[0];
    if (firstChar in FINAL_TO_BASE_MAP) {
      finalStartCount++;
    }
  }
  return finalStartCount >= Math.max(1, Math.ceil(words.length * 0.4));
}

export function reverseHebrewSegments(text: string): string {
  return text.split('').reverse().join('');
}

/** Split a synonym cell cleanly into unique non-empty items */
export function parseSynonymsList(raw?: string): string[] {
  if (!raw) return [];
  const items = raw
    .split(/[,;/|•\n]+/)
    .map((s) => cleanWhitespaceAndPunctuation(s))
    .filter((s) => s.length > 0 && containsHebrew(s));
  return Array.from(new Set(items));
}

/** Normalize part of speech label into clean consistent Hebrew phrasing */
export function normalizePartOfSpeech(raw?: string): string | undefined {
  if (!raw) return undefined;
  const cleaned = cleanWhitespaceAndPunctuation(raw);
  if (!cleaned) return undefined;

  const compact = cleaned.replace(/["'.]/g, '').replace(/\s+/g, ' ').trim();
  const posMap: Record<string, string> = {
    'שע': 'שם עצם',
    'ש': 'שם עצם',
    'שם': 'שם עצם',
    'שם עצם': 'שם עצם',
    'שעז': 'שם עצם (זכר)',
    'שע, זכר': 'שם עצם (זכר)',
    'שם עצם, זכר': 'שם עצם (זכר)',
    'שענ': 'שם עצם (נקבה)',
    'שע, נקבה': 'שם עצם (נקבה)',
    'שם עצם, נקבה': 'שם עצם (נקבה)',
    'שע, זכר ונקבה': 'שם עצם (זכר ונקבה)',
    'שע, רבים': 'שם עצם (רבים)',
    'שע, רבות': 'שם עצם (רבות)',
    'פועל': 'פועל',
    'פעל': 'פועל',
    'פוענל': 'פועל',
    'פ': 'פועל',
    'שם פועל': 'שם פועל',
    'שפ': 'שם פועל',
    'תואר': 'שם תואר',
    'שת': 'שם תואר',
    'שם תואר': 'שם תואר',
    'שם תואר, זכר': 'שם תואר (זכר)',
    'שם תואר, נקבה': 'שם תואר (נקבה)',
    'תוהפ': 'תואר הפועל',
    'תואר הפועל': 'תואר הפועל',
    'תואר פועל': 'תואר הפועל',
    'תהפ': 'תואר הפועל',
    'מילת קישור': 'מילת קישור',
    'קישור': 'מילת קישור',
    'מילת יחס': 'מילת יחס',
    'מילת קריאה': 'מילת קריאה',
    'מילית': 'מילית',
    'ניב': 'ניב / ביטוי',
    'ביטוי': 'ניב / ביטוי',
    'צירוף': 'צירוף לשוני',
    'צירוף, זכר': 'צירוף לשוני (זכר)',
    'צירוף, נקבה': 'צירוף לשוני (נקבה)',
    'צירוף לשוני': 'צירוף לשוני',
    'ראשי תיבות': 'ראשי תיבות',
    'רת': 'ראשי תיבות',
    'שם מספר': 'שם מספר',
    'כינוי': 'כינוי גוף',
    'סלנג': 'סלנג',
  };

  return posMap[compact] ?? cleaned;
}

/** Infer education level(s) from text (column value or filename) */
export function detectEducationLevels(text: string): ('middle' | 'high')[] {
  if (!text) return [];
  const normalized = text.toLowerCase();
  const levels = new Set<'middle' | 'high'>();

  // Middle school clues
  if (
    /חט"?ב|חטיבת\s*ביניי?ם|חטיבה\s*צעירה|ביניים|כית[הות]\s*[זחט]|שכבת\s*[זחט]|middle|junior|\b[789]\b/.test(
      normalized
    )
  ) {
    levels.add('middle');
  }

  // High school clues
  if (
    /חט"?ע|חטיבה\s*עליונה|עליונה|תיכון|בגרות|כית[הות]\s*(י'|י"|י\b|יא|יב|י׳|י״)|שכבת\s*(י|יא|יב)|high\s*school|senior|\b1[012]\b/.test(
      normalized
    )
  ) {
    levels.add('high');
  }

  // Multiple explicitly (including על-יסודי = post-elementary: middle + high)
  if (/שתיהן|שניהם|על[-\s]*יסודי|ז[-\s]*יב|כל\s*השכבות/.test(normalized)) {
    levels.add('middle');
    levels.add('high');
  }

  return Array.from(levels);
}

/** Format education level(s) for clean Hebrew display */
export function formatEducationLevels(levels: ('middle' | 'high')[]): string {
  const labels: string[] = [];
  if (levels.includes('middle')) labels.push('חטיבת ביניים');
  if (levels.includes('high')) labels.push('חטיבה עליונה');
  if (labels.length === 0) return '';
  if (labels.length === 1) return labels[0];
  return `${labels[0]} ו${labels[1]}`;
}
