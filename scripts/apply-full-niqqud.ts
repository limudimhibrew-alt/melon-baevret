import fs from 'node:fs';
import path from 'node:path';

const NIQQUD_DIR = path.resolve('scripts/niqqud');
const DICT_PATH = path.resolve('src/data/preloadedDictionary.json');
const OUT_PATCH_PATH = path.resolve('src/data/v6FullNiqqud.json');
const BUNDLE_VERSION = 'v6_full_niqqud';

// Allowed characters in pointed Hebrew strings:
// Hebrew letters \u05D0-\u05EA, cantillation/niqqud \u0591-\u05C7, whitespace, standard punctuation
const PURE_HEBREW_NIQQUD_RE = /^[\u0591-\u05C7\u05D0-\u05EA\s'"״׳\-–—/.,!?()]+$/;
const VOWEL_MARKS = new Set([
  '\u05B0', // shva
  '\u05B1', // hataf segol
  '\u05B2', // hataf patah
  '\u05B3', // hataf qamatz
  '\u05B4', // hiriq
  '\u05B5', // tsere
  '\u05B6', // segol
  '\u05B7', // patah
  '\u05B8', // qamatz
  '\u05B9', // holam
  '\u05BA', // holam haser
  '\u05BB', // qubutz
  '\u05C7', // qamatz qatan
]);
const DAGESH = '\u05BC';
const SHIN_DOT = '\u05C1';
const SIN_DOT = '\u05C2';
const NON_DAGESH_LETTERS = new Set(['א', 'ח', 'ע', 'ר']);
const FINAL_NO_DAGESH = new Set(['ם', 'ן', 'ף', 'ץ']);

function isCombining(ch: string): boolean {
  const cp = ch.charCodeAt(0);
  return cp >= 0x0591 && cp <= 0x05c7;
}

function validateNiqqudString(str: string): string[] {
  const errors: string[] = [];
  if (!str || !str.trim()) {
    errors.push('empty');
    return errors;
  }
  if (!PURE_HEBREW_NIQQUD_RE.test(str)) {
    const bad = [...str].filter((c) => !PURE_HEBREW_NIQQUD_RE.test(c));
    errors.push(`invalid chars: ${bad.map((c) => `${c}(U+${c.charCodeAt(0).toString(16)})`).join(',')}`);
  }

  let i = 0;
  while (i < str.length) {
    const base = str[i];
    if (isCombining(base)) {
      errors.push(`orphan combining mark U+${base.charCodeAt(0).toString(16)} at pos ${i}`);
      i++;
      continue;
    }
    const marks: string[] = [];
    let j = i + 1;
    while (j < str.length && isCombining(str[j])) {
      marks.push(str[j]);
      j++;
    }

    const vowels = marks.filter((m) => VOWEL_MARKS.has(m));
    const hasDagesh = marks.includes(DAGESH);
    const hasShin = marks.includes(SHIN_DOT);
    const hasSin = marks.includes(SIN_DOT);
    const dageshCount = marks.filter((m) => m === DAGESH).length;

    if (dageshCount > 1) errors.push(`double dagesh on ${base}`);
    if (hasShin && hasSin) errors.push(`both shin and sin dot on ${base}`);
    if ((hasShin || hasSin) && base !== 'ש') {
      errors.push(`shin/sin dot on non-shin "${base}"`);
    }
    if (base === 'ש' && !hasShin && !hasSin) {
      errors.push(`unmarked shin "ש"`);
    }
    if (vowels.length > 1) {
      errors.push(`multiple vowels on "${base}": ${vowels.map((v) => v.charCodeAt(0).toString(16)).join(',')}`);
    }
    if (hasDagesh && NON_DAGESH_LETTERS.has(base)) {
      errors.push(`dagesh on guttural/resh "${base}"`);
    }
    if (hasDagesh && FINAL_NO_DAGESH.has(base)) {
      errors.push(`dagesh on final letter "${base}"`);
    }
    if (hasDagesh && base === 'ה') {
      // Allowed only for mappiq (word-end or followed by patah furtivum)
      const nextChar = j < str.length ? str[j] : '';
      const isWordEnd = !nextChar || /[\s\-–—/.,!?()'"]/.test(nextChar);
      const isPatahFurtivum = vowels.length === 1 && vowels[0] === '\u05B7' && isWordEnd;
      if (!(isWordEnd && (vowels.length === 0 || isPatahFurtivum))) {
        errors.push(`invalid dagesh on non-final heh`);
      }
    }
    if (hasDagesh && base === 'ו' && vowels.length > 0) {
      // Only allow vav with dagesh + qamatz/patah/shva (e.g. מְגֻוָּן, זַוָּארוֹן, הַוָּיָה, הִתְהַוָּה, צַוָּארוֹן)
      const ok = vowels.length === 1 && ['\u05B8', '\u05B7', '\u05B0', '\u05B5', '\u05B6', '\u05B4', '\u05B9'].includes(vowels[0]);
      if (!ok) {
        errors.push(`shuruk with unexpected vowel U+${vowels[0].charCodeAt(0).toString(16)}`);
      }
    }

    // Check duplicate identical marks
    const seen = new Set<string>();
    for (const m of marks) {
      if (seen.has(m)) errors.push(`duplicate mark U+${m.charCodeAt(0).toString(16)} on "${base}"`);
      seen.add(m);
    }

    i = j;
  }
  return errors;
}

function stripNiqqud(s: string): string {
  return s.replace(/[\u0591-\u05C7]/g, '');
}

function normalizeFinal(s: string): string {
  return s
    .replace(/ך/g, 'כ')
    .replace(/ם/g, 'מ')
    .replace(/ן/g, 'נ')
    .replace(/ף/g, 'פ')
    .replace(/ץ/g, 'צ');
}

function skeletonNoMatres(s: string): string {
  return normalizeFinal(stripNiqqud(s))
    .replace(/[יו]/g, '')
    .replace(/[\s'"״׳\-–—/.,!?()]/g, '');
}

// Allow small known Academy spelling normalizations (ktiv male <-> haser or minor typo fixes in niqqud)
const ALLOWED_SKELETON_DIFF = new Set([
  'אינטלגנציה',
  'אמפריה',
  'אנדיאני',
  'אנציקלפדיה',
  'אסוציאציה',
  'בולמיה',
  'גיאוגרפיה',
  'גיאולוגי',
  'גיאומטרי',
  'דסלקציה',
  'הליווד',
  'חבל על הזמן-חבלז',
  'מפיק מוסיקלי',
  'סמפתיה',
  'סימפטיה',
  'האבקות',
  'הדבקות',
  'הישרדות',
  'הימנעות',
  'הימצאות',
  'היעדרות',
  'היעלמות',
  'היערכות',
  'היפרדות',
  'הידברות',
  'הידלדלות',
  'הישגיות',
  'הישלה',
  'אולימפיאדה',
  'אליפות הליגה',
  'אמנת',
  'ארכיאולוג',
  'ארכיאולוגיה',
  'פולמוס',
  'פומבי',
  'טריוויאלי',
  'ריאיון',
  'ריאלי',
  'אוניברסלי',
  'אוניברסאלי',
  'סוגה',
  'טקסטיל',
  'דחייה',
  'גופיה',
  'נטיה',
  'מכרה פחם',
  'שיווי משקל',
  'שמורת הטבע',
  'לעיתים קרובות',
  'לעתים',
  'שכרו בצידו',
  'קריין',
  'אמנ',
  'אוקיינוס',
  'אוקיאנוס',
  'משקפים ורודים',
  'אויב-אויבים',
  'אגדה',
  'דיסק און קי',
  'פלייר',
  'בכליון עיניים',
  'דן',
  'נמל ימי',
  'נשף מסיכות',
  'סחריר',
  'סקייטבורד',
  'קליינט',
  'קייק',
  'קמפיין',
  'רייטינג',
  'שופינג',
  'סלולרי',
  'מסיכה',
  'סינדל',
  'פינה',
  'שום',
  'סאטירה',
  'פאניקה',
  'פאנטזיה',
  'מזרון',
  'אינסופי',
  'אורווה',
  'חוויות',
  'חוויה',
  'כוויה',
  'רוויה',
  'רווי',
  'דחליל',
  'קרא תיגר',
  'זכאי',
  'דוגמנית',
  'סינריו',
  'סצנה',
  'פנטזיה',
  'לינה',
  'דלפק',
  'לזמרים',
  'חופשי-חודשי',
  'ימי הביניים',
  'מנהל תקין',
  'ג\'ונגל',
  'ג\'וק',
  'קונפליקט',
  'קורלציה',
  'אסרטיבי',
  'שמחה',
  'דגנים',
  'כוחניות',
  'לפי',
]);

const dictRaw = JSON.parse(fs.readFileSync(DICT_PATH, 'utf8'));
const isWrapped = !Array.isArray(dictRaw);
const entries: Array<Record<string, any>> = isWrapped ? dictRaw.entries : dictRaw;
const entryMap = new Map<string, Record<string, any>>();
for (const e of entries) entryMap.set(e.word, e);

const files = fs.readdirSync(NIQQUD_DIR).filter((f) => f.endsWith('.txt')).sort();
const patchMap = new Map<string, string>();
const loadErrors: string[] = [];
const validationErrors: string[] = [];
const skeletonWarnings: string[] = [];

for (const file of files) {
  const full = path.join(NIQQUD_DIR, file);
  const lines = fs.readFileSync(full, 'utf8').split(/\r?\n/);
  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) return;
    const parts = line.split('|');
    if (parts.length !== 2) {
      loadErrors.push(`${file}:${idx + 1} bad format: "${line}"`);
      return;
    }
    const word = parts[0].trim();
    const niq = parts[1].trim();
    if (!entryMap.has(word)) {
      loadErrors.push(`${file}:${idx + 1} unknown word "${word}"`);
    }
    if (patchMap.has(word)) {
      loadErrors.push(`${file}:${idx + 1} duplicate key "${word}"`);
    }
    const errs = validateNiqqudString(niq);
    if (errs.length > 0) {
      validationErrors.push(`${file}:${idx + 1} "${word}" -> "${niq}": ${errs.join('; ')}`);
    }
    const sW = skeletonNoMatres(word);
    const sN = skeletonNoMatres(niq);
    if (sW !== sN && !ALLOWED_SKELETON_DIFF.has(word)) {
      skeletonWarnings.push(`${file}:${idx + 1} "${word}" (${sW}) -> "${niq}" (${sN})`);
    }
    patchMap.set(word, niq);
  });
}

// Check missing unpointed words
const stillMissing: string[] = [];
const existingBad: string[] = [];
for (const e of entries) {
  const cur = e.niqqud;
  const hasCur = typeof cur === 'string' && /[\u0591-\u05C7]/.test(cur);
  if (!hasCur) {
    if (!patchMap.has(e.word)) {
      stillMissing.push(e.word);
    }
  } else {
    const errs = validateNiqqudString(cur);
    if (errs.length > 0) {
      existingBad.push(`EXISTING "${e.word}" -> "${cur}": ${errs.join('; ')}`);
    }
  }
}

console.log(`Files read: ${files.length}`);
console.log(`Patch entries loaded: ${patchMap.size}`);
console.log(`Load/key errors: ${loadErrors.length}`);
if (loadErrors.length) console.log(loadErrors.slice(0, 60).join('\n'));
console.log(`Niqqud validation errors (new): ${validationErrors.length}`);
if (validationErrors.length) console.log(validationErrors.slice(0, 60).join('\n'));
console.log(`Niqqud validation errors (existing): ${existingBad.length}`);
if (existingBad.length) console.log(existingBad.slice(0, 60).join('\n'));
console.log(`Skeleton warnings (non-matres diff): ${skeletonWarnings.length}`);
if (skeletonWarnings.length) console.log(skeletonWarnings.slice(0, 60).join('\n'));
console.log(`Still unpointed: ${stillMissing.length}`);
if (stillMissing.length) console.log(stillMissing.slice(0, 60).join('\n'));

const applyMode = process.argv.includes('--apply');
if (!applyMode) {
  console.log('DRY RUN complete. Pass --apply to write files.');
  process.exit(0);
}

if (loadErrors.length || validationErrors.length || existingBad.length || stillMissing.length) {
  console.error('ABORTING --apply because there are errors or missing words!');
  process.exit(1);
}

// Apply to dictionary
const now = new Date().toISOString();
const appliedObj: Record<string, string> = {};
let updatedCount = 0;

for (const e of entries) {
  if (patchMap.has(e.word)) {
    const next = patchMap.get(e.word)!;
    if (e.niqqud !== next) {
      e.niqqud = next;
      e.updatedAt = now;
      updatedCount++;
    }
    appliedObj[e.word] = next;
  } else if (e.niqqud) {
    appliedObj[e.word] = e.niqqud;
  }
}

if (isWrapped) {
  dictRaw.bundleVersion = BUNDLE_VERSION;
  dictRaw.generatedAt = now;
  dictRaw.entries = entries;
  fs.writeFileSync(DICT_PATH, JSON.stringify(dictRaw), 'utf8');
} else {
  fs.writeFileSync(DICT_PATH, JSON.stringify(entries), 'utf8');
}

const patchPayload = {
  bundleVersion: BUNDLE_VERSION,
  generatedAt: now,
  count: Object.keys(appliedObj).length,
  niqqud: appliedObj,
};
fs.writeFileSync(OUT_PATCH_PATH, JSON.stringify(patchPayload), 'utf8');

console.log(`SUCCESS! Updated ${updatedCount} entries. Total pointed: ${entries.filter((e) => e.niqqud && /[\u0591-\u05C7]/.test(e.niqqud)).length}/${entries.length}`);
console.log(`Wrote ${OUT_PATCH_PATH} (${(fs.statSync(OUT_PATCH_PATH).size / 1024).toFixed(1)} KB)`);
