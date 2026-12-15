import {
  DictionaryEntry,
  DuplicateLogItem,
  EducationLevel,
  FileImportStat,
  HEBREW_ALPHABET,
  ImportReport,
  MergePreview,
  RawExtractedRecord,
  ReviewItem,
  SearchFilters,
  SourceDataset,
} from '../types/dictionary';
import {
  cleanHebrewWord,
  cleanWhitespaceAndPunctuation,
  compareHebrewWords,
  containsHebrew,
  detectSpellingVariation,
  getFirstHebrewLetter,
  getHebrewSearchStems,
  hasNiqqud,
  normalizeArabicForSearch,
  normalizePartOfSpeech,
  parseSynonymsList,
  toCanonicalKey,
  toFlexibleHebrewKey,
  toKtivSkeleton,
  toLoanwordFlexKey,
  toSearchKey,
} from './hebrewUtils';

function uid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/** Merge two arrays of strings preserving unique order (case/niqqud-aware for Hebrew) */
function mergeUniqueStrings(base: string[] = [], incoming: string[] = []): string[] {
  const result = [...base];
  const seen = new Set(base.map((s) => toSearchKey(s) || s.trim().toLowerCase()));
  for (const raw of incoming) {
    const cleaned = cleanWhitespaceAndPunctuation(raw);
    if (!cleaned) continue;
    const key = toSearchKey(cleaned) || cleaned.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(cleaned);
    }
  }
  return result;
}

/** Merge two arrays of source names */
function mergeSources(base: string[], incoming: string[]): string[] {
  const set = new Set<string>(base.map((s) => s.trim()).filter(Boolean));
  for (const src of incoming) {
    const clean = src.trim();
    if (clean) set.add(clean);
  }
  return Array.from(set);
}

/** Merge two education level arrays (preserving middle and high when present) */
export function mergeLevels(
  base: EducationLevel[],
  incoming: EducationLevel[]
): EducationLevel[] {
  const set = new Set<EducationLevel>([...base, ...incoming]);
  const ordered: EducationLevel[] = [];
  if (set.has('middle')) ordered.push('middle');
  if (set.has('high')) ordered.push('high');
  return ordered;
}

const GRADE_ORDER = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט', 'י', 'יא', 'יב'];

function mergeGrades(base: string[] = [], incoming: string[] = []): string[] {
  const set = new Set<string>();
  for (const raw of [...base, ...incoming]) {
    const clean = raw.replace(/['׳"״]/g, '').trim();
    if (clean) set.add(clean);
  }
  return Array.from(set).sort((a, b) => {
    const ia = GRADE_ORDER.indexOf(a);
    const ib = GRADE_ORDER.indexOf(b);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.localeCompare(b, 'he');
  });
}

function mergeCurriculumTier(existing?: string, incoming?: string): string | undefined {
  const a = cleanWhitespaceAndPunctuation(existing ?? '');
  const b = cleanWhitespaceAndPunctuation(incoming ?? '');
  if (!a) return b || undefined;
  if (!b) return a;
  if (a === b) return a;
  const hasCore = a.includes('ליבה') || b.includes('ליבה');
  const hasExt = a.includes('מורחב') || b.includes('מורחב');
  if (hasCore && hasExt) return 'ליבה ומורחב';
  return a;
}

/** Merge an incoming RawExtractedRecord into an existing DictionaryEntry WITHOUT inventing data */
export function mergeRecordIntoEntry(
  existing: DictionaryEntry,
  incoming: RawExtractedRecord
): { updated: DictionaryEntry; mergedFields: string[]; addedLevels: EducationLevel[] } {
  const mergedFields: string[] = [];
  const next: DictionaryEntry = {
    ...existing,
    levels: [...existing.levels],
    sources: [...existing.sources],
    synonyms: existing.synonyms ? [...existing.synonyms] : undefined,
    grades: existing.grades ? [...existing.grades] : undefined,
    contentDomains: existing.contentDomains ? [...existing.contentDomains] : undefined,
    collocations: existing.collocations ? [...existing.collocations] : undefined,
    antonyms: existing.antonyms ? [...existing.antonyms] : undefined,
    additionalDefinitionsHe: existing.additionalDefinitionsHe
      ? [...existing.additionalDefinitionsHe]
      : undefined,
    additionalExamples: existing.additionalExamples
      ? [...existing.additionalExamples]
      : undefined,
  };

  // Niqqud: prefer vocalized form if existing lacks it
  const incomingNiqqud =
    incoming.niqqud && hasNiqqud(incoming.niqqud) ? incoming.niqqud.trim() : undefined;
  if (!next.niqqud && incomingNiqqud) {
    next.niqqud = incomingNiqqud;
    mergedFields.push('ניקוד');
  }

  // Hebrew Definition
  const incomingDef = cleanWhitespaceAndPunctuation(incoming.definitionHe ?? '');
  if (incomingDef) {
    if (!next.definitionHe) {
      next.definitionHe = incomingDef;
      mergedFields.push('פירוש בעברית');
    } else {
      const existingDefKey = toSearchKey(next.definitionHe);
      const incDefKey = toSearchKey(incomingDef);
      const existingExtras = (next.additionalDefinitionsHe ?? []).map(toSearchKey);
      if (
        incDefKey !== existingDefKey &&
        !existingDefKey.includes(incDefKey) &&
        !existingExtras.includes(incDefKey)
      ) {
        if (incDefKey.includes(existingDefKey) && incomingDef.length > next.definitionHe.length) {
          next.definitionHe = incomingDef;
          mergedFields.push('הרחבת פירוש בעברית');
        } else {
          next.additionalDefinitionsHe = [...(next.additionalDefinitionsHe ?? []), incomingDef];
          mergedFields.push('פירוש נוסף בעברית');
        }
      }
    }
  }

  // Arabic translation
  const incomingAr = cleanWhitespaceAndPunctuation(incoming.translationAr ?? '');
  if (incomingAr) {
    if (!next.translationAr) {
      next.translationAr = incomingAr;
      mergedFields.push('תרגום לערבית');
    } else {
      const existingParts = next.translationAr
        .split(/[,;/؛،]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const incomingParts = incomingAr
        .split(/[,;/؛،]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const existingSet = new Set(existingParts.map((s) => s.replace(/\s+/g, '')));
      const newlyAdded = incomingParts.filter((s) => !existingSet.has(s.replace(/\s+/g, '')));
      if (newlyAdded.length > 0) {
        next.translationAr = [...existingParts, ...newlyAdded].join('، ');
        mergedFields.push('תרגום נוסף לערבית');
      }
    }
  }

  // Synonyms
  if (incoming.synonyms && incoming.synonyms.length > 0) {
    const mergedSyns = mergeUniqueStrings(next.synonyms, incoming.synonyms);
    // Avoid adding the headword itself as a synonym
    const filteredSyns = mergedSyns.filter((s) => toCanonicalKey(s) !== next.normalizedKey);
    if (filteredSyns.length > (next.synonyms?.length ?? 0)) {
      next.synonyms = filteredSyns;
      mergedFields.push('מילים נרדפות');
    }
  }

  // Part of speech (prefer richer POS with gender info if existing is generic)
  const incomingPos = normalizePartOfSpeech(incoming.partOfSpeech);
  if (incomingPos) {
    if (!next.partOfSpeech) {
      next.partOfSpeech = incomingPos;
      mergedFields.push('חלק דיבור');
    } else if (
      incomingPos.includes('(') &&
      !next.partOfSpeech.includes('(') &&
      incomingPos.startsWith(next.partOfSpeech)
    ) {
      next.partOfSpeech = incomingPos;
      mergedFields.push('פירוט חלק דיבור');
    }
  }

  // Plural form (רבים)
  const incomingPlural = cleanWhitespaceAndPunctuation(incoming.plural ?? '');
  if (incomingPlural && !next.plural) {
    next.plural = incomingPlural;
    mergedFields.push('צורת רבים');
  }

  // Grades (כיתות)
  if (incoming.grades && incoming.grades.length > 0) {
    const mergedGrades = mergeGrades(next.grades, incoming.grades);
    if (mergedGrades.length > (next.grades?.length ?? 0)) {
      next.grades = mergedGrades;
      mergedFields.push('כיתה');
    }
  }

  // Content domains (עולם תוכן)
  if (incoming.contentDomains && incoming.contentDomains.length > 0) {
    const mergedDomains = mergeUniqueStrings(next.contentDomains, incoming.contentDomains);
    if (mergedDomains.length > (next.contentDomains?.length ?? 0)) {
      next.contentDomains = mergedDomains;
      mergedFields.push('עולם תוכן');
    }
  }

  // Curriculum tier (ליבה / מורחב)
  if (incoming.curriculumTier) {
    const mergedTier = mergeCurriculumTier(next.curriculumTier, incoming.curriculumTier);
    if (mergedTier && mergedTier !== next.curriculumTier) {
      next.curriculumTier = mergedTier;
      mergedFields.push('ליבה/מורחב');
    }
  }

  // Collocations (צירופים)
  if (incoming.collocations && incoming.collocations.length > 0) {
    const mergedCols = mergeUniqueStrings(next.collocations, incoming.collocations);
    if (mergedCols.length > (next.collocations?.length ?? 0)) {
      next.collocations = mergedCols;
      mergedFields.push('צירופים');
    }
  }

  // Antonyms (הפכים)
  if (incoming.antonyms && incoming.antonyms.length > 0) {
    const mergedAnts = mergeUniqueStrings(next.antonyms, incoming.antonyms).filter(
      (a) => toCanonicalKey(a) !== next.normalizedKey
    );
    if (mergedAnts.length > (next.antonyms?.length ?? 0)) {
      next.antonyms = mergedAnts;
      mergedFields.push('הפכים');
    }
  }

  // Example sentence
  const incomingEx = cleanWhitespaceAndPunctuation(incoming.exampleSentence ?? '');
  if (incomingEx) {
    if (!next.exampleSentence) {
      next.exampleSentence = incomingEx;
      mergedFields.push('משפט לדוגמה');
    } else {
      const exKey = toSearchKey(next.exampleSentence);
      const incExKey = toSearchKey(incomingEx);
      const extraKeys = (next.additionalExamples ?? []).map(toSearchKey);
      if (incExKey !== exKey && !extraKeys.includes(incExKey)) {
        next.additionalExamples = [...(next.additionalExamples ?? []), incomingEx];
        mergedFields.push('משפט דוגמה נוסף');
      }
    }
  }

  // Education levels (combine middle + high cleanly)
  const addedLevels = incoming.levels.filter((lvl) => !next.levels.includes(lvl));
  if (addedLevels.length > 0) {
    next.levels = mergeLevels(next.levels, incoming.levels);
    mergedFields.push('רמת לימוד');
  }

  // Sources
  const nextSources = mergeSources(next.sources, [incoming.sourceName]);
  if (nextSources.length > next.sources.length) {
    next.sources = nextSources;
    mergedFields.push('מקור נוסף');
  }

  next.updatedAt = new Date().toISOString();

  return { updated: next, mergedFields, addedLevels };
}

/** Create a clean DictionaryEntry from a RawExtractedRecord without fabricating missing data */
export function createEntryFromRecord(record: RawExtractedRecord): DictionaryEntry {
  const { word, niqqud } = cleanHebrewWord(record.word);
  const finalNiqqud =
    record.niqqud && hasNiqqud(record.niqqud)
      ? cleanWhitespaceAndPunctuation(record.niqqud)
      : niqqud;
  const now = new Date().toISOString();
  const normalizedKey = toCanonicalKey(word);

  const cleanedSynonyms = (record.synonyms ?? [])
    .flatMap((s) => parseSynonymsList(s))
    .filter((s) => toCanonicalKey(s) !== normalizedKey);

  const cleanedAntonyms = (record.antonyms ?? [])
    .flatMap((s) => parseSynonymsList(s))
    .filter((s) => toCanonicalKey(s) !== normalizedKey);
  const cleanedGrades = mergeGrades([], record.grades ?? []);
  const cleanedDomains = mergeUniqueStrings([], record.contentDomains ?? []);
  const cleanedCollocations = mergeUniqueStrings([], record.collocations ?? []);
  const cleanedPlural = cleanWhitespaceAndPunctuation(record.plural ?? '');
  const cleanedTier = mergeCurriculumTier(undefined, record.curriculumTier);

  return {
    id: uid('entry'),
    word,
    normalizedKey,
    firstLetter: getFirstHebrewLetter(word),
    niqqud: finalNiqqud || undefined,
    definitionHe: cleanWhitespaceAndPunctuation(record.definitionHe ?? '') || undefined,
    translationAr: cleanWhitespaceAndPunctuation(record.translationAr ?? '') || undefined,
    synonyms: cleanedSynonyms.length > 0 ? Array.from(new Set(cleanedSynonyms)) : undefined,
    partOfSpeech: normalizePartOfSpeech(record.partOfSpeech),
    plural: cleanedPlural || undefined,
    grades: cleanedGrades.length > 0 ? cleanedGrades : undefined,
    contentDomains: cleanedDomains.length > 0 ? cleanedDomains : undefined,
    curriculumTier: cleanedTier,
    collocations: cleanedCollocations.length > 0 ? cleanedCollocations : undefined,
    antonyms: cleanedAntonyms.length > 0 ? Array.from(new Set(cleanedAntonyms)) : undefined,
    exampleSentence: cleanWhitespaceAndPunctuation(record.exampleSentence ?? '') || undefined,
    levels: mergeLevels([], record.levels),
    sources: record.sourceName ? [record.sourceName.trim()] : [],
    createdAt: now,
    updatedAt: now,
  };
}

/** Sort entries strictly according to the Hebrew alphabet (with final letter normalization) */
export function sortEntriesAlphabetically(
  entries: DictionaryEntry[],
  direction: 'asc' | 'desc' = 'asc'
): DictionaryEntry[] {
  const sorted = [...entries].sort((a, b) => compareHebrewWords(a.word, b.word));
  return direction === 'desc' ? sorted.reverse() : sorted;
}

/** Compute letter distribution across all 22 Hebrew letters */
export function computeLetterDistribution(entries: DictionaryEntry[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const letter of HEBREW_ALPHABET) {
    counts[letter] = 0;
  }
  for (const entry of entries) {
    const l = getFirstHebrewLetter(entry.word);
    if (l in counts) {
      counts[l]++;
    }
  }
  return counts;
}

/** Compute education level distribution */
export function computeLevelDistribution(entries: DictionaryEntry[]) {
  let middleOnly = 0;
  let highOnly = 0;
  let both = 0;
  let unspecified = 0;

  for (const e of entries) {
    const hasMid = e.levels.includes('middle');
    const hasHigh = e.levels.includes('high');
    if (hasMid && hasHigh) both++;
    else if (hasMid) middleOnly++;
    else if (hasHigh) highOnly++;
    else unspecified++;
  }

  return { middleOnly, highOnly, both, unspecified };
}

/**
 * Core non-destructive merge engine:
 * Takes existing dictionary entries + newly extracted records from uploaded files
 * and builds a COMPLETE MergePreview WITHOUT mutating existing data.
 */
export function buildMergePreview(
  existingEntries: DictionaryEntry[],
  incomingRecords: RawExtractedRecord[],
  fileStats: FileImportStat[]
): MergePreview {
  const reportId = uid('report');
  const now = new Date().toISOString();

  // Clone existing entries into working maps
  const entriesById = new Map<string, DictionaryEntry>();
  const originalSnapshotById = new Map<string, DictionaryEntry>();
  const keyToId = new Map<string, string>();
  const niqqudKeyToId = new Map<string, string>();
  // Index by ktiv skeleton AND first letter to speed up spelling-variation lookup
  const skeletonIndex = new Map<string, string[]>();
  const firstLetterIndex = new Map<string, string[]>();

  const registerIndex = (entry: DictionaryEntry) => {
    keyToId.set(entry.normalizedKey, entry.id);
    if (entry.niqqud) {
      const nKey = toCanonicalKey(entry.niqqud);
      if (nKey) niqqudKeyToId.set(nKey, entry.id);
    }
    const skel = toKtivSkeleton(entry.word);
    if (skel.length >= 3) {
      const list = skeletonIndex.get(skel) ?? [];
      if (!list.includes(entry.id)) list.push(entry.id);
      skeletonIndex.set(skel, list);
    }
    const fl = getFirstHebrewLetter(entry.word);
    const flList = firstLetterIndex.get(fl) ?? [];
    if (!flList.includes(entry.id)) flList.push(entry.id);
    firstLetterIndex.set(fl, flList);
  };

  for (const entry of existingEntries) {
    const clone: DictionaryEntry = {
      ...entry,
      levels: [...entry.levels],
      sources: [...entry.sources],
      synonyms: entry.synonyms ? [...entry.synonyms] : undefined,
      grades: entry.grades ? [...entry.grades] : undefined,
      contentDomains: entry.contentDomains ? [...entry.contentDomains] : undefined,
      collocations: entry.collocations ? [...entry.collocations] : undefined,
      antonyms: entry.antonyms ? [...entry.antonyms] : undefined,
      additionalDefinitionsHe: entry.additionalDefinitionsHe
        ? [...entry.additionalDefinitionsHe]
        : undefined,
      additionalExamples: entry.additionalExamples
        ? [...entry.additionalExamples]
        : undefined,
    };
    entriesById.set(clone.id, clone);
    originalSnapshotById.set(clone.id, entry);
    registerIndex(clone);
  }

  const addedEntryIds = new Set<string>();
  const updatedEntryIds = new Map<string, string[]>(); // id -> merged field labels
  const duplicateLogs: DuplicateLogItem[] = [];
  const reviewItems: ReviewItem[] = [];

  for (const record of incomingRecords) {
    const { word, niqqud } = cleanHebrewWord(record.word);
    const normalizedKey = toCanonicalKey(word);

    // 1. Flag obviously invalid / non-Hebrew / uncertain rows for manual review
    if (!word || !containsHebrew(word)) {
      reviewItems.push({
        id: uid('rev'),
        reason: 'non_standard_word',
        reasonLabel: 'ערך ללא אותיות עבריות',
        candidate: { ...record, word: record.word || record.rawLine || '' },
        details: 'לא זוהתה מילה תקינה בעברית בשורה זו.',
        status: 'pending',
        createdAt: now,
      });
      continue;
    }

    if (record.isUncertain) {
      reviewItems.push({
        id: uid('rev'),
        reason: 'uncertain_extraction',
        reasonLabel: 'חילוץ הדורש אימות',
        candidate: { ...record, word, niqqud: record.niqqud ?? niqqud },
        details: record.warning ?? 'המערכת לא הייתה בטוחה בפיצול השדות של רשומה זו.',
        status: 'pending',
        createdAt: now,
      });
      continue;
    }

    // Suspicious length (likely an entire sentence mis-parsed as a headword)
    const wordTokens = word.split(/\s+/).filter(Boolean);
    if (word.length > 42 || wordTokens.length > 5) {
      reviewItems.push({
        id: uid('rev'),
        reason: 'suspicious_length',
        reasonLabel: 'אורך ערך חריג',
        candidate: { ...record, word, niqqud: record.niqqud ?? niqqud },
        details: 'הערך ארוך במיוחד ועשוי להיות משפט או כותרת ולא מילת כותרת בודדת.',
        status: 'pending',
        createdAt: now,
      });
      continue;
    }

    // 2. Exact match (ignoring niqqud, spaces, final letter form, or matching an existing vocalized form) -> MERGE automatically
    const existingId =
      keyToId.get(normalizedKey) ??
      niqqudKeyToId.get(normalizedKey) ??
      (record.niqqud ? niqqudKeyToId.get(toCanonicalKey(record.niqqud)) : undefined);
    if (existingId) {
      const target = entriesById.get(existingId)!;
      const { updated, mergedFields, addedLevels } = mergeRecordIntoEntry(target, {
        ...record,
        word,
        niqqud: record.niqqud ?? niqqud,
      });
      entriesById.set(existingId, updated);

      if (!addedEntryIds.has(existingId)) {
        const prevFields = updatedEntryIds.get(existingId) ?? [];
        updatedEntryIds.set(existingId, Array.from(new Set([...prevFields, ...mergedFields])));
      }

      duplicateLogs.push({
        id: uid('dup'),
        word,
        matchedWithWord: target.word,
        sourceName: record.sourceName,
        mergedFields,
        addedLevels,
        timestamp: now,
        reportId,
      });
      continue;
    }

    // 3. Check for likely spelling variations (כתיב מלא/חסר, א׳/ה׳, הכפלת ו׳/י׳)
    let suspectedMatch: { entry: DictionaryEntry; reason: string } | null = null;
    const skel = toKtivSkeleton(word);
    const candidateIds = new Set<string>(skeletonIndex.get(skel) ?? []);

    // Also inspect entries sharing the same first base letter & close length
    const fl = getFirstHebrewLetter(word);
    const sameLetterIds = firstLetterIndex.get(fl) ?? [];
    for (const id of sameLetterIds) {
      const ent = entriesById.get(id);
      if (!ent) continue;
      if (Math.abs(ent.normalizedKey.length - normalizedKey.length) <= 2) {
        candidateIds.add(id);
      }
    }

    const incomingPosNorm = normalizePartOfSpeech(record.partOfSpeech);
    const posFamily = (pos?: string): string => {
      if (!pos) return '';
      if (pos.startsWith('פועל')) return 'verb';
      if (pos.startsWith('שם עצם')) return 'noun';
      if (pos.startsWith('שם תואר')) return 'adj';
      if (pos.startsWith('תואר הפועל')) return 'adv';
      if (pos.startsWith('צירוף')) return 'phrase';
      return '';
    };
    const inFamily = posFamily(incomingPosNorm);

    for (const id of candidateIds) {
      const ent = entriesById.get(id);
      if (!ent) continue;
      // Distinct POS families like verb (פועל) vs verbal noun (שם עצם) are separate dictionary words, e.g. פרסם / פרסום
      const entFamily = posFamily(ent.partOfSpeech);
      if (inFamily && entFamily && inFamily !== entFamily) continue;
      const reason = detectSpellingVariation(word, ent.word);
      if (reason) {
        suspectedMatch = { entry: ent, reason };
        break;
      }
    }

    if (suspectedMatch) {
      reviewItems.push({
        id: uid('rev'),
        reason: 'spelling_variation',
        reasonLabel: 'וריאציית כתיב אפשרית',
        candidate: { ...record, word, niqqud: record.niqqud ?? niqqud },
        matchedEntryId: suspectedMatch.entry.id,
        matchedWord: suspectedMatch.entry.word,
        details: `${suspectedMatch.reason} (דומה לערך "${suspectedMatch.entry.word}").`,
        status: 'pending',
        createdAt: now,
      });
      continue;
    }

    // 4. Completely new unique entry
    const newEntry = createEntryFromRecord({
      ...record,
      word,
      niqqud: record.niqqud ?? niqqud,
    });
    entriesById.set(newEntry.id, newEntry);
    addedEntryIds.add(newEntry.id);
    registerIndex(newEntry);
  }

  const nextEntries = sortEntriesAlphabetically(Array.from(entriesById.values()), 'asc');
  const addedEntries = nextEntries.filter((e) => addedEntryIds.has(e.id));
  const updatedEntries = Array.from(updatedEntryIds.entries())
    .map(([id, mergedFields]) => ({
      before: originalSnapshotById.get(id)!,
      after: entriesById.get(id)!,
      mergedFields,
    }))
    .filter((u) => Boolean(u.before && u.after));

  const datasets: SourceDataset[] = fileStats
    .filter((f) => !f.error && f.extractedCount > 0)
    .map((f) => ({
      id: uid('ds'),
      name: f.fileName,
      fileType: f.fileType,
      wordCount: f.extractedCount,
      levels: f.defaultLevels,
      importedAt: now,
    }));

  const report: ImportReport = {
    id: reportId,
    createdAt: now,
    fileStats,
    filesCount: fileStats.length,
    totalExtractedWords: incomingRecords.length,
    newUniqueEntriesAdded: addedEntries.length,
    existingEntriesEnriched: updatedEntries.length,
    totalUniqueAfterMerge: nextEntries.length,
    duplicatesRemoved: duplicateLogs.length,
    reviewItemsCreated: reviewItems.length,
    levelDistribution: computeLevelDistribution(nextEntries),
    letterDistribution: computeLetterDistribution(nextEntries),
  };

  return {
    nextEntries,
    addedEntries,
    updatedEntries,
    duplicateLogs,
    reviewItems,
    report,
    datasets,
  };
}

/**
 * Real-time search & filter across:
 * - Hebrew headword (including partial match, niqqud-insensitive, final-letter-insensitive)
 * - Hebrew definition(s)
 * - Arabic translation
 * - Synonyms
 * - Optional example sentence
 */
export function filterAndSortEntries(
  entries: DictionaryEntry[],
  filters: SearchFilters
): DictionaryEntry[] {
  const rawQuery = filters.query.trim();
  const normalizedQuery = toSearchKey(rawQuery);
  const rawQueryLower = rawQuery.replace(/\s+/g, ' ').toLowerCase();
  const queryFlex = normalizedQuery.length >= 3 ? toFlexibleHebrewKey(rawQuery) : '';
  const queryLoanFlex = normalizedQuery.length >= 4 ? toLoanwordFlexKey(rawQuery) : '';
  const queryStems = normalizedQuery.length >= 2 ? getHebrewSearchStems(rawQuery) : [];
  const queryStemFlexes = queryStems
    .filter((s) => s.length >= 3)
    .map((s) => toFlexibleHebrewKey(s));
  const queryTokens = rawQuery
    .split(/[\s,]+/)
    .map((t) => toSearchKey(t))
    .filter((t) => t.length > 0);
  const isMultiToken = queryTokens.length >= 2;
  const qArNorm = normalizeArabicForSearch(rawQuery);

  const scoreEntry = (entry: DictionaryEntry): number => {
    if (!rawQuery) return 0;

    const wordKey = entry.normalizedKey || toSearchKey(entry.word);
    const wordFlex = wordKey.length >= 3 ? toFlexibleHebrewKey(wordKey) : '';
    const wordLoanFlex = wordKey.length >= 4 ? toLoanwordFlexKey(wordKey) : '';

    // 1. Exact headword match
    if (normalizedQuery && wordKey === normalizedQuery) return 0;

    // 2. Exact match after ktiv male/haser normalization (e.g., אמא <-> אימא, דוגמא <-> דוגמה)
    if (queryFlex && wordFlex && wordFlex === queryFlex) return 1;

    // 3. Exact match on prioritized Hebrew stem (infinitives like "להבין" -> "הבין" beat shorter "בין")
    const stemIdx = queryStems.indexOf(wordKey);
    if (stemIdx >= 0) return 2 + Math.min(stemIdx, 2) * 0.1;

    // 4. Exact match on stem ktiv flex or loanword ס/ז (e.g., מוסיקה <-> מוזיקה, פיסיקה <-> פיזיקה)
    if (queryStemFlexes.length > 0 && wordFlex && queryStemFlexes.includes(wordFlex)) return 3;
    if (queryLoanFlex && wordLoanFlex && wordLoanFlex === queryLoanFlex) return 3.2;

    // 5. Headword starts with query (or stem)
    if (normalizedQuery && wordKey.startsWith(normalizedQuery)) return 4;
    if (queryStems.some((st) => st.length >= 3 && wordKey.startsWith(st))) return 5;

    // 6. Headword contains query (or a word inside a multi-word expression matches)
    if (normalizedQuery && wordKey.includes(normalizedQuery)) return 6;
    if (queryFlex && wordFlex && wordKey.length >= 3 && wordFlex.includes(queryFlex) && queryFlex.length >= 3) {
      return 7;
    }

    // Check individual words inside multi-word headwords (e.g. "עוצר נשימה" matches "נשימה" or "לנשימה")
    const wordParts = entry.word.split(/[\s\-־]+/).map((p) => toSearchKey(p)).filter(Boolean);
    if (wordParts.some((p) => p === normalizedQuery || queryStems.includes(p))) return 8;
    if (
      queryFlex &&
      wordParts.some((p) => p.length >= 3 && toFlexibleHebrewKey(p) === queryFlex)
    ) {
      return 9;
    }

    // 5. Synonyms exact / ktiv / substring match
    const synList = entry.synonyms ?? [];
    for (const syn of synList) {
      const sk = toSearchKey(syn);
      if (!sk) continue;
      if (normalizedQuery && sk === normalizedQuery) return 10;
      if (queryStems.includes(sk)) return 11;
      if (queryFlex && sk.length >= 3 && toFlexibleHebrewKey(sk) === queryFlex) return 12;
      if (normalizedQuery && sk.includes(normalizedQuery)) return 13;
    }

    // 6. Plural, collocations, antonyms, content domains
    const extraFields = [
      entry.plural ?? '',
      ...(entry.collocations ?? []),
      ...(entry.antonyms ?? []),
      ...(entry.contentDomains ?? []),
    ];
    for (const field of extraFields) {
      if (!field) continue;
      const fk = toSearchKey(field);
      if (normalizedQuery && (fk === normalizedQuery || fk.includes(normalizedQuery))) return 14;
      if (queryStems.some((st) => st.length >= 3 && fk === st)) return 15;
    }

    // 7. Arabic translation match
    const arText = entry.translationAr ?? '';
    if (arText) {
      const arNorm = normalizeArabicForSearch(arText);
      if ((qArNorm.length > 0 && arNorm.includes(qArNorm)) || arText.toLowerCase().includes(rawQueryLower)) {
        return 16;
      }
    }

    // 8. Hebrew definitions match
    const defText = [entry.definitionHe ?? '', ...(entry.additionalDefinitionsHe ?? [])].join(' ');
    if (defText) {
      if (
        (normalizedQuery.length > 0 && toSearchKey(defText).includes(normalizedQuery)) ||
        defText.toLowerCase().includes(rawQueryLower)
      ) {
        return 17;
      }
    }

    // 9. Example sentences & notes match
    const exText = [
      entry.exampleSentence ?? '',
      ...(entry.additionalExamples ?? []),
      entry.notes ?? '',
    ].join(' ');
    if (exText) {
      if (
        (normalizedQuery.length > 0 && toSearchKey(exText).includes(normalizedQuery)) ||
        exText.toLowerCase().includes(rawQueryLower)
      ) {
        return 18;
      }
    }

    // 10. Multi-token AND match across the whole entry (words appearing separately or in any order)
    if (isMultiToken) {
      const combined = toSearchKey(
        [
          entry.word,
          entry.plural ?? '',
          defText,
          exText,
          synList.join(' '),
          extraFields.join(' '),
        ].join(' ')
      );
      const combinedAr = normalizeArabicForSearch(arText);
      const allMatched = queryTokens.every((tok) => {
        if (combined.includes(tok)) return true;
        const tokAr = normalizeArabicForSearch(tok);
        if (tokAr && combinedAr.includes(tokAr)) return true;
        const tokStems = getHebrewSearchStems(tok);
        return tokStems.some((st) => st.length >= 2 && combined.includes(st));
      });
      if (allMatched) return 19;
    }

    return -1;
  };

  const scored: Array<{ entry: DictionaryEntry; score: number }> = [];

  for (const entry of entries) {
    // Letter filter
    if (filters.letter !== 'all' && entry.firstLetter !== filters.letter) {
      continue;
    }

    // Education level filter
    if (filters.level !== 'all') {
      const hasMid = entry.levels.includes('middle');
      const hasHigh = entry.levels.includes('high');
      if (filters.level === 'both' && !(hasMid && hasHigh)) continue;
      if (filters.level === 'middle' && !hasMid) continue;
      if (filters.level === 'high' && !hasHigh) continue;
    }

    // Source dataset filter
    if (filters.source !== 'all' && !entry.sources.includes(filters.source)) {
      continue;
    }

    // Part of speech filter
    if (filters.partOfSpeech !== 'all' && entry.partOfSpeech !== filters.partOfSpeech) {
      continue;
    }

    const score = rawQuery ? scoreEntry(entry) : 0;
    if (score >= 0) {
      scored.push({ entry, score });
    }
  }

  // Sort: if there's an active search query and user is in default alpha mode,
  // prioritize relevance tier first, then alphabetical order.
  if (rawQuery && filters.sortBy === 'alpha') {
    scored.sort((a, b) => {
      if (a.score !== b.score) return a.score - b.score;
      return compareHebrewWords(a.entry.word, b.entry.word);
    });
    return scored.map((item) => item.entry);
  }

  const filtered = scored.map((item) => item.entry);
  if (filters.sortBy === 'updated') {
    return filtered.sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  }
  return sortEntriesAlphabetically(filtered, filters.sortBy === 'alpha_desc' ? 'desc' : 'asc');
}
