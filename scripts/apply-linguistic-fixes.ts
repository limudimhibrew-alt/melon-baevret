import fs from 'node:fs';
import path from 'node:path';
import { toCanonicalKey, getFirstHebrewLetter } from '../src/core/hebrewUtils';

const ROOT = process.cwd();
const DICT_PATH = path.join(ROOT, 'src', 'data', 'preloadedDictionary.json');
const V4_PATH = path.join(ROOT, 'src', 'data', 'v4LinguisticFixes.json');

interface HeadwordFix {
  from: string;
  word?: string;
  niqqud?: string;
  partOfSpeech?: string;
  definitionHe?: string;
  translationAr?: string;
  synonyms?: string[];
  antonyms?: string[];
  plural?: string | null;
}

const HEADWORD_FIXES: HeadwordFix[] = [
  // Corrupted PDF extractions
  {
    from: 'ז',
    word: 'דחפור',
    niqqud: 'דַּחְפּוֹר',
    partOfSpeech: 'שם עצם (זכר)',
    plural: 'דחפורים',
    definitionHe: 'טרקטור כבד בעל כף קדמית המשמש לחפירה, יישור קרקע והריסה',
    translationAr: 'جرافة / بلدوزر',
    synonyms: ['בולדוזר', 'טרקטור'],
  },
  {
    from: 'שכבה layer',
    word: 'שכבה',
    niqqud: 'שִׁכְבָה',
  },
  {
    from: 'רנסנאס',
    word: 'רנסנס',
    niqqud: 'רֶנֶסַנְס',
  },
  {
    from: 'מיחד',
    word: 'מיוחד',
    niqqud: 'מְיֻחָד',
  },
  {
    from: 'מסרתי',
    word: 'מסורתי',
    niqqud: 'מָסָרְתִּי',
  },
  {
    from: 'מוחאים כפים',
    word: 'מוחאים כפיים',
    niqqud: 'מוֹחֲאִים כַּפַּיִם',
  },
  {
    from: 'צמחיה',
    word: 'צמחייה',
    niqqud: 'צִמְחִיָּה',
  },
  {
    from: 'צפור',
    word: 'ציפור',
    niqqud: 'צִפּוֹר',
  },
  {
    from: 'קנין',
    word: 'קניין',
    niqqud: 'קִנְיָן',
  },
  {
    from: 'רקבון',
    word: 'ריקבון',
    niqqud: 'רִקָּבוֹן',
  },
  {
    from: 'שתיה',
    word: 'שתייה',
    niqqud: 'שְׁתִיָּה',
  },
  {
    from: 'תאותן',
    word: 'תאוותן',
    niqqud: 'תַּאֲוְתָן',
  },
  {
    from: 'בטחון',
    word: 'ביטחון',
    niqqud: 'בִּטָּחוֹן',
  },
  {
    from: 'נסיון חיים',
    word: 'ניסיון חיים',
    niqqud: 'נִסְיוֹן חַיִּים',
  },
  {
    from: 'אבל, אבלות',
    word: 'אבלות',
    niqqud: 'אֲבֵלוּת',
    partOfSpeech: 'שם עצם (נקבה)',
    definitionHe: 'מצב של צער ויגון עמוק לאחר אובדן אדם קרוב',
    translationAr: 'حداد / حزن',
  },
  {
    from: "ז'אנר/ סוגה",
    word: "ז'אנר / סוגה",
    niqqud: 'זָ׳אנְר / סוּגָה',
  },
  {
    from: 'בקי/בקיא',
    word: 'בקי / בקיא',
    niqqud: 'בָּקִי / בָּקִיא',
  },
  {
    from: 'הנחה/מבצע',
    word: 'הנחה / מבצע',
    niqqud: 'הֲנָחָה / מִבְצָע',
  },
  {
    from: 'חיקוי/זיוף',
    word: 'חיקוי / זיוף',
    niqqud: 'חִקּוּי / זִיּוּף',
  },
  {
    from: 'עסק/חברה',
    word: 'עסק / חברה',
    niqqud: 'עֵסֶק / חֶבְרָה',
  },
  {
    from: 'צרכן/צרכנות',
    word: 'צרכן / צרכנות',
    niqqud: 'צַרְכָן / צַרְכָנוּת',
  },
  {
    from: 'מע"מ מס ערך מוסף',
    word: 'מע"מ',
    definitionHe: 'מס ערך מוסף — מס המוטל על צריכת מוצרים ושירותים',
  },
  {
    from: 'חו"ל-חוץ לארץ',
    word: 'חו"ל',
    definitionHe: 'ראשי תיבות של חוץ לארץ — מחוץ לגבולות המדינה',
  },
  // Bad plural metadata
  {
    from: 'קבלת פנים',
    plural: null,
  },
  {
    from: 'חד גוני',
    plural: null,
    antonyms: ['רב גוני'],
  },
  // Wrong part of speech / meaning mismatch with niqqud
  {
    from: 'טרף',
    niqqud: 'טֶרֶף',
    partOfSpeech: 'שם עצם (זכר)',
  },
  {
    from: 'פרק',
    niqqud: 'פָּרַק',
    translationAr: 'أفرغ / فكّك / فصل',
  },
  // Broken / inaccurate PDF niqqud fixes (verified against Milog & Hebrew Academy)
  { from: 'אופנה', niqqud: 'אָפְנָה' },
  { from: 'אחריות', niqqud: 'אַחֲרָיוּת' },
  { from: 'איכותי', niqqud: 'אֵיכוּתִי' },
  { from: 'אמינות', niqqud: 'אֲמִינוּת' },
  { from: 'בזבוז', niqqud: 'בִּזְבּוּז' },
  { from: 'בטח', niqqud: 'בָּטַח' },
  { from: 'ביגוד', niqqud: 'בִּגּוּד' },
  { from: 'זול', niqqud: 'זוֹל' },
  { from: 'חדק', niqqud: 'חֵדֶק' },
  { from: 'חיובי', niqqud: 'חִיּוּבִי' },
  { from: 'חיסכון', niqqud: 'חִסָּכוֹן' },
  { from: 'יוקרה', niqqud: 'יוֹקְרָה' },
  { from: 'יתרון', niqqud: 'יִתְרוֹן' },
  { from: 'לחץ חברתי', niqqud: 'לַחַץ חֶבְרָתִי' },
  { from: 'לקוח', niqqud: 'לָקוֹחַ' },
  { from: 'מוניטין', niqqud: 'מוֹנִיטִין' },
  { from: 'מוצר', niqqud: 'מוּצָר' },
  { from: 'מותג', niqqud: 'מוּתָג' },
  { from: 'נימוק', niqqud: 'נִמּוּק' },
  { from: 'ספריית ענן', niqqud: 'סִפְרִיַּת עָנָן' },
  { from: 'עבר', niqqud: 'עָבָר' },
  { from: 'ערב', niqqud: 'עֶרֶב' },
  { from: 'פרסומת', niqqud: 'פִּרְסֹמֶת' },
  { from: 'קניות', niqqud: 'קְנִיּוֹת' },
  { from: 'רושם', niqqud: 'רֹשֶׁם' },
  { from: 'רכש', niqqud: 'רָכַשׁ' },
  { from: 'שיווק', niqqud: 'שִׁוּוּק' },
  { from: 'שיקול', niqqud: 'שִׁקּוּל' },
  { from: 'תמנון', niqqud: 'תְּמָנוּן' },
  { from: 'תקציב', niqqud: 'תַּקְצִיב' },
];

// Normalize truncated/typo partOfSpeech labels across the dictionary
const POS_MAP: Record<string, string> = {
  'שם עצם (זכר': 'שם עצם (זכר)',
  'שם עצם (נקבה': 'שם עצם (נקבה)',
  'שם עצם (רבים': 'שם עצם (רבים)',
  'פועל (פיעל': 'פועל (פיעל)',
  'ש"ע, נקבה (הרחבה': 'שם עצם (נקבה)',
  'ש"ע, זכר (הרחבה': 'שם עצם (זכר)',
  'צירוף, נקבה (הרחבה': 'צירוף לשוני (נקבה)',
  'ש"ע, נ"ר (יחיד: חוויה': 'שם עצם (נקבה, רבים)',
  'ש"ע, ז"ר': 'שם עצם (זכר, רבים)',
  'ש"ע, ז"ר (הרחבה': 'שם עצם (זכר, רבים)',
  'ש"ע, נקבה (שיקוף': 'שם עצם (נקבה)',
  'מילת קשור': 'מילת קישור',
  'פעולה': 'שם פעולה',
};

// Milog / Hebrew Academy verified niqqud for common pronunciation traps & homographs
const NIQQUD_ADDITIONS: Record<string, string> = {
  אזור: 'אֵזוֹר',
  אירוע: 'אֵרוּעַ',
  אלימות: 'אַלִּימוּת',
  אמנם: 'אָמְנָם',
  אנרגיה: 'אֶנֶרְגְּיָה',
  אפליה: 'אַפְלָיָה',
  ארגון: 'אִרְגּוּן',
  אשמה: 'אַשְׁמָה',
  בדידות: 'בְּדִידוּת',
  בחירה: 'בְּחִירָה',
  ביטוי: 'בִּטּוּי',
  ביקורת: 'בִּקֹּרֶת',
  בקר: 'בָּקָר',
  גבול: 'גְּבוּל',
  גישה: 'גִּישָׁה',
  גל: 'גַּל',
  גס: 'גַּס',
  גרגר: 'גַּרְגֵּר',
  דור: 'דּוֹר',
  דיכאון: 'דִּכָּאוֹן',
  דל: 'דַּל',
  דמות: 'דְּמוּת',
  דפוס: 'דְּפוּס',
  היגיון: 'הִגָּיוֹן',
  המנון: 'הִמְנוֹן',
  הנפשה: 'הַנְפָּשָׁה',
  השראה: 'הַשְׁרָאָה',
  ותיק: 'וָתִיק',
  זכות: 'זְכוּת',
  זיכרון: 'זִכָּרוֹן',
  זעם: 'זַעַם',
  זר: 'זָר',
  חוק: 'חֹק',
  חזון: 'חָזוֹן',
  חיבוק: 'חִבּוּק',
  חרב: 'חֶרֶב',
  חרטה: 'חֲרָטָה',
  חשמל: 'חַשְׁמַל',
  טבע: 'טֶבַע',
  טהור: 'טָהוֹר',
  טענה: 'טַעֲנָה',
  טקסט: 'טֶקְסְט',
  ידידות: 'יְדִידוּת',
  יצירה: 'יְצִירָה',
  ירושה: 'יְרֻשָּׁה',
  כבוד: 'כָּבוֹד',
  כלל: 'כְּלָל',
  כמות: 'כַּמּוּת',
  כפייה: 'כְּפִיָּה',
  לאום: 'לְאֹם',
  לגמרי: 'לְגַמְרֵי',
  להקה: 'לַהֲקָה',
  לשכה: 'לִשְׁכָּה',
  מאמץ: 'מַאֲמָץ',
  מבטא: 'מִבְטָא',
  מגמה: 'מְגַמָּה',
  מדיניות: 'מְדִינִיּוּת',
  מדרון: 'מִדְרוֹן',
  מומחה: 'מֻמְחֶה',
  מוסר: 'מוּסָר',
  מועצה: 'מוֹעָצָה',
  מורשת: 'מוֹרֶשֶׁת',
  מחאה: 'מְחָאָה',
  מחלוקת: 'מַחְלֹקֶת',
  מחקר: 'מֶחְקָר',
  מכללה: 'מִכְלָלָה',
  ממשלה: 'מֶמְשָׁלָה',
  מסורת: 'מָסֹרֶת',
  מפלגה: 'מִפְלָגָה',
  מרד: 'מֶרֶד',
  משבר: 'מַשְׁבֵּר',
  מתח: 'מֶתַח',
  נאמנות: 'נֶאֱמָנוּת',
  נהר: 'נָהָר',
  נוף: 'נוֹף',
  נחמה: 'נֶחָמָה',
  ניצחון: 'נִצָּחוֹן',
  נמל: 'נָמֵל',
  נפש: 'נֶפֶשׁ',
  נשיא: 'נָשִׂיא',
  סגנון: 'סִגְנוֹן',
  סופה: 'סוּפָה',
  סחורה: 'סְחוֹרָה',
  סמכות: 'סַמְכוּת',
  סקר: 'סֶקֶר',
  עבירה: 'עֲבֵרָה',
  עוצמה: 'עָצְמָה',
  עימות: 'עִמּוּת',
  עצה: 'עֵצָה',
  ערוץ: 'עָרוּץ',
  ערך: 'עֵרֶךְ',
  ערפל: 'עֲרָפֶל',
  פגישה: 'פְּגִישָׁה',
  פגם: 'פְּגָם',
  פחד: 'פַּחַד',
  פליאה: 'פְּלִיאָה',
  פסגה: 'פִּסְגָּה',
  פריחה: 'פְּרִיחָה',
  פרס: 'פְּרָס',
  פשרה: 'פְּשָׁרָה',
  צבא: 'צָבָא',
  צורך: 'צֹרֶךְ',
  צליל: 'צְלִיל',
  צמצום: 'צִמְצוּם',
  צעד: 'צַעַד',
  צער: 'צַעַר',
  צפיפות: 'צְפִיפוּת',
  צרור: 'צְרוֹר',
  צרה: 'צָרָה',
  צרפת: 'צָרְפַת',
  קדוש: 'קָדוֹשׁ',
  'קורת רוח': 'קוֹרַת רוּחַ',
  קיום: 'קִיּוּם',
  קיפוח: 'קִפּוּחַ',
  קיצוני: 'קִיצוֹנִי',
  קישור: 'קִשּׁוּר',
  קללה: 'קְלָלָה',
  קן: 'קֵן',
  קצב: 'קֶצֶב',
  קרבה: 'קִרְבָה',
  קריירה: 'קַרְיֵרָה',
  קרקע: 'קַרְקַע',
  קשוח: 'קָשׁוּחַ',
  ראיות: 'רְאָיוֹת',
  רוגז: 'רֹגֶז',
  רווח: 'רֶוַח',
  ריב: 'רִיב',
  ריבית: 'רִבִּית',
  רמה: 'רָמָה',
  רסן: 'רֶסֶן',
  רעות: 'רֵעוּת',
  רשות: 'רְשׁוּת',
  רשימה: 'רְשִׁימָה',
  רשע: 'רָשָׁע',
  רשת: 'רֶשֶׁת',
  שאיפה: 'שְׁאִיפָה',
  שביתה: 'שְׁבִיתָה',
  שגריר: 'שַׁגְרִיר',
  שד: 'שֵׁד',
  שוחד: 'שֹׁחַד',
  שורש: 'שֹׁרֶשׁ',
  שותף: 'שֻׁתָּף',
  שחיתות: 'שְׁחִיתוּת',
  שטח: 'שֶׁטַח',
  שירות: 'שֵׁרוּת',
  שכל: 'שֵׂכֶל',
  שלווה: 'שַׁלְוָה',
  שמועה: 'שְׁמוּעָה',
  שער: 'שַׁעַר',
  שפע: 'שֶׁפַע',
  שריר: 'שְׁרִיר',
  תאוצה: 'תְּאוּצָה',
  תבוסה: 'תְּבוּסָה',
  תביעה: 'תְּבִיעָה',
  תבנית: 'תַּבְנִית',
  תגלית: 'תַּגְלִית',
  תדהמה: 'תַּדְהֵמָה',
  תהליך: 'תַּהֲלִיךְ',
  תופעה: 'תּוֹפָעָה',
  תוצאה: 'תּוֹצָאָה',
  תוקף: 'תֹּקֶף',
  תחבורה: 'תַּחְבּוּרָה',
  תחושה: 'תְּחוּשָׁה',
  תחזית: 'תַּחֲזִית',
  תחייה: 'תְּחִיָּה',
  תחליף: 'תַּחְלִיף',
  תיירות: 'תַּיָּרוּת',
  תמורה: 'תְּמוּרָה',
  תמיכה: 'תְּמִיכָה',
  תמצית: 'תַּמְצִית',
  תנודה: 'תְּנוּדָה',
  תנופה: 'תְּנוּפָה',
  תסריט: 'תַּסְרִיט',
  תעלומה: 'תַּעֲלוּמָה',
  תעמולה: 'תַּעֲמוּלָה',
  תערוכה: 'תַּעֲרוּכָה',
  תעשייה: 'תַּעֲשִׂיָּה',
  תפקיד: 'תַּפְקִיד',
  תקופה: 'תְּקוּפָה',
  תקנה: 'תַּקָּנָה',
  תקציר: 'תַּקְצִיר',
  תשוקה: 'תְּשׁוּקָה',
  תשלום: 'תַּשְׁלוּם',
  תשתית: 'תַּשְׁתִּית',
};

function validateNiqqud(niqqud: string): string[] {
  const errs: string[] = [];
  const chars = [...niqqud];
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (/[\u0591-\u05C7]/.test(ch)) {
      if (i === 0 || (!/[א-ת]/.test(chars[i - 1]) && !/[\u0591-\u05C7]/.test(chars[i - 1]))) {
        errs.push(`ORPHAN_MARK:${ch}`);
      }
      continue;
    }
    let j = i + 1;
    let marks = '';
    while (j < chars.length && /[\u0591-\u05C7]/.test(chars[j])) {
      marks += chars[j];
      j++;
    }
    if (!marks) continue;
    const vowels = marks.match(/[\u05B0-\u05BB\u05C7]/g) || [];
    const dagesh = marks.includes('\u05BC');
    const shinDot = marks.includes('\u05C1') || marks.includes('\u05C2');
    if (vowels.length > 1) errs.push(`MULTI_VOWEL:${ch}${marks}`);
    if (shinDot && ch !== 'ש') errs.push(`SHIN_DOT_ON_${ch}`);
    if (dagesh && /[אחער]/.test(ch)) errs.push(`DAGESH_ON_${ch}`);
    if (dagesh && ch === 'ה' && vowels.length > 0) errs.push('MAPIQ_WITH_VOWEL');
    if (dagesh && ch === 'ו' && vowels.length > 0) errs.push('SHURUK_WITH_VOWEL');
    if (dagesh && /[םןףץ]/.test(ch)) errs.push(`DAGESH_ON_FINAL_${ch}`);
    if (dagesh && /[ימנלסצזקש]/.test(ch) && (i === 0 || /[\s/\-]/.test(chars[i - 1]))) {
      errs.push(`INITIAL_DAGESH_${ch}`);
    }
    if (/[םןףץ]/.test(ch) && vowels.length > 0) errs.push(`VOWEL_ON_FINAL_${ch}`);
    i = j - 1;
  }
  return errs;
}

function main() {
  const data = JSON.parse(fs.readFileSync(DICT_PATH, 'utf8'));
  const entries = data.entries as Array<Record<string, any>>;

  const fixMap = new Map(HEADWORD_FIXES.map((f) => [f.from, f]));
  let headwordsFixed = 0;
  let posFixed = 0;
  let niqqudFixed = 0;
  let niqqudAdded = 0;

  for (const entry of entries) {
    const fix = fixMap.get(entry.word);
    if (fix) {
      if (fix.word && fix.word !== entry.word) {
        entry.word = fix.word;
        entry.normalizedKey = toCanonicalKey(fix.word);
        entry.firstLetter = getFirstHebrewLetter(fix.word);
        headwordsFixed++;
      }
      if (fix.niqqud !== undefined) {
        if (entry.niqqud !== fix.niqqud) {
          entry.niqqud = fix.niqqud;
          niqqudFixed++;
        }
      }
      if (fix.partOfSpeech) entry.partOfSpeech = fix.partOfSpeech;
      if (fix.definitionHe) entry.definitionHe = fix.definitionHe;
      if (fix.translationAr) entry.translationAr = fix.translationAr;
      if (fix.synonyms) entry.synonyms = fix.synonyms;
      if (fix.antonyms) entry.antonyms = fix.antonyms;
      if (fix.plural === null) delete entry.plural;
      else if (fix.plural) entry.plural = fix.plural;
    }

    if (entry.partOfSpeech && POS_MAP[entry.partOfSpeech]) {
      entry.partOfSpeech = POS_MAP[entry.partOfSpeech];
      posFixed++;
    }

    if (!entry.niqqud && NIQQUD_ADDITIONS[entry.word]) {
      entry.niqqud = NIQQUD_ADDITIONS[entry.word];
      niqqudAdded++;
    }
  }

  // Deduplicate & merge any colliding normalizedKeys created by spelling fixes
  // (e.g., מסרתי -> מסורתי, צפור -> ציפור)
  const mergedByKey = new Map<string, Record<string, any>>();
  const uniq = (arr?: string[]) => Array.from(new Set((arr ?? []).filter(Boolean)));
  for (const entry of entries) {
    const key = entry.normalizedKey;
    const prev = mergedByKey.get(key);
    if (!prev) {
      mergedByKey.set(key, entry);
      continue;
    }
    const merged: Record<string, any> = {
      ...prev,
      niqqud: prev.niqqud || entry.niqqud,
      definitionHe: prev.definitionHe || entry.definitionHe,
      translationAr: prev.translationAr || entry.translationAr,
      partOfSpeech:
        prev.partOfSpeech && prev.partOfSpeech !== 'שם עצם'
          ? prev.partOfSpeech
          : entry.partOfSpeech || prev.partOfSpeech,
      plural: prev.plural || entry.plural,
      exampleSentence: prev.exampleSentence || entry.exampleSentence,
      curriculumTier: prev.curriculumTier || entry.curriculumTier,
      levels: uniq([...(prev.levels ?? []), ...(entry.levels ?? [])]),
      grades: uniq([...(prev.grades ?? []), ...(entry.grades ?? [])]),
      contentDomains: uniq([...(prev.contentDomains ?? []), ...(entry.contentDomains ?? [])]),
      sources: uniq([...(prev.sources ?? []), ...(entry.sources ?? [])]),
      synonyms: uniq([...(prev.synonyms ?? []), ...(entry.synonyms ?? [])]),
      antonyms: uniq([...(prev.antonyms ?? []), ...(entry.antonyms ?? [])]),
      updatedAt: new Date().toISOString(),
    };
    if (!merged.synonyms.length) delete merged.synonyms;
    if (!merged.antonyms.length) delete merged.antonyms;
    mergedByKey.set(key, merged);
  }
  const dedupedEntries = Array.from(mergedByKey.values());

  // Re-sort strictly alphabetically after headword fixes (e.g. ז -> דחפור)
  const collator = new Intl.Collator('he');
  dedupedEntries.sort((a, b) => collator.compare(a.word, b.word));

  // Verify ZERO duplicate normalized keys & ZERO broken niqqud combining marks
  const seenKeys = new Map<string, string>();
  let dupKeys = 0;
  let badNiqqudCount = 0;
  for (const e of dedupedEntries) {
    if (seenKeys.has(e.normalizedKey)) {
      console.error('DUP KEY:', e.normalizedKey, seenKeys.get(e.normalizedKey), e.word);
      dupKeys++;
    } else {
      seenKeys.set(e.normalizedKey, e.word);
    }
    if (e.niqqud) {
      const errs = validateNiqqud(e.niqqud).filter(
        (code) =>
          !(e.word === 'גבוה' && code === 'MAPIQ_WITH_VOWEL') &&
          !(e.word === 'מגוון' && code === 'SHURUK_WITH_VOWEL')
      );
      if (errs.length > 0) {
        console.error('BAD NIQQUD:', e.word, e.niqqud, errs);
        badNiqqudCount++;
      }
    }
  }

  // Check remaining non-Hebrew characters in headwords
  const latinHeadwords = dedupedEntries.filter((e) => /[A-Za-z0-9]/.test(e.word)).map((e) => e.word);

  data.entries = dedupedEntries;
  data.bundleVersion = 'v4_milog_linguistic';
  data.exportedAt = new Date().toISOString();
  fs.writeFileSync(DICT_PATH, JSON.stringify(data), 'utf8');

  fs.writeFileSync(
    V4_PATH,
    JSON.stringify({
      bundleVersion: 'v4_milog_linguistic',
      headwordFixes: HEADWORD_FIXES,
      posMap: POS_MAP,
      niqqudAdditions: NIQQUD_ADDITIONS,
    }),
    'utf8'
  );

  console.log(
    JSON.stringify(
      {
        totalEntries: dedupedEntries.length,
        withNiqqud: dedupedEntries.filter((e) => e.niqqud).length,
        withArabic: dedupedEntries.filter((e) => e.translationAr && e.translationAr.trim()).length,
        headwordsFixed,
        mergedDuplicates: entries.length - dedupedEntries.length,
        niqqudFixed,
        niqqudAdded,
        posFixed,
        dupKeys,
        badNiqqudCount,
        latinHeadwords,
        v4Bytes: fs.statSync(V4_PATH).size,
      },
      null,
      2
    )
  );
}

main();
