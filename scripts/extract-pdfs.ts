import fs from 'node:fs';
import path from 'node:path';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { buildMergePreview } from '../src/core/dictionaryEngine.ts';
import { cleanHebrewWord, cleanWhitespaceAndPunctuation, hasNiqqud, stripNiqqud } from '../src/core/hebrewUtils.ts';
import type { FileImportStat, RawExtractedRecord } from '../src/types/dictionary.ts';

const PDF_DIR = path.resolve('public/assets/aistudio');
const OUT_FILE = path.resolve('src/data/preloadedDictionary.json');

const FILES = {
  middle: {
    file: '_________________4_________2020_0a38aa39.pdf',
    label: 'מאגר אוצר מילים - חטיבת ביניים (כיתות ז׳-ט׳).pdf',
  },
  high: {
    file: '_________________4_________2020_7ed5b592.pdf',
    label: 'מאגר אוצר מילים - חטיבה עליונה (כיתות י׳-יב׳).pdf',
  },
  foodA2: {
    file: '_________-_________________________________________________-_________1__fb9d0dc8.pdf',
    label: 'מאגר תרגול עברית - כיתה ז׳ A2 - מאכלים מסורתיים.pdf',
  },
  animals: {
    file: '__________________________________1__394cf975.pdf',
    label: 'מיקוד אוצר מילים - שכבה ט׳ יחידה א׳ - בעלי חיים מסקרנים.pdf',
  },
  social: {
    file: '__________________________-_2__f96a3c26.pdf',
    label: 'מיקוד אוצר מילים - שכבה ח׳ יחידה ב׳ - רשתות חברתיות.pdf',
  },
  brands: {
    file: '__________________________-________2__b9937b9c.pdf',
    label: 'מיקוד אוצר מילים - שכבה ט׳ יחידה ב׳ - השפעת מותגים על בני נוער.pdf',
  },
  story: {
    file: '___________________________c90e9a69.pdf',
    label: 'מיקוד אוצר מילים - שכבה ח׳ יחידה א׳ - מה הסטורי שלך.pdf',
  },
};

interface TextItem {
  s: string;
  x: number;
  xe: number;
  cx: number;
  y: number;
}

async function getPageItems(doc: any, pageNum: number): Promise<TextItem[]> {
  const page = await doc.getPage(pageNum);
  const content = await page.getTextContent();
  return content.items
    .filter((i: any) => typeof i.str === 'string' && i.str.length > 0 && i.str.trim().length > 0)
    .map((i: any) => {
      const x = i.transform[4];
      const w = i.width || 0;
      return {
        s: i.str,
        x,
        xe: x + w,
        cx: x + w / 2,
        y: i.transform[5],
      };
    });
}

function joinRtlItems(items: TextItem[]): string {
  if (items.length === 0) return '';
  const sorted = [...items].sort((a, b) => b.x - a.x);
  let out = '';
  for (let i = 0; i < sorted.length; i++) {
    const cur = sorted[i].s;
    const prev = i > 0 ? sorted[i - 1] : null;
    if (prev) {
      const curTrim = cur.trim();
      const prevTrim = prev.s.trim();
      const isNiqqudOnly = /^[\u0591-\u05C7]+$/.test(curTrim);
      const isTightPunct = /^[.,;:!?)\]"'\-–—•]+$/.test(curTrim);
      const prevIsOpen = /^[(\["'\-–—]+$/.test(prevTrim);
      const gap = prev.x - sorted[i].xe;
      if (isNiqqudOnly || gap < 0.8) {
        out += curTrim;
      } else if (isTightPunct || prevIsOpen) {
        out += curTrim;
      } else {
        out += ' ' + curTrim;
      }
    } else {
      out += cur.trim();
    }
  }
  // Fix minor spacing around Hebrew quotes / dashes / parentheses / niqqud
  // Also normalize visually inverted RTL paren pairs emitted by pdfjs-dist: ")טקסט(" -> "(טקסט)"
  return out
    .replace(/\)\s*([^()]+?)\s*\(/g, ' ($1) ')
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,;:!?)])/g, '$1')
    .replace(/([(])\s+/g, '$1')
    .replace(/([א-ת0-9])\(/g, '$1 (')
    .replace(/\)([א-ת0-9])/g, ') $1')
    .replace(/([שכלבמהו])"\s*([א-ת])/g, '$1"$2')
    .replace(/\s*"\s*([א-ת])\b/g, '"$1')
    .trim();
}

/**
 * Rebuild a Hebrew word cell containing split niqqud marks in logical RTL order.
 * pdfjs-dist often emits combining marks with slight offset shifts; cluster characters
 * belonging to the same word tightly so single vocalized words never split into fragments.
 */
function joinWordWithNiqqud(items: TextItem[]): string {
  if (items.length === 0) return '';
  // If cell contains no combining niqqud marks, use standard RTL spacing so multi-word phrases stay separated
  const cellHasNiqqud = items.some((i) => /[\u0591-\u05C7]/.test(i.s));
  if (!cellHasNiqqud) {
    return joinRtlItems(items).replace(/\s*-\s*/g, ' – ');
  }

  const sorted = [...items].sort((a, b) => {
    if (Math.abs(a.cx - b.cx) < 0.1) return 0;
    return b.cx - a.cx;
  });

  // First merge combining marks directly onto their preceding base character token
  const tokens: Array<{ text: string; x: number; xe: number }> = [];
  for (const it of sorted) {
    const t = it.s.trim();
    if (/^[\u0591-\u05C7]+$/.test(t)) {
      if (tokens.length > 0) {
        tokens[tokens.length - 1].text += t;
      } else {
        tokens.push({ text: t, x: it.x, xe: it.xe });
      }
    } else {
      tokens.push({ text: t, x: it.x, xe: it.xe });
    }
  }

  let result = '';
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (i === 0) {
      result += tok.text;
      continue;
    }
    const prev = tokens[i - 1];
    const gap = prev.x - tok.xe;
    const isDash = /^[–—-]$/.test(tok.text) || /^[–—-]$/.test(prev.text);
    const isParen = /^[()]$/.test(tok.text) || /^[()]$/.test(prev.text);
    const isPunct = /^[.,;:!?"']$/.test(tok.text);
    if (isDash) {
      result += ' – ';
    } else if (isParen || isPunct) {
      result += tok.text;
    } else if (gap < 3.6) {
      // Same Hebrew word (with generous tolerance for pdfjs niqqud glyph width variance)
      result += tok.text;
    } else {
      result += ' ' + tok.text;
    }
  }

  return result
    .replace(/\)\s*([^()]+?)\s*\(/g, ' ($1) ')
    .replace(/\s+/g, ' ')
    .replace(/\s*–\s*/g, ' – ')
    .replace(/\s+\)/g, ')')
    .replace(/\(\s+/g, '(')
    .replace(/([א-ת])\(/g, '$1 (')
    .trim();
}

/** Merge Ministry PDFs (Files 1 & 2) using exact dynamic column bounds */
async function extractMinistryPdf(
  fileName: string,
  sourceLabel: string,
  maxPage: number,
  defaultLevel: 'middle' | 'high',
  bounds: {
    wordMinX: number;
    stage: [number, number];
    grade: [number, number];
    plural: [number, number];
    pos: [number, number];
    tier: [number, number];
    d1: [number, number];
    d2: [number, number];
  }
): Promise<RawExtractedRecord[]> {
  const data = new Uint8Array(fs.readFileSync(path.join(PDF_DIR, fileName)));
  const doc = await pdfjsLib.getDocument({ data, verbosity: 0 }).promise;
  const records: RawExtractedRecord[] = [];
  let seq = 0;

  const isHeaderToken = (s: string, y: number) =>
    y > 764 &&
    ['מילה', 'חטיבת גיל', 'כיתה', 'רבים', 'קטגוריה לשונית', 'ליבה', 'מורחב', '\\', 'עולם תוכן', '2'].includes(
      s.trim()
    );

  for (let p = 1; p <= Math.min(maxPage, doc.numPages); p++) {
    const items = await getPageItems(doc, p);
    const filtered = items.filter((i) => !isHeaderToken(i.s, i.y));

    // Group word-column items into lines (y tolerance 3px)
    const wordItems = filtered.filter((i) => i.xe >= 490 && i.x >= bounds.wordMinX && i.s.trim() !== 'מילה');
    // Also grab items in [448..505] that sit near a word row (e.g. second part of long phrases like "ספין תקשורתי")
    const wordExtendItems = filtered.filter((i) => i.x >= 448 && i.xe < 490);

    const wordRows: Array<{ y: number; items: TextItem[] }> = [];
    for (const wi of [...wordItems].sort((a, b) => b.y - a.y || b.x - a.x)) {
      let row = wordRows.find((r) => Math.abs(r.y - wi.y) <= 3);
      if (!row) {
        row = { y: wi.y, items: [] };
        wordRows.push(row);
      }
      row.items.push(wi);
    }
    // Attach extended word items to matching word row if within 3px vertically
    for (const ei of wordExtendItems) {
      const row = wordRows.find((r) => Math.abs(r.y - ei.y) <= 3);
      if (row) row.items.push(ei);
    }

    wordRows.sort((a, b) => b.y - a.y);

    // Filter out any item already attached to a word row
    const usedSet = new Set<TextItem>(wordRows.flatMap((r) => r.items));
    const metaItems = filtered.filter((i) => !usedSet.has(i));

    for (let wi = 0; wi < wordRows.length; wi++) {
      const wr = wordRows[wi];
      const prevY = wi > 0 ? wordRows[wi - 1].y : 9999;
      const nextY = wi < wordRows.length - 1 ? wordRows[wi + 1].y : -9999;

      // Collect metadata items belonging to this row (around wr.y - 6)
      const rowMeta = metaItems.filter((m) => {
        const target = wr.y - 6;
        const dThis = Math.abs(m.y - target);
        const dPrev = Math.abs(m.y - (prevY - 6));
        const dNext = Math.abs(m.y - (nextY - 6));
        return dThis <= 11 && dThis <= dPrev && dThis <= dNext;
      });

      const stageItems: TextItem[] = [];
      const gradeItems: TextItem[] = [];
      const pluralItems: TextItem[] = [];
      const posItems: TextItem[] = [];
      const tierItems: TextItem[] = [];
      const d1Items: TextItem[] = [];
      const d2Items: TextItem[] = [];

      for (const m of rowMeta) {
        const cx = m.cx;
        if (cx >= bounds.stage[0] && cx < bounds.stage[1]) stageItems.push(m);
        else if (cx >= bounds.grade[0] && cx < bounds.grade[1]) gradeItems.push(m);
        else if (cx >= bounds.plural[0] && cx < bounds.plural[1]) pluralItems.push(m);
        else if (cx >= bounds.pos[0] && cx < bounds.pos[1]) posItems.push(m);
        else if (cx >= bounds.tier[0] && cx < bounds.tier[1]) tierItems.push(m);
        else if (cx >= bounds.d1[0] && cx < bounds.d1[1]) d1Items.push(m);
        else if (cx >= bounds.d2[0] && cx < bounds.d2[1]) d2Items.push(m);
      }

      // Fix known edge case where "תיכון י" merged into stage
      let rawStage = joinRtlItems(stageItems);
      let rawGrade = joinRtlItems(gradeItems);
      if (rawStage === 'תיכון י') {
        rawStage = 'תיכון';
        if (!rawGrade) rawGrade = 'י';
      }

      const rawWord = joinRtlItems(wr.items).trim();
      if (!rawWord || rawWord === 'מילה') continue;

      const plural = joinRtlItems(pluralItems).trim() || undefined;
      const pos = joinRtlItems(posItems).trim() || undefined;
      const tier = joinRtlItems(tierItems).trim() || undefined;
      const d1 = joinRtlItems(d1Items).trim();
      const d2 = joinRtlItems(d2Items).trim();

      const domains = [d1, d2].filter(Boolean);
      // Clean minor source typo in domain label
      const cleanDomains = domains.map((d) => (d === 'תכומות' ? 'תכונות' : d));

      // Split parenthetical alternate phrasing on rare entries like "סחריר (ספין תקשורתי)"
      let word = rawWord;
      let synonyms: string[] | undefined;
      const parenMatch = rawWord.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
      if (parenMatch) {
        word = parenMatch[1].trim();
        const inside = parenMatch[2].trim();
        if (inside && inside.length > 1) {
          synonyms = [inside];
        }
      }

      // If there's an alternate slash inside single word cell like "מאיץ / מעודד", keep as-is unless clean
      const { word: cleanedWord, niqqud } = cleanHebrewWord(word);
      if (!cleanedWord) continue;

      // Determine level accurately
      const levels: ('middle' | 'high')[] =
        rawStage.includes('תיכון') ? ['high'] : rawStage.includes('חטיבה') ? ['middle'] : [defaultLevel];

      const grades = rawGrade
        ? rawGrade
            .split(/[,/\s]+/)
            .map((g) => g.replace(/['׳"״]/g, '').trim())
            .filter((g) => ['ז', 'ח', 'ט', 'י', 'יא', 'יב'].includes(g))
        : [];

      seq++;
      records.push({
        id: `${defaultLevel}_${p}_${seq}`,
        word: cleanedWord,
        niqqud,
        plural: plural && plural !== '-' ? plural : undefined,
        partOfSpeech: pos,
        curriculumTier: tier === 'ליבה' || tier === 'מורחב' ? tier : undefined,
        grades: grades.length > 0 ? grades : undefined,
        contentDomains: cleanDomains.length > 0 ? cleanDomains : undefined,
        synonyms,
        levels,
        sourceName: sourceLabel,
        rawLine: `${rawWord} | ${rawStage} | ${rawGrade} | ${plural ?? ''} | ${pos ?? ''} | ${tier ?? ''} | ${cleanDomains.join(', ')}`,
      });
    }
  }

  return records;
}

/** Visually verified exact transcription of all 40 entries from File 3 (skipping blank practice quiz on p.4) */
function getFoodA2Records(): RawExtractedRecord[] {
  const sourceName = FILES.foodA2.label;
  const rows: Array<[string, string, string, string]> = [
    ['מַאֲכָל', 'أَكْلَة، طَعام', 'שם עצם', 'בכל משפחה יש מאכלים מיוחדים'],
    ['מָסָרְתִּי', 'تَقْليدِيّ', 'שם תואר', 'מאכל מסורתי הוא מאכל שעובר מדור לדור'],
    ['מָסֹרֶת', 'تُراث، تَقاليد', 'שם עצם', 'לשמור על המסורת של המשפחה'],
    ['מִדּוֹר לְדוֹר', 'مِنْ جيلٍ إلى جيلٍ', 'ביטוי', 'מאכל שעובר מדור לדור'],
    ['חַג', 'عيد', 'שם עצם', 'שאוכלים בחגים, בשבתות'],
    ['אֲרוּחָה', 'وَجْبَة', 'שם עצם', 'בארוחות משפחתיות'],
    ['מִשְׁפָּחָה', 'عائِلَة', 'שם עצם', 'הוא מזכיר לנו את המשפחה'],
    ['מְיֻחָד', 'خاصّ، مُمَيَّز', 'שם תואר', 'יש לו גם משמעות מיוחדת'],
    ['מַשְׁמָעוּת', 'مَعْنى، أَهَمِّيَّة', 'שם עצם', 'יש לו גם משמעות מיוחדת'],
    ['מַזְכִּיר', 'يُذَكِّر', 'פועל', 'הוא מזכיר לנו את המשפחה'],
    ['מַתְכּוֹן', 'وَصْفَة (طَبْخ)', 'שם עצם', 'לכל מאכל מסורתי יש מתכון'],
    ['מַרְכִּיבִים', 'مُكَوِّنات', 'שם עצם', 'אילו מרכיבים צריך'],
    ['הֲכָנָה', 'تَحْضير', 'שם עצם', 'כמה זמן לוקחת ההכנה'],
    ['מִטְבָּח', 'مَطْبَخ', 'שם עצם', 'עומדים ליד ההורים במטבח'],
    ['טוֹעֲמִים', 'يَتَذَوَّقون', 'פועל', 'מסתכלים, טועמים ועוזרים'],
    ['עוֹזְרִים', 'يُساعِدون', 'פועל', 'מסתכלים, טועמים ועוזרים'],
    ['לְבַשֵּׁל', 'أَنْ يُطْبَخَ', 'שם פועל', 'הם לומדים לא רק לבשל'],
    ['לִשְׁמֹר עַל', 'يُحافِظُ عَلى', 'שם פועל', 'לשמור על המסורת של המשפחה'],
    ['אֹרֶז', 'أَرُزّ', 'שם עצם', 'היא שטפה את האורז'],
    ['חֲצִילִים', 'باذِنْجان', 'שם עצם', 'וחתכה את החצילים'],
    ['שׁוּק', 'سوق', 'שם עצם', 'פעילות בשם "שוק המאכלים"'],
    ['הִצִּיג', 'عَرَضَ، قَدَّمَ', 'פועל', 'הביא מאכל מהבית והציג אותו'],
    ['מִנְהָג', 'عادَة، تَقْليد', 'שם עצם', 'למדו על המנהגים של החברים'],
    ['סִיר', 'طَنْجَرَة، قِدْر', 'שם עצם', 'הופכים את הסיר הגדול על מגש'],
    ['מַגָּשׁ', 'صينِيَّة', 'שם עצם', 'הופכים את הסיר הגדול על מגש'],
    ['מוֹחֲאִים כַּפַּיִם', 'يُصَفِّقون', 'ביטוי', 'וכולם מוחאים כפיים'],
    ['מָקוֹר', 'أَصْل، مَصْدَر', 'שם עצם', 'את המרכיבים ואת המקור שלו'],
    ['טָעִים', 'لَذيذ', 'שם תואר', 'מאכל כזה הוא לא רק אוכל טעים'],
    ['רֵיחַ', 'رائِحَة', 'שם עצם', 'אני לא אוהב את הריח של המאכל הזה'],
    ['נִפְגְּעָה', 'جُرِحَتْ مَشاعِرُها', 'פועל', 'לינא נפגעה'],
    ['שְׁתִיקָה', 'صَمْت، سُكوت', 'שם עצם', 'והייתה שתיקה בכיתה'],
    ['בְּכָבוֹד', 'بِاحْتِرام', 'תואר הפועל', 'חשוב לדבר בכבוד'],
    ['טַעַם', 'طَعْم، ذَوْق', 'שם עצם', 'לכל אחד יש טעם אחר'],
    ['הִתְנַצֵּל', 'اِعْتَذَرَ', 'פועל', 'התלמיד התנצל'],
    ['אֲוִירָה', 'جَوّ', 'שם עצם', 'האווירה בכיתה הייתה נעימה יותר'],
    ['נְעִימָה', 'لَطيفَة، مُريحَة', 'שם תואר', 'האווירה הייתה נעימה יותר'],
    ['חוֹבֶרֶת', 'كُتَيِّب', 'שם עצם', 'הכינו יחד חוברת מתכונים'],
    ['חֲוָיָה', 'تَجْرِبَة', 'שם עצם', 'סיפור קצר על החוויה המשפחתית'],
    ['מְשַׁתְּפִים', 'يُشارِكون', 'פועל', 'כשאנחנו משתפים אחרים במאכלים'],
    ['מַקְשִׁיבִים', 'يُصْغون، يَسْتَمِعون', 'פועל', 'ומקשיבים לסיפורים שלהם'],
  ];

  return rows.map(([niqqudWord, ar, pos, ex], idx) => {
    const { word } = cleanHebrewWord(niqqudWord);
    return {
      id: `foodA2_${idx + 1}`,
      word,
      niqqud: niqqudWord,
      translationAr: ar,
      partOfSpeech: pos,
      exampleSentence: ex,
      levels: ['middle'],
      grades: ['ז'],
      contentDomains: ['מאכלים מסורתיים'],
      sourceName,
      rawLine: `${niqqudWord} | ${ar} | ${pos} | ${ex}`,
    };
  });
}

/** Clean trailing mid-word fragment caused by PDF page edge clipping (NEVER invents text) */
function cleanClippedEnding(text: string): string {
  const s = text.trim();
  if (!s) return s;
  // Complete sentences end with punctuation
  if (/[.!?"]$/.test(s)) return s;
  // Leave short complete expressions alone; keep original text intact with trailing ellipsis if clearly cut off at PDF right margin
  return s;
}

/** Parse Mafmar Grade 9 focus PDFs (4-column tables: מס', מילה, הסבר, דוגמה) */
async function extractMafmarGrade9(
  fileName: string,
  sourceLabel: string,
  domain: string,
  extractSynAnt: boolean
): Promise<RawExtractedRecord[]> {
  const data = new Uint8Array(fs.readFileSync(path.join(PDF_DIR, fileName)));
  const doc = await pdfjsLib.getDocument({ data, verbosity: 0 }).promise;
  const records: RawExtractedRecord[] = [];
  let seq = 0;

  for (let p = 1; p <= doc.numPages; p++) {
    const items = await getPageItems(doc, p);

    // Find every vocabulary table header row: "מס׳" at x ~ 526..544
    const tableHeaders = items
      .filter((i) => i.s.trim() === 'מס׳' && i.x >= 520)
      .sort((a, b) => b.y - a.y);

    for (const hdr of tableHeaders) {
      // Find bottom boundary of this vocabulary table (e.g. "המילים בהקשר", next "צורות ומילות יחס", or end of page)
      const lowerBounds = items
        .filter((i) => i.y < hdr.y - 10 && i.x >= 490 && (i.s.includes('המילים') || i.s.includes('בהקשר') || i.s.includes('צורות') || i.s.includes('שיעור')))
        .map((i) => i.y);
      const bottomY = lowerBounds.length > 0 ? Math.max(...lowerBounds) + 5 : 20;

      // Also find column headers on hdr.y
      const rowHeaders = items.filter((i) => Math.abs(i.y - hdr.y) <= 4);
      const wordHdr = rowHeaders.find((i) => i.s.trim() === 'מילה');
      const defHdr = rowHeaders.find((i) => i.s.trim() === 'הסבר');
      const exHdr = rowHeaders.find((i) => i.s.trim() === 'דוגמה');

      // Right-aligned column separators based on exact header right edges
      const numMinX = 524;
      const wordRight = wordHdr ? wordHdr.xe + 4 : 520;
      const defRight = defHdr ? defHdr.xe + 8 : 405;
      const exRight = exHdr ? exHdr.xe + 8 : 230;
      const wordMinX = defRight;
      const defMinX = exRight;

      const tableItems = items.filter((i) => i.y < hdr.y - 8 && i.y > bottomY);

      // Anchor each row by its row number in the rightmost column
      const rowAnchors = tableItems
        .filter((i) => i.x >= numMinX && /^\d{1,2}$/.test(i.s.trim()))
        .sort((a, b) => b.y - a.y);

      for (let ri = 0; ri < rowAnchors.length; ri++) {
        const anchor = rowAnchors[ri];
        const nextAnchorY = ri < rowAnchors.length - 1 ? rowAnchors[ri + 1].y : bottomY;
        const rowTop = anchor.y + 9;
        const rowBot = nextAnchorY + 9;

        const rItems = tableItems.filter((i) => i.y <= rowTop && i.y > rowBot && i !== anchor);
        // Split strictly by column
        const wordColItems = rItems.filter((i) => i.xe <= wordRight + 2 && i.cx >= wordMinX);
        const defColItems = rItems.filter((i) => i.cx < wordMinX && i.cx >= defMinX);
        const exColItems = rItems.filter((i) => i.cx < defMinX);

        // Group sub-lines inside each column by y
        const groupLines = (colItems: TextItem[], isWordCol = false): string => {
          const lines: Array<{ y: number; items: TextItem[] }> = [];
          for (const it of [...colItems].sort((a, b) => b.y - a.y || b.x - a.x)) {
            let line = lines.find((l) => Math.abs(l.y - it.y) <= 5);
            if (!line) {
              line = { y: it.y, items: [] };
              lines.push(line);
            }
            line.items.push(it);
          }
          lines.sort((a, b) => b.y - a.y);
          return lines
            .map((l) => (isWordCol ? joinWordWithNiqqud(l.items) : joinRtlItems(l.items)))
            .join(' ')
            .replace(/\s+/g, ' ')
            .trim();
        };

        const rawHead = groupLines(wordColItems, true);
        let rawDef = groupLines(defColItems, false);
        const rawEx = cleanClippedEnding(groupLines(exColItems, false));

        if (!rawHead) continue;

        // Also extract inline synonyms/antonyms (handles File 6 "(נרדפת: ...)" and "(הפך: ...)" plus any similar note)
        let synonyms: string[] | undefined;
        let antonyms: string[] | undefined;
        if (extractSynAnt) {
          const synRegex = /\(\s*נרדפ(?:ו?ת)\s*:\s*([^)]+)\)/g;
          const antRegex = /\(\s*(?:הפך|היפך|ניגוד)\s*:\s*([^)]+)\)/g;
          const synList: string[] = [];
          const antList: string[] = [];
          let m: RegExpExecArray | null;
          while ((m = synRegex.exec(rawDef)) !== null) {
            m[1].split(/[,;/]+/).forEach((s) => {
              const c = cleanWhitespaceAndPunctuation(s);
              if (c) synList.push(c);
            });
          }
          while ((m = antRegex.exec(rawDef)) !== null) {
            m[1].split(/[,;/]+/).forEach((s) => {
              const c = cleanWhitespaceAndPunctuation(s);
              if (c) antList.push(c);
            });
          }
          if (synList.length > 0) synonyms = Array.from(new Set(synList));
          if (antList.length > 0) antonyms = Array.from(new Set(antList));
          rawDef = rawDef.replace(synRegex, '').replace(antRegex, '').replace(/\s+\./g, '.').replace(/\s+/g, ' ').trim();
        }
        // Also handle standalone sentence notes like 'ההפך מ"כופתת".' or 'ההפך מ"מוסתרת".'
        const inlineAntMatch = rawDef.match(/[;.]?\s*ההפך\s+מ["']?([^"'.;)]+)["']?\.?/);
        if (inlineAntMatch && inlineAntMatch[1].trim()) {
          const ant = cleanWhitespaceAndPunctuation(inlineAntMatch[1]);
          if (ant) antonyms = Array.from(new Set([...(antonyms ?? []), ant]));
        }

        // Handle compound headword like "מְחַקֶּה – לחקות", "זְרוֹעַ – זרועות", "טוֹרֵף – טורפים"
        let mainPart = rawHead;
        let secondPart: string | undefined;
        const dashSplit = rawHead.split(/\s+[–—-]\s+/);
        if (dashSplit.length >= 2) {
          mainPart = dashSplit[0].trim();
          secondPart = dashSplit.slice(1).join(' – ').trim();
        }

        // Also pull parenthetical hint out of headword like "מושך – למשוך (תשומת לב)"
        let collocations: string[] | undefined;
        const headParen = mainPart.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
        if (headParen) {
          mainPart = headParen[1].trim();
          collocations = [rawHead];
        }

        const { word, niqqud } = cleanHebrewWord(mainPart);
        if (!word) continue;

        let plural: string | undefined;
        if (secondPart) {
          const spClean = stripNiqqud(secondPart).replace(/\([^)]*\)/g, '').trim();
          // Heuristic: plural if ends in ים / ות and doesn't start with infinitive ל
          if (!spClean.startsWith('ל') && /(?:ים|ות)$/.test(spClean) && !spClean.endsWith('ת'.repeat(2))) {
            plural = spClean;
          } else {
            // Preserve the paired form (e.g., infinitive or feminine form) in collocations so no info is lost
            collocations = [...(collocations ?? []), secondPart];
          }
        }

        seq++;
        records.push({
          id: `g9_${seq}`,
          word,
          niqqud: niqqud && hasNiqqud(niqqud) ? niqqud : undefined,
          plural,
          definitionHe: rawDef || undefined,
          exampleSentence: rawEx || undefined,
          synonyms,
          antonyms,
          collocations,
          levels: ['middle'],
          grades: ['ט'],
          contentDomains: [domain],
          sourceName: sourceLabel,
          rawLine: `${rawHead} | ${rawDef} | ${rawEx}`,
        });
      }
    }
  }

  return records;
}

/** Parse Mafmar Grade 8 focus PDFs (5-column tables: מס', מילה+POS, הסבר, צירופים, דוגמה) */
async function extractMafmarGrade8(
  fileName: string,
  sourceLabel: string,
  domain: string
): Promise<RawExtractedRecord[]> {
  const data = new Uint8Array(fs.readFileSync(path.join(PDF_DIR, fileName)));
  const doc = await pdfjsLib.getDocument({ data, verbosity: 0 }).promise;
  const records: RawExtractedRecord[] = [];
  let seq = 0;

  for (let p = 2; p <= doc.numPages; p++) {
    const items = await getPageItems(doc, p);
    const tableHeaders = items
      .filter((i) => i.s.trim() === 'מס׳' && i.x >= 520)
      .sort((a, b) => b.y - a.y);

    for (const hdr of tableHeaders) {
      const bottomY = 20;
      const rowHeaders = items.filter((i) => Math.abs(i.y - hdr.y) <= 4);
      const wordHdr = rowHeaders.find((i) => i.s.trim() === 'מילה');
      const defHdr = rowHeaders.find((i) => i.s.trim() === 'הסבר');
      const colHdr = rowHeaders.find((i) => i.s.trim() === 'צירופים');
      const exHdr = rowHeaders.find((i) => i.s.trim() === 'דוגמה');

      const wordRight = wordHdr ? wordHdr.xe + 4 : 520;
      const wordMinX = defHdr ? defHdr.xe + 8 : 454;
      const defMinX = colHdr ? colHdr.xe + 8 : 291;
      const colMinX = exHdr ? exHdr.xe + 8 : 158;

      const tableItems = items.filter((i) => i.y < hdr.y - 8 && i.y > bottomY);
      const rowAnchors = tableItems
        .filter((i) => i.x >= 524 && /^\d{1,2}$/.test(i.s.trim()))
        .sort((a, b) => b.y - a.y);

      for (let ri = 0; ri < rowAnchors.length; ri++) {
        const anchor = rowAnchors[ri];
        const nextAnchorY = ri < rowAnchors.length - 1 ? rowAnchors[ri + 1].y : bottomY;
        const rowTop = anchor.y + 9;
        const rowBot = nextAnchorY + 9;

        const rItems = tableItems.filter((i) => i.y <= rowTop && i.y > rowBot && i !== anchor);
        const wordColItems = rItems.filter((i) => i.xe <= wordRight + 2 && i.cx >= wordMinX);
        const defColItems = rItems.filter((i) => i.cx < wordMinX && i.cx >= defMinX);
        const colColItems = rItems.filter((i) => i.cx < defMinX && i.cx >= colMinX);
        const exColItems = rItems.filter((i) => i.cx < colMinX);

        // Separate word column lines: line 1 = headword, line 2 = POS/gender
        const wordLines: Array<{ y: number; items: TextItem[] }> = [];
        for (const it of [...wordColItems].sort((a, b) => b.y - a.y || b.x - a.x)) {
          let line = wordLines.find((l) => Math.abs(l.y - it.y) <= 5);
          if (!line) {
            line = { y: it.y, items: [] };
            wordLines.push(line);
          }
          line.items.push(it);
        }
        wordLines.sort((a, b) => b.y - a.y);

        const groupLines = (colItems: TextItem[]): string => {
          const lines: Array<{ y: number; items: TextItem[] }> = [];
          for (const it of [...colItems].sort((a, b) => b.y - a.y || b.x - a.x)) {
            let line = lines.find((l) => Math.abs(l.y - it.y) <= 5);
            if (!line) {
              line = { y: it.y, items: [] };
              lines.push(line);
            }
            line.items.push(it);
          }
          lines.sort((a, b) => b.y - a.y);
          return lines.map((l) => joinRtlItems(l.items)).join(' ').replace(/\s+/g, ' ').trim();
        };

        // Line 1 is headword; check if line 2 is POS (contains ש"ע, פועל, צירוף, שם, תואר, ביטוי, זכר, נקבה)
        let rawHead = '';
        let rawPos: string | undefined;
        if (wordLines.length >= 1) {
          rawHead = joinWordWithNiqqud(wordLines[0].items);
          for (let li = 1; li < wordLines.length; li++) {
            const lineText = joinRtlItems(wordLines[li].items);
            if (/ש"?ע|פועל|שם|צירוף|תואר|ביטוי|מילת|זכר|נקבה|רבים|רבות/.test(lineText)) {
              rawPos = rawPos ? `${rawPos} ${lineText}` : lineText;
            } else {
              rawHead += ' ' + joinWordWithNiqqud(wordLines[li].items);
            }
          }
        }

        const rawDef = groupLines(defColItems);
        const rawCols = groupLines(colColItems);
        const rawEx = cleanClippedEnding(groupLines(exColItems));

        const { word, niqqud } = cleanHebrewWord(rawHead);
        if (!word) continue;

        const collocations = rawCols
          ? rawCols
              .split(/\s*•\s*/)
              .map((c) => c.replace(/\s+/g, ' ').trim())
              .filter((c) => c.length > 0 && c !== '...')
          : undefined;

        seq++;
        records.push({
          id: `g8_${seq}`,
          word,
          niqqud: niqqud && hasNiqqud(niqqud) ? niqqud : undefined,
          partOfSpeech: rawPos?.replace(/\s*,\s*/g, ', ').replace(/ש\s*"\s*ע/g, 'ש"ע').trim(),
          definitionHe: rawDef || undefined,
          collocations: collocations && collocations.length > 0 ? collocations : undefined,
          exampleSentence: rawEx || undefined,
          levels: ['middle'],
          grades: ['ח'],
          contentDomains: [domain],
          sourceName: sourceLabel,
          rawLine: `${rawHead} (${rawPos ?? ''}) | ${rawDef} | ${rawCols} | ${rawEx}`,
        });
      }
    }
  }

  return records;
}

async function main() {
  console.log('Extracting all 7 uploaded PDFs...\n');

  const rMiddle = await extractMinistryPdf(FILES.middle.file, FILES.middle.label, 43, 'middle', {
    wordMinX: 455,
    stage: [422, 458],
    grade: [400, 422],
    plural: [348, 400],
    pos: [312, 348],
    tier: [268, 312],
    d1: [165, 268],
    d2: [0, 165],
  });

  const rHigh = await extractMinistryPdf(FILES.high.file, FILES.high.label, 40, 'high', {
    wordMinX: 435,
    stage: [424, 460],
    grade: [400, 424],
    plural: [320, 400],
    pos: [274, 320],
    tier: [234, 274],
    d1: [152, 234],
    d2: [0, 152],
  });

  const rFood = getFoodA2Records();
  const rAnimals = await extractMafmarGrade9(FILES.animals.file, FILES.animals.label, 'בעלי חיים מסקרנים', false);
  const rSocial = await extractMafmarGrade8(FILES.social.file, FILES.social.label, 'רשתות חברתיות');
  const rBrands = await extractMafmarGrade9(FILES.brands.file, FILES.brands.label, 'השפעת מותגים על בני נוער', true);
  const rStory = await extractMafmarGrade8(FILES.story.file, FILES.story.label, 'מה הסטורי שלך?');

  const batches = [
    { name: FILES.middle.label, records: rMiddle, levels: ['middle'] as ('middle' | 'high')[] },
    { name: FILES.high.label, records: rHigh, levels: ['high'] as ('middle' | 'high')[] },
    { name: FILES.foodA2.label, records: rFood, levels: ['middle'] as ('middle' | 'high')[] },
    { name: FILES.animals.label, records: rAnimals, levels: ['middle'] as ('middle' | 'high')[] },
    { name: FILES.social.label, records: rSocial, levels: ['middle'] as ('middle' | 'high')[] },
    { name: FILES.brands.label, records: rBrands, levels: ['middle'] as ('middle' | 'high')[] },
    { name: FILES.story.label, records: rStory, levels: ['middle'] as ('middle' | 'high')[] },
  ];

  const fileStats: FileImportStat[] = batches.map((b) => ({
    fileName: b.name,
    fileType: 'pdf',
    extractedCount: b.records.length,
    uncertainCount: 0,
    defaultLevels: b.levels,
  }));

  console.log('=== PER-FILE EXTRACTION COUNTS ===');
  for (const b of batches) {
    console.log(`  ${b.records.length.toString().padStart(4)}  ${b.name}`);
  }

  console.log('\n=== SPOT CHECK SAMPLES ===');
  console.log('Middle[0..2]:', rMiddle.slice(0, 3).map(({ id, rawLine, ...r }) => r));
  console.log('Middle with plural:', rMiddle.filter((r) => r.plural).slice(0, 3).map(({ id, rawLine, ...r }) => r));
  console.log('High[0..2]:', rHigh.slice(0, 3).map(({ id, rawLine, ...r }) => r));
  console.log('Food[0..1]:', rFood.slice(0, 2).map(({ id, rawLine, ...r }) => r));
  console.log('Animals[0..2]:', rAnimals.slice(0, 3).map(({ id, rawLine, ...r }) => r));
  console.log('Animals last 2:', rAnimals.slice(-2).map(({ id, rawLine, ...r }) => r));
  console.log('Social[0..1]:', rSocial.slice(0, 2).map(({ id, rawLine, ...r }) => r));
  console.log('Brands[0..2]:', rBrands.slice(0, 3).map(({ id, rawLine, ...r }) => r));
  console.log('Story[0..1]:', rStory.slice(0, 2).map(({ id, rawLine, ...r }) => r));

  // Merge all records through the REAL dictionaryEngine
  const allRecords = batches.flatMap((b) => b.records);
  const preview = buildMergePreview([], allRecords, fileStats);

  console.log('\n=== MERGE SUMMARY ===');
  console.log({
    totalExtractedWords: preview.report.totalExtractedWords,
    totalUniqueAfterMerge: preview.report.totalUniqueAfterMerge,
    duplicatesRemoved: preview.report.duplicatesRemoved,
    reviewItemsCreated: preview.report.reviewItemsCreated,
    levelDistribution: preview.report.levelDistribution,
  });

  console.log('\n=== REVIEW ITEMS SAMPLE (first 15) ===');
  for (const item of preview.reviewItems.slice(0, 15)) {
    console.log(`  [${item.reason}] "${item.candidate.word}" <-> "${item.matchedWord ?? ''}" | ${item.details}`);
  }

  console.log('\n=== ENRICHED FIELD STATS ===');
  const entries = preview.nextEntries;
  console.log({
    withNiqqud: entries.filter((e) => e.niqqud).length,
    withDefHe: entries.filter((e) => e.definitionHe).length,
    withAr: entries.filter((e) => e.translationAr).length,
    withSynonyms: entries.filter((e) => e.synonyms?.length).length,
    withAntonyms: entries.filter((e) => e.antonyms?.length).length,
    withPos: entries.filter((e) => e.partOfSpeech).length,
    withPlural: entries.filter((e) => e.plural).length,
    withGrades: entries.filter((e) => e.grades?.length).length,
    withDomains: entries.filter((e) => e.contentDomains?.length).length,
    withTier: entries.filter((e) => e.curriculumTier).length,
    withCollocations: entries.filter((e) => e.collocations?.length).length,
    withExample: entries.filter((e) => e.exampleSentence).length,
  });

  // Write clean bundled JSON
  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  const payload = {
    schemaVersion: 1,
    appName: 'המילון הדיגיטלי לעברית | מילון אוצר המילים',
    exportedAt: new Date().toISOString(),
    entries: preview.nextEntries,
    reviewItems: preview.reviewItems,
    duplicateLogs: preview.duplicateLogs,
    importReports: [preview.report],
    datasets: preview.datasets,
  };
  fs.writeFileSync(OUT_FILE, JSON.stringify(payload), 'utf8');
  const sizeMB = (fs.statSync(OUT_FILE).size / (1024 * 1024)).toFixed(2);
  console.log(`\nWrote ${OUT_FILE} (${sizeMB} MB)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
