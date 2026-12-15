/**
 * Core extensible data schema for the Hebrew Digital Dictionary.
 * Designed so new fields, languages, or remote storage adapters can be added cleanly.
 */

export type EducationLevel = 'middle' | 'high';

export type EducationLevelDisplay = string;

export const HEBREW_ALPHABET = [
  'א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט', 'י',
  'כ', 'ל', 'מ', 'נ', 'ס', 'ע', 'פ', 'צ', 'ק', 'ר', 'ש', 'ת',
] as const;

export type HebrewLetter = (typeof HEBREW_ALPHABET)[number];

export interface DictionaryEntry {
  /** Stable unique identifier */
  id: string;
  /** Primary clean Hebrew word (without niqqud, trimmed, punctuation cleaned) */
  word: string;
  /** Canonical normalized key used for deduplication and sorting (no niqqud, final letters normalized) */
  normalizedKey: string;
  /** First base Hebrew letter for alphabet bar indexing (א–ת) */
  firstLetter: HebrewLetter | '#';
  /** Vocalized form with niqqud, if present in source */
  niqqud?: string;
  /** Hebrew definition(s); merged from sources when complementary */
  definitionHe?: string;
  /** Additional distinct Hebrew definitions merged from multiple sources */
  additionalDefinitionsHe?: string[];
  /** Arabic translation(s) */
  translationAr?: string;
  /** Synonyms list */
  synonyms?: string[];
  /** Part of speech (e.g. שם עצם, פועל, שם תואר) */
  partOfSpeech?: string;
  /** Plural form (רבים), if present in source */
  plural?: string;
  /** Grade levels (e.g. ז, ח, ט, י, יא, יב) */
  grades?: string[];
  /** Content / thematic domains (עולם תוכן) */
  contentDomains?: string[];
  /** Curriculum tier (ליבה / מורחב / ליבה ומורחב) */
  curriculumTier?: string;
  /** Common collocations (צירופים), if present in source */
  collocations?: string[];
  /** Antonyms (הפכים), if present in source */
  antonyms?: string[];
  /** Example sentence(s) */
  exampleSentence?: string;
  /** Additional distinct example sentences */
  additionalExamples?: string[];
  /** Education levels where this word appears (preserves both if found in both) */
  levels: EducationLevel[];
  /** Source dataset names where this entry originated */
  sources: string[];
  /** Optional custom metadata for future extensibility (root, binyan, audio URL, notes, etc.) */
  notes?: string;
  /** Creation & update timestamps (ISO strings) */
  createdAt: string;
  updatedAt: string;
}

/** Raw extracted record from an uploaded file before deduplication & merging */
export interface RawExtractedRecord {
  id: string;
  word: string;
  niqqud?: string;
  definitionHe?: string;
  translationAr?: string;
  synonyms?: string[];
  partOfSpeech?: string;
  plural?: string;
  grades?: string[];
  contentDomains?: string[];
  curriculumTier?: string;
  collocations?: string[];
  antonyms?: string[];
  exampleSentence?: string;
  levels: EducationLevel[];
  sourceName: string;
  /** Optional parser warning (e.g. OCR/PDF ambiguity or missing word certainty) */
  warning?: string;
  /** Original raw row/line text for manual review transparency */
  rawLine?: string;
  /** Whether the parser is unsure about this record */
  isUncertain?: boolean;
}

export type ReviewReason =
  | 'spelling_variation'
  | 'uncertain_extraction'
  | 'conflicting_pos'
  | 'non_standard_word'
  | 'suspicious_length';

export interface ReviewItem {
  id: string;
  reason: ReviewReason;
  reasonLabel: string;
  /** The incoming record awaiting human decision */
  candidate: RawExtractedRecord;
  /** Existing entry ID if this is a potential spelling variation / near-duplicate */
  matchedEntryId?: string;
  /** Snapshot of the matched word for easy comparison */
  matchedWord?: string;
  /** Explanation of why the system flagged it */
  details: string;
  status: 'pending' | 'merged' | 'kept_separate' | 'dismissed';
  createdAt: string;
}

export interface DuplicateLogItem {
  id: string;
  word: string;
  matchedWithWord: string;
  sourceName: string;
  mergedFields: string[];
  addedLevels: EducationLevel[];
  timestamp: string;
  reportId: string;
}

export interface FileImportStat {
  fileName: string;
  fileType: 'xlsx' | 'xls' | 'csv' | 'docx' | 'pdf' | 'unknown';
  extractedCount: number;
  uncertainCount: number;
  defaultLevels: EducationLevel[];
  error?: string;
}

export interface ImportReport {
  id: string;
  createdAt: string;
  fileStats: FileImportStat[];
  filesCount: number;
  totalExtractedWords: number;
  newUniqueEntriesAdded: number;
  existingEntriesEnriched: number;
  totalUniqueAfterMerge: number;
  duplicatesRemoved: number;
  reviewItemsCreated: number;
  levelDistribution: {
    middleOnly: number;
    highOnly: number;
    both: number;
    unspecified: number;
  };
  letterDistribution: Record<string, number>;
}

export interface SourceDataset {
  id: string;
  name: string;
  fileType: string;
  wordCount: number;
  levels: EducationLevel[];
  importedAt: string;
}

export interface MergePreview {
  /** Candidate next entries array (not yet persisted!) */
  nextEntries: DictionaryEntry[];
  /** Newly created entries in this batch */
  addedEntries: DictionaryEntry[];
  /** Existing entries that received merged data or new levels */
  updatedEntries: Array<{
    before: DictionaryEntry;
    after: DictionaryEntry;
    mergedFields: string[];
  }>;
  /** Duplicate merge log records generated by this batch */
  duplicateLogs: DuplicateLogItem[];
  /** Items needing manual review */
  reviewItems: ReviewItem[];
  /** Summary report computed for this batch */
  report: ImportReport;
  /** Dataset metadata rows to record */
  datasets: SourceDataset[];
}

export interface DictionaryBackupPayload {
  schemaVersion: 1;
  appName: string;
  exportedAt: string;
  entries: DictionaryEntry[];
  reviewItems: ReviewItem[];
  duplicateLogs: DuplicateLogItem[];
  importReports: ImportReport[];
  datasets: SourceDataset[];
}

export interface SearchFilters {
  query: string;
  letter: HebrewLetter | 'all';
  level: 'all' | 'middle' | 'high' | 'both';
  source: string | 'all';
  partOfSpeech: string | 'all';
  sortBy: 'alpha' | 'alpha_desc' | 'updated';
}
