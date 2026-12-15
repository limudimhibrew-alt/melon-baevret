import * as XLSX from 'xlsx';
import mammoth from 'mammoth';
import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { EducationLevel, FileImportStat, RawExtractedRecord } from '../types/dictionary';
import {
  cleanHebrewWord,
  cleanWhitespaceAndPunctuation,
  containsArabic,
  containsHebrew,
  detectEducationLevels,
  hasNiqqud,
  looksLikeReversedVisualHebrew,
  normalizePartOfSpeech,
  parseSynonymsList,
  reverseHebrewSegments,
} from './hebrewUtils';

// Configure pdf.js worker cleanly for Vite
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

function uid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

type ColumnRole =
  | 'word'
  | 'niqqud'
  | 'definitionHe'
  | 'translationAr'
  | 'synonyms'
  | 'partOfSpeech'
  | 'exampleSentence'
  | 'level';

const HEADER_MATCHERS: Array<{ role: ColumnRole; patterns: RegExp[] }> = [
  {
    role: 'niqqud',
    patterns: [/ניקוד/, /מנוקד/, /כתיב\s*מנוקד/, /vocaliz/i, /niqqud/i],
  },
  {
    role: 'word',
    patterns: [
      /^מילה$/,
      /המילה/,
      /מילת?\s*מפתח/,
      /ערך/,
      /מושג/,
      /ביטוי/,
      /אוצר\s*מילים/,
      /^word$/i,
      /^term$/i,
      /hebrew/i,
      /עברית/,
    ],
  },
  {
    role: 'translationAr',
    patterns: [
      /ערבית/,
      /תרגום\s*ל?ערבית/,
      /في\s*العربية/,
      /عربي/,
      /arabic/i,
      /المعنى/,
      /تفسير/,
      /ترجمة/,
    ],
  },
  {
    role: 'definitionHe',
    patterns: [
      /פירוש/,
      /הגדרה/,
      /משמעות/,
      /הסבר/,
      /ביאור/,
      /תרגום\s*ל?עברית/,
      /definition/i,
      /meaning/i,
    ],
  },
  {
    role: 'synonyms',
    patterns: [/נרדפ/, /מילים\s*נרדפות/, /מילה\s*נרדפת/, /synonym/i, /דומה/],
  },
  {
    role: 'partOfSpeech',
    patterns: [/חלק\s*ה?דיבור/, /חלקי\s*דיבר/, /סוג\s*ה?מילה/, /קטגוריה/, /גזרה/, /pos/i, /part\s*of\s*speech/i],
  },
  {
    role: 'exampleSentence',
    patterns: [/דוגמ/, /משפט/, /הקשר/, /שימוש/, /example/i, /sentence/i],
  },
  {
    role: 'level',
    patterns: [/רמ[הת]/, /חטיב/, /שכב[הת]/, /כית[הת]/, /שלב/, /level/i, /grade/i],
  },
];

function classifyHeader(headerCell: string): ColumnRole | null {
  const clean = cleanWhitespaceAndPunctuation(headerCell);
  if (!clean) return null;

  // Guard against confusing "פירוש בערבית" with Hebrew definition
  if (/ערבית|عربي|ترجمة|arabic/i.test(clean)) {
    return 'translationAr';
  }
  if (/מנוקד|ניקוד/.test(clean)) {
    return 'niqqud';
  }

  for (const matcher of HEADER_MATCHERS) {
    if (matcher.patterns.some((re) => re.test(clean))) {
      return matcher.role;
    }
  }
  return null;
}

/** Detect if a row looks like a header row and return column mapping */
function detectHeaderMapping(rows: string[][]): {
  headerIndex: number;
  mapping: Map<number, ColumnRole>;
} | null {
  const maxScan = Math.min(rows.length, 6);
  let bestScore = 0;
  let bestResult: { headerIndex: number; mapping: Map<number, ColumnRole> } | null = null;

  for (let i = 0; i < maxScan; i++) {
    const row = rows[i];
    if (!row || row.length === 0) continue;
    const mapping = new Map<number, ColumnRole>();
    const usedRoles = new Set<ColumnRole>();

    for (let col = 0; col < row.length; col++) {
      const cell = String(row[col] ?? '').trim();
      if (!cell || cell.length > 40) continue;
      const role = classifyHeader(cell);
      if (role && !usedRoles.has(role)) {
        mapping.set(col, role);
        usedRoles.add(role);
      }
    }

    const score = mapping.size + (usedRoles.has('word') ? 1 : 0);
    if (score >= 2 && score > bestScore) {
      bestScore = score;
      bestResult = { headerIndex: i, mapping };
    }
  }

  return bestResult;
}

/** Fallback column mapping when a spreadsheet/table has no recognizable header row */
function inferRowWithoutHeader(
  row: string[],
  defaultLevels: EducationLevel[],
  sourceName: string
): RawExtractedRecord | null {
  const nonEmpty = row.map((c) => cleanWhitespaceAndPunctuation(String(c ?? ''))).filter(Boolean);
  if (nonEmpty.length === 0) return null;

  // Skip pure numbers or title-only rows
  if (nonEmpty.length === 1 && !containsHebrew(nonEmpty[0])) return null;

  let word = '';
  let niqqud: string | undefined;
  let definitionHe: string | undefined;
  let translationAr: string | undefined;
  let exampleSentence: string | undefined;
  let partOfSpeech: string | undefined;
  let detectedLevels: EducationLevel[] = [];

  for (const cell of nonEmpty) {
    // Pure level indicator
    const lvl = detectEducationLevels(cell);
    if (lvl.length > 0 && cell.length <= 22 && /חט|ביניים|עליונה|תיכון|שכבה|כיתה/.test(cell)) {
      detectedLevels = Array.from(new Set([...detectedLevels, ...lvl]));
      continue;
    }

    if (containsArabic(cell) && !translationAr) {
      translationAr = cell;
      continue;
    }

    if (containsHebrew(cell)) {
      const posCheck = normalizePartOfSpeech(cell);
      const isShortPos =
        posCheck &&
        /^(שם עצם|פועל|שם תואר|תואר הפועל|מילת קישור|מילת יחס|מילת קריאה|ניב \/ ביטוי|צירוף לשוני)/.test(
          posCheck
        ) &&
        cell.length <= 16;

      if (isShortPos && !partOfSpeech && word) {
        partOfSpeech = posCheck;
      } else if (!word && cell.split(/\s+/).length <= 4 && cell.length <= 36) {
        const cleaned = cleanHebrewWord(cell);
        word = cleaned.word;
        if (cleaned.niqqud) niqqud = cleaned.niqqud;
      } else if (!definitionHe) {
        definitionHe = cell;
      } else if (!exampleSentence) {
        exampleSentence = cell;
      }
    }
  }

  if (!word) return null;

  // Flag if the row had only a single Hebrew column and no extra metadata
  const isSingleBareWord = nonEmpty.length === 1;
  return {
    id: uid('raw'),
    word,
    niqqud,
    definitionHe,
    translationAr,
    partOfSpeech,
    exampleSentence,
    levels: detectedLevels.length > 0 ? detectedLevels : defaultLevels,
    sourceName,
    rawLine: nonEmpty.join(' | '),
    isUncertain: isSingleBareWord && word.split(/\s+/).length > 3,
    warning: isSingleBareWord && word.split(/\s+/).length > 3 ? 'שורה ללא עמודות מופרדות' : undefined,
  };
}

/** Convert a 2D array of rows into RawExtractedRecord[] */
function rowsToRecords(
  rows: string[][],
  defaultLevels: EducationLevel[],
  sourceName: string
): RawExtractedRecord[] {
  const cleanedRows = rows
    .map((r) => r.map((c) => String(c ?? '').trim()))
    .filter((r) => r.some((c) => c.length > 0));

  if (cleanedRows.length === 0) return [];

  const headerInfo = detectHeaderMapping(cleanedRows);
  const records: RawExtractedRecord[] = [];

  if (headerInfo) {
    const { headerIndex, mapping } = headerInfo;
    for (let i = headerIndex + 1; i < cleanedRows.length; i++) {
      const row = cleanedRows[i];
      if (row.every((c) => !c.trim())) continue;

      let rawWord = '';
      let rawNiqqud = '';
      let definitionHe = '';
      let translationAr = '';
      let rawSynonyms = '';
      let partOfSpeech = '';
      let exampleSentence = '';
      let levelText = '';

      mapping.forEach((role, colIdx) => {
        const val = String(row[colIdx] ?? '').trim();
        if (!val) return;
        switch (role) {
          case 'word':
            rawWord = val;
            break;
          case 'niqqud':
            rawNiqqud = val;
            break;
          case 'definitionHe':
            definitionHe = definitionHe ? `${definitionHe}; ${val}` : val;
            break;
          case 'translationAr':
            translationAr = translationAr ? `${translationAr}، ${val}` : val;
            break;
          case 'synonyms':
            rawSynonyms = rawSynonyms ? `${rawSynonyms}, ${val}` : val;
            break;
          case 'partOfSpeech':
            partOfSpeech = val;
            break;
          case 'exampleSentence':
            exampleSentence = val;
            break;
          case 'level':
            levelText = val;
            break;
        }
      });

      // Fallback if word column was empty but niqqud column exists
      if (!rawWord && rawNiqqud) {
        rawWord = rawNiqqud;
      }

      if (!rawWord) {
        // Might be a stray row lacking the word column
        const fallback = inferRowWithoutHeader(row, defaultLevels, sourceName);
        if (fallback) {
          records.push(fallback);
        }
        continue;
      }

      const { word, niqqud } = cleanHebrewWord(rawWord);
      const finalNiqqud =
        rawNiqqud && hasNiqqud(rawNiqqud)
          ? cleanWhitespaceAndPunctuation(rawNiqqud)
          : niqqud;

      const rowLevels = levelText ? detectEducationLevels(levelText) : [];
      const effectiveLevels = rowLevels.length > 0 ? rowLevels : defaultLevels;

      // Guard against repeating the header row inside merged spreadsheets
      if (classifyHeader(word) === 'word' && !definitionHe && !translationAr) {
        continue;
      }

      records.push({
        id: uid('raw'),
        word,
        niqqud: finalNiqqud,
        definitionHe: cleanWhitespaceAndPunctuation(definitionHe) || undefined,
        translationAr: cleanWhitespaceAndPunctuation(translationAr) || undefined,
        synonyms: parseSynonymsList(rawSynonyms),
        partOfSpeech: normalizePartOfSpeech(partOfSpeech),
        exampleSentence: cleanWhitespaceAndPunctuation(exampleSentence) || undefined,
        levels: effectiveLevels,
        sourceName,
        rawLine: row.filter(Boolean).join(' | '),
      });
    }
    return records;
  }

  // No header detected -> infer structure row-by-row
  for (const row of cleanedRows) {
    const rec = inferRowWithoutHeader(row, defaultLevels, sourceName);
    if (rec) records.push(rec);
  }
  return records;
}

/**
 * Parse free-form text lines extracted from Word paragraphs or PDF pages.
 * Handles formats like:
 * - "מילה - פירוש בעברית"
 * - "מילה: פירוש (ש"ע) | ערבית"
 * - "מילה\tפירוש\tערבית"
 * - "1. מילה – פירוש"
 */
function parseTextLinesToRecords(
  lines: string[],
  defaultLevels: EducationLevel[],
  sourceName: string
): RawExtractedRecord[] {
  const records: RawExtractedRecord[] = [];
  const tableLikeRows: string[][] = [];

  for (const rawLine of lines) {
    const line = rawLine.replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '').trim();
    if (!line || line.length < 2) continue;

    // Skip obvious decorative headings/page numbers
    if (/^(עמוד|דף)\s*\d+$/.test(line) || /^\d+\s*(\/\s*\d+)?$/.test(line)) continue;

    // Check if the line looks tab-separated or pipe-separated (table copy/paste)
    if (line.includes('\t') || line.includes('|')) {
      const sep = line.includes('\t') ? '\t' : '|';
      const parts = line.split(sep).map((p) => p.trim()).filter(Boolean);
      if (parts.length >= 2) {
        tableLikeRows.push(parts);
        continue;
      }
    }

    // Remove leading numbering like "1. " or "• "
    const stripped = line.replace(/^(\d+[.)\-]\s*|[•·▪◦\-–—*]\s*)/, '').trim();
    if (!containsHebrew(stripped) && !containsArabic(stripped)) continue;

    // Try splitting by strong delimiter: " - ", " – ", " — ", ": ", "="
    const delimMatch = stripped.match(/^([^:\-–—=]+?)\s*(?:[:=]|\s+[-–—]\s+)\s*(.+)$/);
    if (delimMatch) {
      const leftRaw = delimMatch[1].trim();
      const rightRaw = delimMatch[2].trim();

      const { word, niqqud } = cleanHebrewWord(leftRaw);
      if (!word || !containsHebrew(word)) continue;

      // Avoid matching long full sentences that happen to contain a hyphen
      if (word.split(/\s+/).length > 5 || word.length > 40) {
        records.push({
          id: uid('raw'),
          word,
          niqqud,
          definitionHe: rightRaw,
          levels: defaultLevels,
          sourceName,
          rawLine: line,
          isUncertain: true,
          warning: 'נראה כמו משפט שלם או כותרת ולא מילת ערך בודדת',
        });
        continue;
      }

      // Extract optional parenthetical POS like (שם עצם), (פועל), (ש"ע)
      let partOfSpeech: string | undefined;
      let rest = rightRaw;
      const posMatch = rest.match(/\(([^)]{2,20})\)/);
      if (posMatch) {
        const candidatePos = normalizePartOfSpeech(posMatch[1]);
        if (
          candidatePos &&
          /^(שם עצם|פועל|שם תואר|תואר הפועל|מילת קישור|מילת יחס|מילת קריאה|ניב \/ ביטוי|צירוף לשוני)/.test(
            candidatePos
          )
        ) {
          partOfSpeech = candidatePos;
          rest = rest.replace(posMatch[0], ' ').replace(/\s+/g, ' ').trim();
        }
      }

      // Split Arabic translation from Hebrew definition if both appear
      let definitionHe: string | undefined;
      let translationAr: string | undefined;
      let synonyms: string[] = [];

      if (containsArabic(rest)) {
        const segments = rest.split(/[,;/|•]+/).map((s) => s.trim()).filter(Boolean);
        const arSegs = segments.filter((s) => containsArabic(s));
        const heSegs = segments.filter((s) => !containsArabic(s) && containsHebrew(s));
        if (arSegs.length > 0) translationAr = arSegs.join('، ');
        if (heSegs.length > 0) definitionHe = heSegs.join('; ');
      } else {
        // Check for inline "נרדפות: ..."
        const synMatch = rest.match(/(?:מילים\s*נרדפות|נרדפות|נרדפת)\s*[:\-]\s*(.+)$/);
        if (synMatch) {
          synonyms = parseSynonymsList(synMatch[1]);
          rest = rest.replace(synMatch[0], '').trim();
        }
        definitionHe = cleanWhitespaceAndPunctuation(rest) || undefined;
      }

      records.push({
        id: uid('raw'),
        word,
        niqqud,
        definitionHe,
        translationAr,
        synonyms: synonyms.length > 0 ? synonyms : undefined,
        partOfSpeech,
        levels: defaultLevels,
        sourceName,
        rawLine: line,
      });
    } else if (stripped.split(/\s+/).length <= 3 && containsHebrew(stripped)) {
      // Standalone Hebrew word list item (no definition — do NOT invent one!)
      const { word, niqqud } = cleanHebrewWord(stripped);
      if (word && word.length >= 2) {
        records.push({
          id: uid('raw'),
          word,
          niqqud,
          levels: defaultLevels,
          sourceName,
          rawLine: line,
          isUncertain: false,
        });
      }
    }
  }

  if (tableLikeRows.length > 0) {
    records.push(...rowsToRecords(tableLikeRows, defaultLevels, sourceName));
  }

  return records;
}

/** Parse XLSX, XLS, or CSV file using SheetJS */
async function parseSpreadsheet(
  file: File,
  defaultLevels: EducationLevel[]
): Promise<RawExtractedRecord[]> {
  const buffer = await file.arrayBuffer();
  // Read CSV as UTF-8 text first so Hebrew/Arabic characters never garble
  const isCsv = file.name.toLowerCase().endsWith('.csv');
  const workbook = isCsv
    ? XLSX.read(new TextDecoder('utf-8').decode(buffer), { type: 'string' })
    : XLSX.read(buffer, { type: 'array' });

  const allRecords: RawExtractedRecord[] = [];
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: '',
      blankrows: false,
    });
    const stringRows = rows.map((r) => (Array.isArray(r) ? r.map((c) => String(c ?? '')) : []));
    // Allow sheet name to refine default education level (e.g. tab "חטב" vs "חטע")
    const sheetLevels = detectEducationLevels(sheetName);
    const effectiveLevels = sheetLevels.length > 0 ? sheetLevels : defaultLevels;
    const sheetRecords = rowsToRecords(stringRows, effectiveLevels, file.name);
    allRecords.push(...sheetRecords);
  }
  return allRecords;
}

/** Parse Word (.docx) using Mammoth: extracts both HTML tables and free-text paragraphs */
async function parseDocx(
  file: File,
  defaultLevels: EducationLevel[]
): Promise<RawExtractedRecord[]> {
  const buffer = await file.arrayBuffer();
  const htmlResult = await mammoth.convertToHtml({ arrayBuffer: buffer });
  const parser = new DOMParser();
  const doc = parser.parseFromString(htmlResult.value, 'text/html');

  const records: RawExtractedRecord[] = [];

  // 1. Parse all tables cleanly
  const tables = Array.from(doc.querySelectorAll('table'));
  for (const table of tables) {
    const rows: string[][] = [];
    const trs = Array.from(table.querySelectorAll('tr'));
    for (const tr of trs) {
      const cells = Array.from(tr.querySelectorAll('th, td')).map((cell) =>
        (cell.textContent ?? '').replace(/\s+/g, ' ').trim()
      );
      if (cells.some(Boolean)) rows.push(cells);
    }
    if (rows.length > 0) {
      records.push(...rowsToRecords(rows, defaultLevels, file.name));
    }
  }

  // 2. Parse non-table paragraphs / list items
  const paragraphLines: string[] = [];
  const nonTableNodes = Array.from(doc.querySelectorAll('body > p, body > ul > li, body > ol > li'));
  for (const node of nonTableNodes) {
    const text = (node.textContent ?? '').trim();
    if (text) paragraphLines.push(text);
  }

  if (paragraphLines.length > 0) {
    records.push(...parseTextLinesToRecords(paragraphLines, defaultLevels, file.name));
  }

  // Fallback to raw text if HTML returned empty
  if (records.length === 0) {
    const rawResult = await mammoth.extractRawText({ arrayBuffer: buffer });
    const lines = rawResult.value.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    records.push(...parseTextLinesToRecords(lines, defaultLevels, file.name));
  }

  return records;
}

/**
 * Parse PDF using pdfjs-dist:
 * Groups text items into horizontal lines using Y coordinates, sorts each line right-to-left
 * for Hebrew reading order, and detects/fixes reversed visual Hebrew when present.
 */
async function parsePdf(
  file: File,
  defaultLevels: EducationLevel[]
): Promise<RawExtractedRecord[]> {
  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;
  const allLines: string[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const textContent = await page.getTextContent();

    interface PositionedText {
      str: string;
      x: number;
      y: number;
    }

    const items: PositionedText[] = [];
    for (const item of textContent.items) {
      if ('str' in item && item.str.trim()) {
        const transform = item.transform as number[];
        items.push({
          str: item.str,
          x: transform[4] ?? 0,
          y: Math.round((transform[5] ?? 0) / 4) * 4, // bucket lines within ~4px tolerance
        });
      }
    }

    // Group by Y coordinate (top to bottom)
    const linesMap = new Map<number, PositionedText[]>();
    for (const item of items) {
      const bucket = linesMap.get(item.y) ?? [];
      bucket.push(item);
      linesMap.set(item.y, bucket);
    }

    const sortedYs = Array.from(linesMap.keys()).sort((a, b) => b - a);
    for (const y of sortedYs) {
      const lineItems = linesMap.get(y)!;
      // Sort right-to-left for Hebrew PDFs (higher X first)
      lineItems.sort((a, b) => b.x - a.x);

      // Join items while detecting large horizontal gaps as column separators (" | ")
      let lineText = '';
      for (let i = 0; i < lineItems.length; i++) {
        const curr = lineItems[i];
        if (i > 0) {
          const prev = lineItems[i - 1];
          const gap = Math.abs(prev.x - curr.x);
          if (gap > 95 && lineItems.length >= 2) {
            lineText += ' | ';
          } else {
            lineText += ' ';
          }
        }
        lineText += curr.str.trim();
      }

      const cleanedLine = lineText.replace(/\s+/g, ' ').trim();
      if (!cleanedLine) continue;

      // Correct legacy visual-order Hebrew if detected
      const finalLine = looksLikeReversedVisualHebrew(cleanedLine)
        ? reverseHebrewSegments(cleanedLine)
        : cleanedLine;

      allLines.push(finalLine);
    }
  }

  const parsed = parseTextLinesToRecords(allLines, defaultLevels, file.name);
  // PDF extraction carries slightly higher ambiguity than structured Excel — flag bare words with warning if no definition
  return parsed.map((rec) => {
    if (!rec.definitionHe && !rec.translationAr && !rec.isUncertain && rec.rawLine) {
      return {
        ...rec,
        warning: rec.warning ?? 'חולץ מקובץ PDF — מומלץ לאמת שדות',
      };
    }
    return rec;
  });
}

export function detectFileType(
  fileName: string
): 'xlsx' | 'xls' | 'csv' | 'docx' | 'pdf' | 'unknown' {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.xlsx')) return 'xlsx';
  if (lower.endsWith('.xls')) return 'xls';
  if (lower.endsWith('.csv')) return 'csv';
  if (lower.endsWith('.docx')) return 'docx';
  if (lower.endsWith('.pdf')) return 'pdf';
  return 'unknown';
}

export interface ParsedFileBundle {
  records: RawExtractedRecord[];
  stat: FileImportStat;
}

/** Parse a single uploaded file cleanly with full error handling */
export async function parseUploadedFile(
  file: File,
  overrideLevels?: EducationLevel[]
): Promise<ParsedFileBundle> {
  const fileType = detectFileType(file.name);
  const autoLevels = detectEducationLevels(file.name);
  const effectiveDefaultLevels =
    overrideLevels && overrideLevels.length > 0 ? overrideLevels : autoLevels;

  try {
    let records: RawExtractedRecord[] = [];
    if (fileType === 'xlsx' || fileType === 'xls' || fileType === 'csv') {
      records = await parseSpreadsheet(file, effectiveDefaultLevels);
    } else if (fileType === 'docx') {
      records = await parseDocx(file, effectiveDefaultLevels);
    } else if (fileType === 'pdf') {
      records = await parsePdf(file, effectiveDefaultLevels);
    } else {
      return {
        records: [],
        stat: {
          fileName: file.name,
          fileType: 'unknown',
          extractedCount: 0,
          uncertainCount: 0,
          defaultLevels: effectiveDefaultLevels,
          error: 'פורמט קובץ אינו נתמך. ניתן להעלות XLSX, XLS, CSV, DOCX או PDF בלבד.',
        },
      };
    }

    const uncertainCount = records.filter((r) => r.isUncertain || !containsHebrew(r.word)).length;

    return {
      records,
      stat: {
        fileName: file.name,
        fileType,
        extractedCount: records.length,
        uncertainCount,
        defaultLevels: effectiveDefaultLevels,
      },
    };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'שגיאה לא צפויה בקריאת הקובץ';
    return {
      records: [],
      stat: {
        fileName: file.name,
        fileType,
        extractedCount: 0,
        uncertainCount: 0,
        defaultLevels: effectiveDefaultLevels,
        error: `לא ניתן לעבד את הקובץ: ${message}`,
      },
    };
  }
}
