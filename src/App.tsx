import { ArrowLeft, ArrowUp, Bookmark, BookOpen, RefreshCw, Search, UploadCloud, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DictionaryBackupPayload,
  DictionaryEntry,
  DuplicateLogItem,
  HEBREW_ALPHABET,
  HebrewLetter,
  ImportReport,
  MergePreview,
  ReviewItem,
  SearchFilters,
  SourceDataset,
} from './types/dictionary';
import {
  buildMergePreview,
  computeLetterDistribution,
  computeLevelDistribution,
  createEntryFromRecord,
  filterAndSortEntries,
  mergeRecordIntoEntry,
  sortEntriesAlphabetically,
} from './core/dictionaryEngine';
import { loadDictionaryState, saveDictionaryState, createEmptyState } from './core/storage';
import { downloadExcelTemplate } from './core/exportService';
import { buildSampleVocabularyBatch } from './core/sampleLoader';
import { BatchEnrichItemResult } from './core/enrichService';
import { formatEducationLevels, getFirstHebrewLetter, toCanonicalKey } from './core/hebrewUtils';
import { AppView, Header } from './components/Header';
import { AlphabetBar } from './components/AlphabetBar';
import { EntryCard } from './components/EntryCard';
import { EntryDetailModal } from './components/EntryDetailModal';
import { EntryFormModal } from './components/EntryFormModal';
import { ExportBackupModal } from './components/ExportBackupModal';
import { UploadWorkspace } from './components/UploadWorkspace';
import { ReviewQueueView } from './components/ReviewQueueView';
import { AdminView } from './components/AdminView';
import { AdminAuthModal } from './components/AdminAuthModal';
import { ImportReportPanel } from './components/ImportReportPanel';
import { SpeakButton } from './components/SpeakButton';
import { ConfirmDialog } from './components/ConfirmDialog';
import { Toast, ToastMessage } from './components/Toast';

const VISIBLE_BATCH = 60;
const SEARCH_VISIBLE_BATCH = 250;
const BUNDLE_VERSION_KEY = 'he_dict_bundle_version';
const CURRENT_BUNDLE_VERSION = 'v9_emotions_middle_high';
const SAVED_WORDS_KEY = 'he_dict_saved_words';
const RECENT_SEARCHES_KEY = 'he_dict_recent_searches';
const MAX_RECENT_SEARCHES = 6;
const HERO_IMAGE_PATH = '/src/assets/images/dictionary_hero_paper_1797245216456.jpg';

interface EnrichmentOverlay {
  bundleVersion: string;
  newDataset: SourceDataset;
  newEntries: DictionaryEntry[];
  enrichments: Record<
    string,
    {
      definitionHe?: string;
      exampleSentence?: string;
      plural?: string;
      synonyms?: string[];
      antonyms?: string[];
      translationAr?: string;
      niqqud?: string;
      partOfSpeech?: string;
      contentDomain?: string;
    }
  >;
}

interface V6Overlay {
  bundleVersion: string;
  niqqud: Record<string, string>;
}

interface V4Overlay {
  bundleVersion: string;
  headwordFixes: Array<{
    from: string;
    word?: string;
    niqqud?: string;
    partOfSpeech?: string;
    definitionHe?: string;
    translationAr?: string;
    synonyms?: string[];
    antonyms?: string[];
    plural?: string | null;
  }>;
  posMap: Record<string, string>;
  niqqudAdditions: Record<string, string>;
}

interface V3Overlay {
  bundleVersion: string;
  entries: Record<string, { ar: string; syn?: string[] }>;
}

export default function App() {
  const [hydrated, setHydrated] = useState(false);
  const [activeView, setActiveView] = useState<AppView>('dictionary');

  // Core persisted state
  const [entries, setEntries] = useState<DictionaryEntry[]>([]);
  const [reviewItems, setReviewItems] = useState<ReviewItem[]>([]);
  const [duplicateLogs, setDuplicateLogs] = useState<DuplicateLogItem[]>([]);
  const [importReports, setImportReports] = useState<ImportReport[]>([]);
  const [datasets, setDatasets] = useState<SourceDataset[]>([]);

  // Dictionary search & filter state
  const [filters, setFilters] = useState<SearchFilters>({
    query: '',
    letter: 'all',
    level: 'all',
    source: 'all',
    partOfSpeech: 'all',
    sortBy: 'alpha',
  });
  const [visibleLimit, setVisibleLimit] = useState(VISIBLE_BATCH);
  const [wotdOffset, setWotdOffset] = useState(0);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [onlySaved, setOnlySaved] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Saved words ("המילים שלי") persisted locally on the device
  const [savedWordIds, setSavedWordIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(SAVED_WORDS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
    } catch {
      return [];
    }
  });

  // Recent searches persisted locally on the device
  const [recentSearches, setRecentSearches] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(RECENT_SEARCHES_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.filter((t): t is string => typeof t === 'string').slice(0, MAX_RECENT_SEARCHES)
        : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(SAVED_WORDS_KEY, JSON.stringify(savedWordIds));
    } catch {
      // ignore storage quota errors
    }
  }, [savedWordIds]);

  useEffect(() => {
    try {
      localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(recentSearches));
    } catch {
      // ignore storage quota errors
    }
  }, [recentSearches]);

  // Subtle scroll-to-top visibility listener
  useEffect(() => {
    const onScroll = () => {
      setShowScrollTop(window.scrollY > 520);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Quick "/" keyboard shortcut to jump straight to the search input
  useEffect(() => {
    const handleSlashShortcut = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (document.querySelector('[role="dialog"]')) return;
      if (!searchInputRef.current) return;
      e.preventDefault();
      searchInputRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
      searchInputRef.current.focus({ preventScroll: true });
      searchInputRef.current.select();
    };
    window.addEventListener('keydown', handleSlashShortcut);
    return () => window.removeEventListener('keydown', handleSlashShortcut);
  }, []);

  // Site manager session (kept strictly in JS memory — never persisted to localStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminAuthOpen, setAdminAuthOpen] = useState(false);
  const footerTapRef = useRef<{ count: number; lastAt: number }>({ count: 0, lastAt: 0 });
  const isAdmin = Boolean(adminToken);

  // Hidden entry triggers for site manager: ?admin / #admin URL or Ctrl+Shift+A
  useEffect(() => {
    const checkHiddenAdminUrl = () => {
      try {
        const params = new URLSearchParams(window.location.search);
        const hash = window.location.hash.toLowerCase();
        if (params.has('admin') || hash === '#admin') {
          setAdminAuthOpen(true);
          params.delete('admin');
          const nextSearch = params.toString();
          const cleanUrl =
            window.location.pathname + (nextSearch ? `?${nextSearch}` : '');
          window.history.replaceState(null, '', cleanUrl);
        }
      } catch {
        // ignore URL manipulation issues
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setAdminAuthOpen(true);
      }
    };

    checkHiddenAdminUrl();
    window.addEventListener('hashchange', checkHiddenAdminUrl);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('hashchange', checkHiddenAdminUrl);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const handleFooterSecretTap = () => {
    if (isAdmin) return;
    const now = Date.now();
    if (now - footerTapRef.current.lastAt > 2500) {
      footerTapRef.current = { count: 1, lastAt: now };
    } else {
      footerTapRef.current = { count: footerTapRef.current.count + 1, lastAt: now };
    }
    if (footerTapRef.current.count >= 5) {
      footerTapRef.current = { count: 0, lastAt: 0 };
      setAdminAuthOpen(true);
    }
  };

  // Modals & notifications
  const [selectedEntry, setSelectedEntry] = useState<DictionaryEntry | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<DictionaryEntry | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<DictionaryEntry | null>(null);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const notify = useCallback((text: string, tone: 'success' | 'info' | 'error' = 'success') => {
    setToast({ id: `${Date.now()}_${Math.random()}`, text, tone });
  }, []);

  const loadBundledRepository = useCallback(async () => {
    const mod = await import('./data/preloadedDictionary.json');
    const data = mod.default as unknown as DictionaryBackupPayload;
    return {
      entries: sortEntriesAlphabetically(data.entries ?? [], 'asc'),
      reviewItems: Array.isArray(data.reviewItems) ? data.reviewItems : [],
      duplicateLogs: Array.isArray(data.duplicateLogs) ? data.duplicateLogs : [],
      importReports: Array.isArray(data.importReports) ? data.importReports : [],
      datasets: Array.isArray(data.datasets) ? data.datasets : [],
    };
  }, []);

  // Load persistent state from IndexedDB on startup.
  // First visit: load full v7 repository (middle + high school only, full niqqud, Arabic, synonyms).
  // Returning visitor: non-destructively migrate overlays and strip elementary entries/tags.
  useEffect(() => {
    let active = true;
    loadDictionaryState().then(async (loaded) => {
      if (!active) return;

      const isEmpty =
        loaded.entries.length === 0 &&
        loaded.datasets.length === 0 &&
        loaded.importReports.length === 0;

      if (isEmpty) {
        try {
          const bundled = await loadBundledRepository();
          if (!active) return;
          setEntries(bundled.entries);
          setReviewItems(bundled.reviewItems);
          setDuplicateLogs(bundled.duplicateLogs);
          setImportReports(bundled.importReports);
          setDatasets(bundled.datasets);
          try {
            localStorage.setItem(BUNDLE_VERSION_KEY, CURRENT_BUNDLE_VERSION);
          } catch {
            // ignore storage quota issues
          }
          setHydrated(true);
          return;
        } catch {
          // Fall back to empty state
        }
      }

      let nextEntries = sortEntriesAlphabetically(loaded.entries, 'asc');
      let nextDatasets = loaded.datasets;
      let nextReviewItems = loaded.reviewItems;
      let nextDuplicateLogs = loaded.duplicateLogs;
      let nextImportReports = loaded.importReports;
      let storedVersion: string | null = null;
      try {
        storedVersion = localStorage.getItem(BUNDLE_VERSION_KEY);
      } catch {
        storedVersion = null;
      }

      if (storedVersion !== CURRENT_BUNDLE_VERSION && nextEntries.length > 0) {
        try {
          // Non-destructively apply pre-populated full Arabic translations & Hebrew synonyms (v3)
          if (
            storedVersion !== 'v3_full_ar_syn' &&
            storedVersion !== 'v4_milog_linguistic' &&
            storedVersion !== 'v5_milog_phrases' &&
            storedVersion !== 'v6_full_niqqud' &&
            storedVersion !== 'v7_middle_high_only' &&
            storedVersion !== 'v8_core_vocab_search'
          ) {
            const v3Mod = await import('./data/v3FullEnrichment.json');
            const v3 = v3Mod.default as unknown as V3Overlay;
            if (!active) return;
            const v3Map = v3.entries ?? {};
            nextEntries = nextEntries.map((entry) => {
              const payload =
                v3Map[entry.normalizedKey] ??
                (entry.niqqud ? v3Map[toCanonicalKey(entry.niqqud)] : undefined);
              if (!payload) return entry;
              let changed = false;
              const updated: DictionaryEntry = { ...entry };
              if (!updated.translationAr?.trim() && payload.ar) {
                updated.translationAr = payload.ar;
                changed = true;
              }
              if (payload.syn && payload.syn.length > 0) {
                const existing = updated.synonyms ?? [];
                const seen = new Set(existing.map((s) => toCanonicalKey(s)));
                const merged = [...existing];
                for (const syn of payload.syn) {
                  const k = toCanonicalKey(syn);
                  if (k && k !== updated.normalizedKey && !seen.has(k)) {
                    seen.add(k);
                    merged.push(syn);
                  }
                }
                if (merged.length > existing.length) {
                  updated.synonyms = merged;
                  changed = true;
                }
              }
              return changed ? updated : entry;
            });
          }

          // 5. Apply Milog / Hebrew Academy linguistic, spelling, POS & niqqud fixes (v4/v5)
          if (
            storedVersion !== 'v5_milog_phrases' &&
            storedVersion !== 'v6_full_niqqud' &&
            storedVersion !== 'v7_middle_high_only' &&
            storedVersion !== 'v8_core_vocab_search'
          ) {
            const v4Mod = await import('./data/v4LinguisticFixes.json');
            const v4 = v4Mod.default as unknown as V4Overlay;
            if (!active) return;
            const v4FixMap = new Map(v4.headwordFixes.map((f) => [f.from, f]));
            const dedupedMap = new Map<string, DictionaryEntry>();
            const uniqArr = (arr?: string[]) => Array.from(new Set((arr ?? []).filter(Boolean)));

            for (const entry of nextEntries) {
              const updated: DictionaryEntry = { ...entry };
              const fix = v4FixMap.get(updated.word);
              if (fix) {
                if (fix.word && fix.word !== updated.word) {
                  updated.word = fix.word;
                  updated.normalizedKey = toCanonicalKey(fix.word);
                  updated.firstLetter = getFirstHebrewLetter(fix.word);
                }
                if (fix.niqqud !== undefined) updated.niqqud = fix.niqqud;
                if (fix.partOfSpeech) updated.partOfSpeech = fix.partOfSpeech;
                if (fix.definitionHe) updated.definitionHe = fix.definitionHe;
                if (fix.translationAr) updated.translationAr = fix.translationAr;
                if (fix.synonyms) updated.synonyms = fix.synonyms;
                if (fix.antonyms) updated.antonyms = fix.antonyms;
                if (fix.plural === null) delete updated.plural;
                else if (fix.plural) updated.plural = fix.plural;
              }
              if (updated.partOfSpeech && v4.posMap[updated.partOfSpeech]) {
                updated.partOfSpeech = v4.posMap[updated.partOfSpeech];
              }
              if (!updated.niqqud && v4.niqqudAdditions[updated.word]) {
                updated.niqqud = v4.niqqudAdditions[updated.word];
              }

              const prev = dedupedMap.get(updated.normalizedKey);
              if (!prev) {
                dedupedMap.set(updated.normalizedKey, updated);
              } else {
                const mergedSyns = uniqArr([...(prev.synonyms ?? []), ...(updated.synonyms ?? [])]);
                const mergedAnts = uniqArr([...(prev.antonyms ?? []), ...(updated.antonyms ?? [])]);
                dedupedMap.set(updated.normalizedKey, {
                  ...prev,
                  niqqud: prev.niqqud || updated.niqqud,
                  definitionHe: prev.definitionHe || updated.definitionHe,
                  translationAr: prev.translationAr || updated.translationAr,
                  partOfSpeech:
                    prev.partOfSpeech && prev.partOfSpeech !== 'שם עצם'
                      ? prev.partOfSpeech
                      : updated.partOfSpeech || prev.partOfSpeech,
                  plural: prev.plural || updated.plural,
                  exampleSentence: prev.exampleSentence || updated.exampleSentence,
                  curriculumTier: prev.curriculumTier || updated.curriculumTier,
                  levels: uniqArr([...prev.levels, ...updated.levels]) as DictionaryEntry['levels'],
                  grades: uniqArr([...(prev.grades ?? []), ...(updated.grades ?? [])]),
                  contentDomains: uniqArr([
                    ...(prev.contentDomains ?? []),
                    ...(updated.contentDomains ?? []),
                  ]),
                  sources: uniqArr([...prev.sources, ...updated.sources]),
                  synonyms: mergedSyns.length > 0 ? mergedSyns : undefined,
                  antonyms: mergedAnts.length > 0 ? mergedAnts : undefined,
                });
              }
            }
            nextEntries = sortEntriesAlphabetically(Array.from(dedupedMap.values()), 'asc');
          }

          // 6. Non-destructively fill full Academy/Milog niqqud for all remaining unpointed entries (v6)
          const v6Mod = await import('./data/v6FullNiqqud.json');
          const v6 = v6Mod.default as unknown as V6Overlay;
          if (!active) return;
          const v6Map = v6.niqqud ?? {};
          nextEntries = nextEntries.map((entry) => {
            const hasNiqqud = Boolean(entry.niqqud && /[\u0591-\u05C7]/.test(entry.niqqud));
            if (hasNiqqud) return entry;
            const nextNiqqud = v6Map[entry.word];
            if (!nextNiqqud) return entry;
            return { ...entry, niqqud: nextNiqqud };
          });

          // 7. Remove elementary-only entries, tags, grades, and datasets (v7: middle + high only)
          const ELEMENTARY_SOURCE = 'אוצר מילים משלים - בית ספר יסודי (א׳-ו׳)';
          const ELEMENTARY_GRADES = new Set(['א', 'ב', 'ג', 'ד', 'ה', 'ו']);
          const isMiddleOrHigh = (lvl: string): lvl is 'middle' | 'high' =>
            lvl === 'middle' || lvl === 'high';

          nextEntries = nextEntries
            .map((entry) => {
              const rawLevels = entry.levels as unknown as string[];
              const cleanedLevels = rawLevels.filter(isMiddleOrHigh);
              const hadElemLevel = rawLevels.length !== cleanedLevels.length;
              const hadElemSource = entry.sources.includes(ELEMENTARY_SOURCE);
              const cleanedSources = hadElemSource
                ? entry.sources.filter((s) => s !== ELEMENTARY_SOURCE)
                : entry.sources;
              const cleanedGrades = entry.grades?.filter(
                (g) => !ELEMENTARY_GRADES.has(g.replace(/['׳"״]/g, '').trim())
              );
              const hadElemGrade =
                entry.grades !== undefined && cleanedGrades?.length !== entry.grades.length;

              if (hadElemLevel && cleanedLevels.length === 0) {
                return null;
              }
              if (cleanedLevels.length === 0 && hadElemSource) {
                return null;
              }
              if (!hadElemLevel && !hadElemSource && !hadElemGrade) {
                return entry;
              }
              return {
                ...entry,
                levels: cleanedLevels,
                sources: cleanedSources,
                grades: cleanedGrades && cleanedGrades.length > 0 ? cleanedGrades : undefined,
              };
            })
            .filter((item): item is DictionaryEntry => item !== null);

          nextDatasets = nextDatasets
            .filter(
              (ds) =>
                ds.name !== ELEMENTARY_SOURCE &&
                (ds.levels.length === 0 || (ds.levels as unknown as string[]).some(isMiddleOrHigh))
            )
            .map((ds) => ({
              ...ds,
              levels: (ds.levels as unknown as string[]).filter(isMiddleOrHigh),
            }));

          nextReviewItems = nextReviewItems.filter(
            (r) => r.candidate.sourceName !== ELEMENTARY_SOURCE
          );
          nextDuplicateLogs = nextDuplicateLogs
            .filter((d) => d.sourceName !== ELEMENTARY_SOURCE)
            .map((d) => ({
              ...d,
              addedLevels: (d.addedLevels as unknown as string[]).filter(isMiddleOrHigh),
            }));
          nextImportReports = nextImportReports.map((rep) => ({
            ...rep,
            fileStats: rep.fileStats
              .filter((fs) => fs.fileName !== ELEMENTARY_SOURCE)
              .map((fs) => ({
                ...fs,
                defaultLevels: (fs.defaultLevels as unknown as string[]).filter(isMiddleOrHigh),
              })),
            levelDistribution: computeLevelDistribution(nextEntries),
            letterDistribution: computeLetterDistribution(nextEntries),
          }));

          // 8–9. Non-destructively merge core everyday vocabulary (v8) & middle/high emotion words (v9)
          const overlaysToApply: EnrichmentOverlay[] = [];
          if (storedVersion !== 'v8_core_vocab_search') {
            const v8Mod = await import('./data/v8CoreVocabOverlay.json');
            overlaysToApply.push(v8Mod.default as unknown as EnrichmentOverlay);
          }
          const v9Mod = await import('./data/v9EmotionsOverlay.json');
          overlaysToApply.push(v9Mod.default as unknown as EnrichmentOverlay);
          if (!active) return;

          const byKey = new Map<string, DictionaryEntry>(
            nextEntries.map((entry) => [entry.normalizedKey, entry])
          );
          for (const overlay of overlaysToApply) {
            for (const [key, patch] of Object.entries(overlay.enrichments ?? {})) {
              const existing = byKey.get(key);
              if (!existing) continue;
              const updated: DictionaryEntry = { ...existing };
              let changed = false;
              if ((!updated.niqqud || !/[\u0591-\u05C7]/.test(updated.niqqud)) && patch.niqqud) {
                updated.niqqud = patch.niqqud;
                changed = true;
              }
              if (!updated.definitionHe?.trim() && patch.definitionHe) {
                updated.definitionHe = patch.definitionHe;
                changed = true;
              }
              if (!updated.exampleSentence?.trim() && patch.exampleSentence) {
                updated.exampleSentence = patch.exampleSentence;
                changed = true;
              }
              if (!updated.translationAr?.trim() && patch.translationAr) {
                updated.translationAr = patch.translationAr;
                changed = true;
              }
              if (!updated.plural && patch.plural) {
                updated.plural = patch.plural;
                changed = true;
              }
              if (!updated.partOfSpeech && patch.partOfSpeech) {
                updated.partOfSpeech = patch.partOfSpeech;
                changed = true;
              }
              if (patch.synonyms && patch.synonyms.length > 0) {
                const merged = Array.from(
                  new Set([...(updated.synonyms ?? []), ...patch.synonyms])
                ).filter((s) => toCanonicalKey(s) !== key);
                if (merged.length > (updated.synonyms?.length ?? 0)) {
                  updated.synonyms = merged;
                  changed = true;
                }
              }
              if (patch.antonyms && patch.antonyms.length > 0) {
                const merged = Array.from(
                  new Set([...(updated.antonyms ?? []), ...patch.antonyms])
                ).filter((s) => toCanonicalKey(s) !== key);
                if (merged.length > (updated.antonyms?.length ?? 0)) {
                  updated.antonyms = merged;
                  changed = true;
                }
              }
              if (
                patch.contentDomain &&
                !(updated.contentDomains ?? []).includes(patch.contentDomain)
              ) {
                updated.contentDomains = [...(updated.contentDomains ?? []), patch.contentDomain];
                changed = true;
              }
              if (changed) byKey.set(key, updated);
            }
            for (const newEntry of overlay.newEntries ?? []) {
              if (!byKey.has(newEntry.normalizedKey)) {
                byKey.set(newEntry.normalizedKey, newEntry);
              }
            }
            if (
              overlay.newDataset &&
              !nextDatasets.some((ds) => ds.name === overlay.newDataset.name)
            ) {
              nextDatasets = [...nextDatasets, overlay.newDataset];
            }
          }
          nextEntries = sortEntriesAlphabetically(Array.from(byKey.values()), 'asc');

          try {
            localStorage.setItem(BUNDLE_VERSION_KEY, CURRENT_BUNDLE_VERSION);
          } catch {
            // ignore
          }
        } catch {
          // Keep existing loaded data cleanly if overlay fails
        }
      }

      setEntries(nextEntries);
      setReviewItems(nextReviewItems);
      setDuplicateLogs(nextDuplicateLogs);
      setImportReports(nextImportReports);
      setDatasets(nextDatasets);
      setHydrated(true);
    });
    return () => {
      active = false;
    };
  }, [loadBundledRepository]);

  // Auto-persist every change after initial hydration
  useEffect(() => {
    if (!hydrated) return;
    void saveDictionaryState({
      entries,
      reviewItems,
      duplicateLogs,
      importReports,
      datasets,
      lastSavedAt: new Date().toISOString(),
    });
  }, [hydrated, entries, reviewItems, duplicateLogs, importReports, datasets]);

  // Reset pagination when filters change; show more results immediately during active search
  useEffect(() => {
    setVisibleLimit(filters.query.trim() ? SEARCH_VISIBLE_BATCH : VISIBLE_BATCH);
  }, [filters]);

  const letterCounts = useMemo(() => computeLetterDistribution(entries), [entries]);
  const levelStats = useMemo(() => computeLevelDistribution(entries), [entries]);

  const availablePos = useMemo(() => {
    const s = new Set<string>();
    entries.forEach((e) => {
      if (e.partOfSpeech) s.add(e.partOfSpeech);
    });
    return Array.from(s).sort((a, b) => a.localeCompare(b, 'he'));
  }, [entries]);

  const savedWordIdSet = useMemo(() => new Set(savedWordIds), [savedWordIds]);

  const savedEntriesCount = useMemo(
    () => entries.reduce((acc, e) => acc + (savedWordIdSet.has(e.id) ? 1 : 0), 0),
    [entries, savedWordIdSet]
  );

  const filteredEntries = useMemo(() => {
    const source = onlySaved ? entries.filter((e) => savedWordIdSet.has(e.id)) : entries;
    return filterAndSortEntries(source, filters);
  }, [entries, filters, onlySaved, savedWordIdSet]);

  // Detect matching entries hidden solely by active level/POS/letter/saved filters during a search
  const hiddenByFilterCount = useMemo(() => {
    if (!filters.query.trim()) return 0;
    if (
      !onlySaved &&
      filters.level === 'all' &&
      filters.partOfSpeech === 'all' &&
      filters.letter === 'all'
    ) {
      return 0;
    }
    const allMatches = filterAndSortEntries(entries, {
      ...filters,
      letter: 'all',
      level: 'all',
      partOfSpeech: 'all',
    });
    return Math.max(0, allMatches.length - filteredEntries.length);
  }, [entries, filters, onlySaved, filteredEntries.length]);

  const visibleEntries = useMemo(
    () => filteredEntries.slice(0, visibleLimit),
    [filteredEntries, visibleLimit]
  );

  const pendingReviewCount = useMemo(
    () => reviewItems.filter((r) => r.status === 'pending').length,
    [reviewItems]
  );

  // Deterministic "Word of the Day" showcasing a complete, rich entry with Arabic + example + niqqud
  const wordOfTheDayCandidates = useMemo(
    () =>
      entries.filter(
        (e) => e.niqqud && e.definitionHe && e.translationAr && e.exampleSentence
      ),
    [entries]
  );

  const wordOfTheDay = useMemo(() => {
    if (wordOfTheDayCandidates.length === 0) return null;
    const today = new Date();
    const seed =
      today.getFullYear() * 1000 +
      (today.getMonth() + 1) * 40 +
      today.getDate();
    return wordOfTheDayCandidates[(seed + wotdOffset) % wordOfTheDayCandidates.length];
  }, [wordOfTheDayCandidates, wotdOffset]);

  const showLetterDividers =
    filters.letter === 'all' && !filters.query.trim() && filters.sortBy !== 'updated';

  // Aggregate live dictionary report for Reports view
  const overallReport: ImportReport = useMemo(
    () => ({
      id: 'live_overall',
      createdAt: new Date().toISOString(),
      fileStats: datasets.map((d) => ({
        fileName: d.name,
        fileType: (['xlsx', 'xls', 'csv', 'docx', 'pdf'].includes(d.fileType)
          ? d.fileType
          : 'unknown') as 'xlsx' | 'xls' | 'csv' | 'docx' | 'pdf' | 'unknown',
        extractedCount: d.wordCount,
        uncertainCount: 0,
        defaultLevels: d.levels,
      })),
      filesCount: datasets.length,
      totalExtractedWords: datasets.reduce((acc, d) => acc + d.wordCount, 0),
      newUniqueEntriesAdded: entries.length,
      existingEntriesEnriched: 0,
      totalUniqueAfterMerge: entries.length,
      duplicatesRemoved: duplicateLogs.length,
      reviewItemsCreated: pendingReviewCount,
      levelDistribution: levelStats,
      letterDistribution: letterCounts,
    }),
    [datasets, entries.length, duplicateLogs.length, pendingReviewCount, levelStats, letterCounts]
  );

  const handleApplyBatchEnrich = useCallback((results: BatchEnrichItemResult[]) => {
    const byId = new Map(results.map((r) => [r.id, r]));
    const now = new Date().toISOString();
    setEntries((prev) =>
      prev.map((item) => {
        const hit = byId.get(item.id);
        if (!hit) return item;
        const existingSyns = item.synonyms ?? [];
        const seen = new Set(existingSyns.map((s) => toCanonicalKey(s)));
        const mergedSyns = [...existingSyns];
        for (const syn of hit.synonyms) {
          const k = toCanonicalKey(syn);
          if (k && k !== item.normalizedKey && !seen.has(k)) {
            seen.add(k);
            mergedSyns.push(syn);
          }
        }
        return {
          ...item,
          translationAr: item.translationAr || hit.translationAr || undefined,
          synonyms: mergedSyns.length > 0 ? mergedSyns : undefined,
          updatedAt: now,
        };
      })
    );
  }, []);

  // Handlers
  const handleCommitMerge = (preview: MergePreview) => {
    setEntries(preview.nextEntries);
    setReviewItems((prev) => [...preview.reviewItems, ...prev]);
    setDuplicateLogs((prev) => [...preview.duplicateLogs, ...prev]);
    setImportReports((prev) => [preview.report, ...prev]);
    setDatasets((prev) => [...preview.datasets, ...prev]);
    notify(
      `נשמרו ${preview.report.newUniqueEntriesAdded} ערכים חדשים ומוזגו ${preview.report.duplicatesRemoved} כפילויות.`
    );
  };

  const handleLoadSampleDirectly = async () => {
    try {
      const bundled = await loadBundledRepository();
      setEntries(bundled.entries);
      setReviewItems(bundled.reviewItems);
      setDuplicateLogs(bundled.duplicateLogs);
      setImportReports(bundled.importReports);
      setDatasets(bundled.datasets);
      try {
        localStorage.setItem(BUNDLE_VERSION_KEY, CURRENT_BUNDLE_VERSION);
      } catch {
        // ignore
      }
      notify(`נטען המאגר המאוחד (${bundled.entries.length} ערכים ייחודיים).`);
    } catch {
      const { records, fileStats } = buildSampleVocabularyBatch();
      const preview = buildMergePreview(entries, records, fileStats);
      handleCommitMerge(preview);
    }
  };

  const handleSaveEntry = (nextEntry: DictionaryEntry, isNew: boolean) => {
    if (isNew) {
      setEntries((prev) => sortEntriesAlphabetically([...prev, nextEntry], 'asc'));
      notify(`הערך "${nextEntry.word}" נוסף למילון.`);
    } else {
      setEntries((prev) =>
        sortEntriesAlphabetically(
          prev.map((item) => (item.id === nextEntry.id ? nextEntry : item)),
          'asc'
        )
      );
      if (selectedEntry?.id === nextEntry.id) setSelectedEntry(nextEntry);
      notify(`הערך "${nextEntry.word}" עודכן בהצלחה.`);
    }
    setFormOpen(false);
    setEditingEntry(null);
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    setEntries((prev) => prev.filter((item) => item.id !== deleteTarget.id));
    setSavedWordIds((prev) => prev.filter((id) => id !== deleteTarget.id));
    if (selectedEntry?.id === deleteTarget.id) setSelectedEntry(null);
    notify(`הערך "${deleteTarget.word}" הוסר מהמילון.`, 'info');
    setDeleteTarget(null);
  };

  const handleMergeReviewItem = (item: ReviewItem) => {
    if (!item.matchedEntryId) return;
    setEntries((prev) => {
      const updatedList = prev.map((entry) => {
        if (entry.id !== item.matchedEntryId) return entry;
        return mergeRecordIntoEntry(entry, item.candidate).updated;
      });
      return sortEntriesAlphabetically(updatedList, 'asc');
    });
    setReviewItems((prev) =>
      prev.map((r) => (r.id === item.id ? { ...r, status: 'merged' } : r))
    );
    notify(`הרשומה "${item.candidate.word}" מוזגה לתוך הערך הקיים.`);
  };

  const handleKeepReviewSeparate = (item: ReviewItem) => {
    const created = createEntryFromRecord(item.candidate);
    setEntries((prev) => sortEntriesAlphabetically([...prev, created], 'asc'));
    setReviewItems((prev) =>
      prev.map((r) => (r.id === item.id ? { ...r, status: 'kept_separate' } : r))
    );
    notify(`הערך "${created.word}" נוסף כערך נפרד במילון.`);
  };

  const handleDismissReviewItem = (item: ReviewItem) => {
    setReviewItems((prev) =>
      prev.map((r) => (r.id === item.id ? { ...r, status: 'dismissed' } : r))
    );
    notify('הפריט הוסר מתור הבדיקה.', 'info');
  };

  const handleRestoreBackup = (backup: DictionaryBackupPayload, mode: 'replace' | 'merge') => {
    if (mode === 'replace') {
      setEntries(sortEntriesAlphabetically(backup.entries, 'asc'));
      setReviewItems(backup.reviewItems);
      setDuplicateLogs(backup.duplicateLogs);
      setImportReports(backup.importReports);
      setDatasets(backup.datasets);
      notify(`שוחזר גיבוי מלא עם ${backup.entries.length} ערכים.`);
    } else {
      const asRaw = backup.entries.map((e) => ({
        id: e.id,
        word: e.word,
        niqqud: e.niqqud,
        definitionHe: e.definitionHe,
        translationAr: e.translationAr,
        synonyms: e.synonyms,
        partOfSpeech: e.partOfSpeech,
        plural: e.plural,
        grades: e.grades,
        contentDomains: e.contentDomains,
        curriculumTier: e.curriculumTier,
        collocations: e.collocations,
        antonyms: e.antonyms,
        exampleSentence: e.exampleSentence,
        levels: e.levels,
        sourceName: e.sources[0] ?? 'שחזור גיבוי',
      }));
      const preview = buildMergePreview(entries, asRaw, [
        {
          fileName: 'שחזור גיבוי JSON',
          fileType: 'unknown',
          extractedCount: asRaw.length,
          uncertainCount: 0,
          defaultLevels: [],
        },
      ]);
      handleCommitMerge(preview);
    }
  };

  const handleResetAll = () => {
    const empty = createEmptyState();
    setEntries(empty.entries);
    setReviewItems(empty.reviewItems);
    setDuplicateLogs(empty.duplicateLogs);
    setImportReports(empty.importReports);
    setDatasets(empty.datasets);
    setFilters({
      query: '',
      letter: 'all',
      level: 'all',
      source: 'all',
      partOfSpeech: 'all',
      sortBy: 'alpha',
    });
    setResetConfirmOpen(false);
    notify('כל נתוני המילון אופסו.', 'info');
  };

  const handleNavigate = (view: AppView) => {
    if (view !== 'dictionary' && !isAdmin) {
      setAdminAuthOpen(true);
      return;
    }
    setActiveView(view);
  };

  const handleAdminAuthenticated = (token: string, isFirstSetup: boolean) => {
    setAdminToken(token);
    setAdminAuthOpen(false);
    setActiveView('admin');
    notify(
      isFirstSetup
        ? 'סיסמת המנהלת נשמרה בהצלחה. נכנסת למערכת הניהול.'
        : 'נכנסת למערכת הניהול בהצלחה.'
    );
  };

  const handleAdminLogout = () => {
    const token = adminToken;
    setAdminToken(null);
    setFormOpen(false);
    setEditingEntry(null);
    setExportOpen(false);
    setDeleteTarget(null);
    setResetConfirmOpen(false);
    setActiveView('dictionary');
    if (token) {
      void fetch('/api/admin/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {
        // Session cleared locally regardless of network state
      });
    }
    notify('יצאת ממערכת הניהול.', 'info');
  };

  const addRecentSearch = useCallback((rawTerm: string) => {
    const clean = rawTerm.trim();
    if (clean.length < 2) return;
    setRecentSearches((prev) => {
      const normalized = clean.toLowerCase();
      const filtered = prev.filter((item) => item.trim().toLowerCase() !== normalized);
      return [clean, ...filtered].slice(0, MAX_RECENT_SEARCHES);
    });
  }, []);

  const handleToggleSaveWord = useCallback(
    (entry: DictionaryEntry) => {
      setSavedWordIds((prev) => {
        if (prev.includes(entry.id)) {
          notify(`הערך ״${entry.word}״ הוסר מ״המילים שלי״.`, 'info');
          return prev.filter((id) => id !== entry.id);
        }
        notify(`הערך ״${entry.word}״ נשמר ב״המילים שלי״.`);
        return [entry.id, ...prev];
      });
    },
    [notify]
  );

  const handleClearSavedWords = useCallback(() => {
    setSavedWordIds([]);
    setOnlySaved(false);
    notify('רשימת ״המילים שלי״ נוקתה.', 'info');
  }, [notify]);

  const handleSearchRelatedTerm = useCallback(
    (term: string) => {
      const clean = term.trim();
      if (!clean) return;
      addRecentSearch(clean);
      setSelectedEntry(null);
      setOnlySaved(false);
      setActiveView('dictionary');
      setFilters((prev) => ({
        ...prev,
        query: clean,
        letter: 'all',
        level: 'all',
        partOfSpeech: 'all',
      }));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [addRecentSearch]
  );

  const handleSelectEntry = useCallback(
    (entry: DictionaryEntry) => {
      if (filters.query.trim()) {
        addRecentSearch(filters.query);
      }
      setSelectedEntry(entry);
    },
    [filters.query, addRecentSearch]
  );

  const handleJumpToLetter = (letter: HebrewLetter) => {
    setOnlySaved(false);
    setFilters((prev) => ({ ...prev, letter, query: '' }));
    setActiveView('dictionary');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const hasActiveFilters =
    onlySaved ||
    filters.query.trim() !== '' ||
    filters.letter !== 'all' ||
    filters.level !== 'all' ||
    filters.partOfSpeech !== 'all';

  const middleTotal = useMemo(
    () => entries.filter((e) => e.levels.includes('middle')).length,
    [entries]
  );
  const highTotal = useMemo(
    () => entries.filter((e) => e.levels.includes('high')).length,
    [entries]
  );

  if (!hydrated) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FBF9F4] text-[#6B655B] text-sm">
        טוען את המילון...
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#FBF9F4] text-[#171614]">
      <Header
        activeView={isAdmin ? activeView : 'dictionary'}
        isAdmin={isAdmin}
        onNavigate={handleNavigate}
        onOpenExport={() => {
          if (isAdmin) setExportOpen(true);
          else setAdminAuthOpen(true);
        }}
        onOpenAdminLogin={() => setAdminAuthOpen(true)}
        onAdminLogout={handleAdminLogout}
        pendingReviewCount={pendingReviewCount}
      />

      <main className="flex-1">
        {/* ==================== DICTIONARY VIEW ==================== */}
        {(!isAdmin || activeView === 'dictionary') && (
          <div>
            {/* Museum-Editorial Search Hero with Archival Paper Background */}
            <section className="relative overflow-hidden border-b border-[#E2DCD0] bg-[#FBF9F4]">
              <img
                src={HERO_IMAGE_PATH}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover object-center opacity-45 pointer-events-none select-none"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-b from-[#FBF9F4]/60 via-[#FBF9F4]/80 to-[#FBF9F4] pointer-events-none"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(255,253,248,0.65),transparent_70%)] pointer-events-none"
              />

              <div className="relative max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-11 sm:pt-16 sm:pb-14 text-center">
                {/* Delicate hairline-flanked archival kicker */}
                <div className="inline-flex items-center gap-3 mb-4">
                  <span aria-hidden="true" className="w-8 sm:w-12 h-px bg-[#C9B792]/80" />
                  <p className="text-[11px] sm:text-xs font-semibold tracking-[0.2em] text-[#8C6A2E]">
                    מילון עברי דיגיטלי · ז׳–יב׳
                  </p>
                  <span aria-hidden="true" className="w-8 sm:w-12 h-px bg-[#C9B792]/80" />
                </div>

                <h1 className="font-dictionary text-[clamp(2.35rem,4.6vw,3.85rem)] font-bold text-[#171614] tracking-[-0.02em] leading-[1.12] text-balance">
                  מילון אוצר המילים לעברית
                </h1>

                {/* Subtle double-line editorial ornament */}
                <div aria-hidden="true" className="mx-auto mt-4 mb-4 flex items-center justify-center gap-2">
                  <span className="w-10 h-px bg-[#C9B792]" />
                  <span className="w-1.5 h-1.5 rotate-45 bg-[#8C6A2E]/60" />
                  <span className="w-10 h-px bg-[#C9B792]" />
                </div>

                <p className="text-[15.5px] sm:text-[17px] text-[#544E45] max-w-xl mx-auto leading-[1.7] text-balance">
                  מאגר מילוני מאוחד לחטיבת ביניים וחטיבה עליונה — עם ניקוד מדויק,
                  הגייה קולית, תרגום לערבית ומילים נרדפות.
                </p>

                {/* Prominent Search Bar */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (filters.query.trim()) {
                      addRecentSearch(filters.query);
                      searchInputRef.current?.blur();
                    }
                  }}
                  className="mt-8 max-w-2xl mx-auto relative"
                >
                  <Search className="w-5 h-5 text-[#7B7468] absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={searchInputRef}
                    type="search"
                    value={filters.query}
                    onChange={(e) => {
                      const nextQuery = e.target.value;
                      setFilters((prev) => ({
                        ...prev,
                        query: nextQuery,
                        // Never let a previously selected alphabet letter silently hide search matches
                        letter: nextQuery.trim() ? 'all' : prev.letter,
                      }));
                    }}
                    placeholder="חיפוש מילה בעברית, פירוש, תרגום לערבית או מילה נרדפת..."
                    aria-label="חיפוש במילון"
                    className="w-full h-14 pr-12 pl-12 text-[15.5px] bg-white/95 border border-[#D8D0C0] rounded-xl text-[#171614] placeholder:text-[#8C8477] shadow-[0_10px_30px_rgba(23,22,20,0.055),0_1px_2px_rgba(23,22,20,0.04)] hover:border-[#C2B8A6] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#163274]/10 focus:border-[#163274] transition-all duration-200"
                  />
                  {filters.query ? (
                    <button
                      type="button"
                      onClick={() => setFilters((prev) => ({ ...prev, query: '' }))}
                      aria-label="נקה חיפוש"
                      className="absolute left-3 top-1/2 -translate-y-1/2 p-1.5 text-[#7B7468] hover:text-[#171614] hover:bg-[#EFEAE0] rounded-lg transition-colors cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  ) : (
                    <kbd
                      aria-hidden="true"
                      title="לחצו / למיקוד מהיר בחיפוש"
                      className="hidden sm:inline-flex items-center justify-center absolute left-3.5 top-1/2 -translate-y-1/2 w-6 h-6 text-[11px] font-mono text-[#8C8477] bg-[#F6F2EA] border border-[#E2DCD0] rounded-md pointer-events-none"
                    >
                      /
                    </kbd>
                  )}
                </form>

                {/* Quiet unboxed recent searches (when available) or starter suggestions */}
                {!filters.query.trim() && entries.length > 0 && (
                  <div className="mt-3.5 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs text-[#7B7468]">
                    {recentSearches.length > 0 ? (
                      <>
                        <span>חיפושים אחרונים:</span>
                        {recentSearches.map((term, idx) => (
                          <span key={term} className="inline-flex items-center gap-x-2">
                            {idx > 0 && (
                              <span aria-hidden="true" className="text-[#C8C0B2]">
                                ·
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => handleSearchRelatedTerm(term)}
                              className="text-[#544E45] hover:text-[#163274] underline decoration-[#D6CEBE] underline-offset-4 hover:decoration-[#163274] transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#163274] rounded"
                            >
                              {term}
                            </button>
                          </span>
                        ))}
                        <span aria-hidden="true" className="text-[#C8C0B2]">
                          ·
                        </span>
                        <button
                          type="button"
                          onClick={() => setRecentSearches([])}
                          className="text-[#9A9284] hover:text-[#171614] transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#163274] rounded"
                        >
                          ניקוי
                        </button>
                      </>
                    ) : (
                      <>
                        <span>נסו לחפש:</span>
                        {['אושר', 'אמפתיה', 'עוצר נשימה', 'דמוקרטיה', 'כמיהה'].map((term, idx) => (
                          <span key={term} className="inline-flex items-center gap-x-2">
                            {idx > 0 && (
                              <span aria-hidden="true" className="text-[#C8C0B2]">
                                ·
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => handleSearchRelatedTerm(term)}
                              className="text-[#544E45] hover:text-[#163274] underline decoration-[#D6CEBE] underline-offset-4 hover:decoration-[#163274] transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#163274] rounded"
                            >
                              {term}
                            </button>
                          </span>
                        ))}
                      </>
                    )}
                  </div>
                )}

                {/* Calm 3-column hairline-separated archival stats ledger */}
                {entries.length > 0 && (
                  <div className="mt-8 pt-6 border-t border-[#E2DCD0]/80 max-w-md mx-auto grid grid-cols-3 divide-x divide-x-reverse divide-[#E2DCD0]/80">
                    <div className="px-2 sm:px-4">
                      <p className="font-dictionary text-xl sm:text-2xl font-bold text-[#171614] leading-none tabular-nums">
                        {entries.length.toLocaleString('he-IL')}
                      </p>
                      <p className="mt-1.5 text-[11px] sm:text-xs text-[#7B7468]">
                        ערכים ייחודיים
                      </p>
                    </div>
                    <div className="px-2 sm:px-4">
                      <p className="font-dictionary text-xl sm:text-2xl font-bold text-[#163274] leading-none tabular-nums">
                        {middleTotal.toLocaleString('he-IL')}
                      </p>
                      <p className="mt-1.5 text-[11px] sm:text-xs text-[#7B7468]">
                        חטיבת ביניים
                      </p>
                    </div>
                    <div className="px-2 sm:px-4">
                      <p className="font-dictionary text-xl sm:text-2xl font-bold text-[#8C6A2E] leading-none tabular-nums">
                        {highTotal.toLocaleString('he-IL')}
                      </p>
                      <p className="mt-1.5 text-[11px] sm:text-xs text-[#7B7468]">
                        חטיבה עליונה
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </section>

            {/* Main Content Area with Right-Side Vertical Alphabet Wheel (RTL) */}
            <div className="max-w-6xl mx-auto px-3 sm:px-6 lg:px-8 py-7 sm:py-9">
              <div className="flex items-start gap-3 sm:gap-6">
                <AlphabetBar
                  selectedLetter={filters.letter}
                  letterCounts={letterCounts}
                  totalCount={entries.length}
                  onSelectLetter={(letter) =>
                    setFilters((prev) => ({ ...prev, letter }))
                  }
                />

                <div className="flex-1 min-w-0">
              {entries.length === 0 ? (
                <div className="bg-[#FFFFFF] border border-[#E2DCD0] rounded-xl p-10 sm:p-14 text-center space-y-5">
                  <BookOpen className="w-10 h-10 text-[#163274] mx-auto stroke-[1.5]" />
                  <div>
                    <h2 className="font-dictionary text-2xl sm:text-3xl font-bold text-[#171614]">
                      המילון מוכן לקליטת מאגרים
                    </h2>
                    <p className="mt-2 text-sm sm:text-base text-[#6B655B] max-w-xl mx-auto leading-relaxed">
                      העלו קבצי Excel, CSV, Word או PDF כדי לבנות אוטומטית מילון עברי אחיד ללא כפילויות.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => void handleLoadSampleDirectly()}
                      className="px-4 py-2.5 text-sm font-medium bg-[#163274] text-white hover:bg-[#0F2456] rounded-lg transition-colors cursor-pointer"
                    >
                      טעינת המאגר המאוחד
                    </button>
                    {isAdmin && (
                      <>
                        <button
                          type="button"
                          onClick={() => setActiveView('upload')}
                          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium border border-[#D6CEBE] text-[#171614] bg-white hover:bg-[#F6F2EA] rounded-lg transition-colors cursor-pointer"
                        >
                          <UploadCloud className="w-4 h-4" />
                          העלאת מאגרי מילים
                        </button>
                        <button
                          type="button"
                          onClick={downloadExcelTemplate}
                          className="px-4 py-2.5 text-sm font-medium text-[#6B655B] hover:text-[#171614] hover:bg-[#F6F2EA] rounded-lg transition-colors cursor-pointer"
                        >
                          הורדת תבנית Excel
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-6">
                  {/* Editorial "Word of the Day" specimen card when browsing cleanly */}
                  {wordOfTheDay && !hasActiveFilters && (
                    <section
                      aria-label="מילת היום"
                      className="bg-gradient-to-l from-[#FFFFFF] via-[#FFFFFF] to-[#FAF6EE] border border-[#E2DCD0] rounded-xl px-6 py-6 sm:px-9 sm:py-7 shadow-[0_2px_12px_rgba(23,22,20,0.03)]"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-5">
                        <div className="space-y-2.5 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-semibold tracking-[0.16em] text-[#8C6A2E]">
                            <span>מילת היום</span>
                            <span aria-hidden="true" className="text-[#C9B792]">·</span>
                            <span className="tracking-[0.04em] font-medium text-[#7B7468]">
                              {formatEducationLevels(wordOfTheDay.levels)}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-3 pt-0.5">
                            <SpeakButton
                              audioKey={`wotd:${wordOfTheDay.id}`}
                              word={wordOfTheDay.word}
                              niqqud={wordOfTheDay.niqqud}
                              size="md"
                              onError={(msg) => notify(msg, 'error')}
                            />
                            <h2 className="font-dictionary text-3xl sm:text-[2.5rem] font-bold text-[#171614] leading-none">
                              {wordOfTheDay.niqqud ?? wordOfTheDay.word}
                            </h2>
                            {wordOfTheDay.translationAr && (
                              <span
                                dir="rtl"
                                lang="ar"
                                className="text-lg sm:text-xl font-semibold text-[#163274]"
                              >
                                {wordOfTheDay.translationAr}
                              </span>
                            )}
                          </div>

                          <p className="text-[15.5px] text-[#332F2A] max-w-[62ch] leading-[1.7]">
                            {wordOfTheDay.definitionHe}
                          </p>

                          {wordOfTheDay.exampleSentence && (
                            <p className="font-dictionary text-[15.5px] text-[#544E45] leading-relaxed border-t border-[#ECE6DA] pt-2.5 max-w-[62ch]">
                              ״{wordOfTheDay.exampleSentence}״
                            </p>
                          )}

                          {wordOfTheDay.synonyms && wordOfTheDay.synonyms.length > 0 && (
                            <p className="text-xs text-[#7B7468]">
                              <span className="font-semibold text-[#6B655B]">נרדפות:</span>{' '}
                              {wordOfTheDay.synonyms.map((syn, idx) => (
                                <span key={idx}>
                                  {idx > 0 && (
                                    <span aria-hidden="true" className="text-[#C8C0B2] mx-1.5">
                                      ·
                                    </span>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => handleSearchRelatedTerm(syn)}
                                    className="text-[#544E45] hover:text-[#163274] underline decoration-transparent hover:decoration-[#163274]/60 underline-offset-4 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#163274] rounded"
                                  >
                                    {syn}
                                  </button>
                                </span>
                              ))}
                            </p>
                          )}
                        </div>

                        <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-start gap-3 shrink-0 pt-0.5">
                          <button
                            type="button"
                            onClick={() => handleSelectEntry(wordOfTheDay)}
                            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#163274] hover:text-[#0F2456] whitespace-nowrap cursor-pointer transition-colors group focus:outline-none focus-visible:ring-2 focus-visible:ring-[#163274] rounded px-1 py-0.5"
                          >
                            <span>לכרטיס המלא</span>
                            <ArrowLeft className="w-4 h-4 transition-transform duration-200 group-hover:-translate-x-0.5" />
                          </button>

                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => handleToggleSaveWord(wordOfTheDay)}
                              aria-pressed={savedWordIdSet.has(wordOfTheDay.id)}
                              className={`inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#163274] rounded px-1 py-0.5 ${
                                savedWordIdSet.has(wordOfTheDay.id)
                                  ? 'text-[#8C6A2E]'
                                  : 'text-[#7B7468] hover:text-[#8C6A2E]'
                              }`}
                            >
                              <Bookmark
                                className={`w-3.5 h-3.5 ${
                                  savedWordIdSet.has(wordOfTheDay.id) ? 'fill-[#8C6A2E]' : ''
                                }`}
                              />
                              <span>
                                {savedWordIdSet.has(wordOfTheDay.id) ? 'שמור' : 'שמירה'}
                              </span>
                            </button>

                            {wordOfTheDayCandidates.length > 1 && (
                              <button
                                type="button"
                                onClick={() => setWotdOffset((n) => n + 1)}
                                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#7B7468] hover:text-[#8C6A2E] whitespace-nowrap cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#163274] rounded px-1 py-0.5"
                              >
                                <RefreshCw className="w-3.5 h-3.5" />
                                <span>החלפת מילה</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </section>
                  )}

                  {/* Toolbar: Level segmented buttons + Saved Words toggle + POS + Sort */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F1ECE2] border border-[#E6DFD3] rounded-xl">
                        {(
                          [
                            { id: 'all', label: 'כל הרמות' },
                            { id: 'middle', label: 'חטיבת ביניים' },
                            { id: 'high', label: 'חטיבה עליונה' },
                            { id: 'both', label: 'משותף' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setFilters((prev) => ({ ...prev, level: opt.id }))}
                            className={`px-3.5 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap transition-all duration-150 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#163274] ${
                              filters.level === opt.id
                                ? 'bg-white text-[#163274] shadow-[0_1px_3px_rgba(23,22,20,0.08)] font-semibold'
                                : 'text-[#6B655B] hover:text-[#171614]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>

                      <button
                        type="button"
                        onClick={() => setOnlySaved((v) => !v)}
                        aria-pressed={onlySaved}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl border transition-all duration-150 whitespace-nowrap cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#163274] ${
                          onlySaved
                            ? 'bg-[#F5EFE2] border-[#C9B792] text-[#6E5221] font-semibold'
                            : 'bg-white border-[#E2DCD0] text-[#544E45] hover:bg-[#FAF6EE] hover:border-[#CFC5B2]'
                        }`}
                      >
                        <Bookmark
                          className={`w-3.5 h-3.5 ${
                            onlySaved ? 'fill-[#8C6A2E] text-[#8C6A2E]' : 'text-[#8C6A2E]'
                          }`}
                        />
                        <span>המילים שלי</span>
                        {savedEntriesCount > 0 && (
                          <span className="tabular-nums text-[11px] opacity-80">
                            ({savedEntriesCount})
                          </span>
                        )}
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 text-xs">
                      {availablePos.length > 0 && (
                        <select
                          aria-label="סינון לפי חלק דיבור"
                          value={filters.partOfSpeech}
                          onChange={(e) =>
                            setFilters((prev) => ({ ...prev, partOfSpeech: e.target.value }))
                          }
                          className="px-3 py-2 border border-[#D6CEBE] bg-white rounded-md text-[#171614] focus:outline-none focus:ring-2 focus:ring-[#163274]/25"
                        >
                          <option value="all">כל חלקי הדיבור</option>
                          {availablePos.map((pos) => (
                            <option key={pos} value={pos}>
                              {pos}
                            </option>
                          ))}
                        </select>
                      )}

                      <select
                        aria-label="מיון"
                        value={filters.sortBy}
                        onChange={(e) =>
                          setFilters((prev) => ({
                            ...prev,
                            sortBy: e.target.value as SearchFilters['sortBy'],
                          }))
                        }
                        className="px-3 py-2 border border-[#D6CEBE] bg-white rounded-md text-[#171614] focus:outline-none focus:ring-2 focus:ring-[#163274]/25"
                      >
                        <option value="alpha">סדר א–ת</option>
                        <option value="alpha_desc">סדר ת–א</option>
                        <option value="updated">עודכן לאחרונה</option>
                      </select>
                    </div>
                  </div>

                  {/* Results count line */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#7B7468] border-b border-[#E2DCD0] pb-2.5">
                    <span className="tabular-nums">
                      {onlySaved ? 'המילים שלי · ' : ''}
                      {filters.letter !== 'all' ? `האות ${filters.letter} · ` : ''}
                      מוצגים {filteredEntries.length} מתוך {entries.length} ערכים
                    </span>
                    <div className="flex items-center gap-4">
                      {onlySaved && savedEntriesCount > 0 && (
                        <button
                          type="button"
                          onClick={handleClearSavedWords}
                          className="text-[#8C8477] hover:text-[#991B1B] transition-colors cursor-pointer"
                        >
                          ניקוי הרשימה
                        </button>
                      )}
                      {hasActiveFilters && (
                        <button
                          type="button"
                          onClick={() => {
                            setOnlySaved(false);
                            setFilters({
                              query: '',
                              letter: 'all',
                              level: 'all',
                              source: 'all',
                              partOfSpeech: 'all',
                              sortBy: 'alpha',
                            });
                          }}
                          className="text-[#163274] font-medium hover:underline cursor-pointer"
                        >
                          ניקוי כל המסננים
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Notice if active level/POS/saved filters are hiding matching search results */}
                  {hiddenByFilterCount > 0 && filteredEntries.length > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-2 bg-[#F8F5EE] border border-[#E2DCD0] rounded-lg px-4 py-2.5 text-xs text-[#4A453D]">
                      <span className="tabular-nums">
                        נמצאו עוד <strong className="text-[#171614]">{hiddenByFilterCount}</strong> ערכים תואמים בסינונים אחרים.
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setOnlySaved(false);
                          setFilters((prev) => ({
                            ...prev,
                            letter: 'all',
                            level: 'all',
                            partOfSpeech: 'all',
                          }));
                        }}
                        className="text-[#163274] font-semibold hover:underline cursor-pointer"
                      >
                        הצגת כל התוצאות
                      </button>
                    </div>
                  )}

                  {/* Entries list */}
                  {filteredEntries.length === 0 ? (
                    <div className="bg-[#FFFFFF] border border-[#E2DCD0] rounded-xl p-12 text-center space-y-3">
                      {onlySaved && savedEntriesCount === 0 ? (
                        <>
                          <Bookmark className="w-8 h-8 text-[#C9B792] mx-auto stroke-[1.5]" />
                          <p className="font-dictionary text-2xl font-bold text-[#171614]">
                            רשימת ״המילים שלי״ ריקה
                          </p>
                          <p className="text-sm text-[#7B7468] max-w-md mx-auto leading-relaxed">
                            לחצו על סמל הסימנייה לצד כל מילה כדי לשמור אותה כאן לחזרה מהירה לפני מבחנים.
                            הרשימה נשמרת במכשיר שלכם ללא צורך בהתחברות.
                          </p>
                          <button
                            type="button"
                            onClick={() => setOnlySaved(false)}
                            className="inline-flex items-center px-4 py-2 text-sm font-medium bg-[#163274] text-white hover:bg-[#0F2456] rounded-lg transition-colors cursor-pointer"
                          >
                            חזרה לכל המילים
                          </button>
                        </>
                      ) : (
                        <>
                          <p className="font-dictionary text-2xl font-bold text-[#171614]">
                            לא נמצאו ערכים תואמים
                          </p>
                          {hiddenByFilterCount > 0 ? (
                            <>
                              <p className="text-sm text-[#4A453D] tabular-nums">
                                נמצאו <strong className="text-[#171614]">{hiddenByFilterCount}</strong> ערכים תואמים במילון המלא.
                              </p>
                              <button
                                type="button"
                                onClick={() => {
                                  setOnlySaved(false);
                                  setFilters((prev) => ({
                                    ...prev,
                                    letter: 'all',
                                    level: 'all',
                                    partOfSpeech: 'all',
                                  }));
                                }}
                                className="inline-flex items-center px-4 py-2 text-sm font-medium bg-[#163274] text-white hover:bg-[#0F2456] rounded-lg transition-colors cursor-pointer"
                              >
                                הצגת כל {hiddenByFilterCount} התוצאות
                              </button>
                            </>
                          ) : (
                            <p className="text-sm text-[#7B7468]">
                              נסו לשנות את מילות החיפוש או לנקות את המסננים שנבחרו.
                            </p>
                          )}
                        </>
                      )}
                    </div>
                  ) : (
                    <div className="bg-[#FFFFFF] border border-[#E2DCD0] rounded-xl overflow-hidden shadow-[0_2px_12px_rgba(23,22,20,0.03)]">
                      {visibleEntries.map((entry, idx) => {
                        const prev = visibleEntries[idx - 1];
                        const isNewLetterSection =
                          showLetterDividers &&
                          (!prev || prev.firstLetter !== entry.firstLetter) &&
                          HEBREW_ALPHABET.includes(entry.firstLetter as HebrewLetter);

                        return (
                          <div
                            key={entry.id}
                            className={idx === visibleEntries.length - 1 ? '[&_article]:border-b-0' : ''}
                          >
                            {isNewLetterSection && (
                              <div
                                className={`bg-[#FAF6EE] border-b border-[#E2DCD0] px-5 sm:px-9 py-3 flex items-center gap-4 ${
                                  idx > 0 ? 'border-t' : ''
                                }`}
                              >
                                <span className="font-dictionary text-[1.85rem] font-bold text-[#163274] leading-none">
                                  {entry.firstLetter}
                                </span>
                                <span aria-hidden="true" className="flex-1 h-px bg-[#E6DFD2]" />
                                <span className="text-xs text-[#7B7468] tabular-nums">
                                  {letterCounts[entry.firstLetter] ?? 0} ערכים
                                </span>
                              </div>
                            )}
                            <EntryCard
                              entry={entry}
                              searchQuery={filters.query}
                              isAdmin={isAdmin}
                              isSaved={savedWordIdSet.has(entry.id)}
                              onToggleSave={handleToggleSaveWord}
                              onSearchTerm={handleSearchRelatedTerm}
                              onSelect={handleSelectEntry}
                              onEdit={(ent) => {
                                if (!isAdmin) return;
                                setEditingEntry(ent);
                                setFormOpen(true);
                              }}
                              onAudioError={(msg) => notify(msg, 'error')}
                            />
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Load more pagination */}
                  {filteredEntries.length > visibleLimit && (
                    <div className="pt-3 text-center">
                      <button
                        type="button"
                        onClick={() => setVisibleLimit((n) => n + VISIBLE_BATCH)}
                        className="px-7 py-2.5 text-sm font-medium border border-[#D6CEBE] bg-white hover:bg-[#FAF6EE] hover:border-[#C2B8A6] text-[#171614] rounded-xl shadow-[0_1px_3px_rgba(23,22,20,0.03)] transition-all duration-150 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#163274]"
                      >
                        טעינת עוד ערכים (נותרו {(filteredEntries.length - visibleLimit).toLocaleString('he-IL')})
                      </button>
                    </div>
                  )}
                </div>
              )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ==================== UPLOAD VIEW (ADMIN ONLY) ==================== */}
        {isAdmin && activeView === 'upload' && (
          <UploadWorkspace
            existingEntries={entries}
            onCommitMerge={handleCommitMerge}
            onJumpToLetter={handleJumpToLetter}
            onGoToReview={() => setActiveView('review')}
            onGoToDictionary={() => setActiveView('dictionary')}
            onNotify={notify}
          />
        )}

        {/* ==================== MANUAL REVIEW VIEW (ADMIN ONLY) ==================== */}
        {isAdmin && activeView === 'review' && (
          <ReviewQueueView
            reviewItems={reviewItems}
            entries={entries}
            onMergeIntoExisting={handleMergeReviewItem}
            onKeepAsSeparate={handleKeepReviewSeparate}
            onDismiss={handleDismissReviewItem}
          />
        )}

        {/* ==================== ADMIN VIEW (ADMIN ONLY) ==================== */}
        {isAdmin && activeView === 'admin' && (
          <AdminView
            entries={entries}
            duplicateLogs={duplicateLogs}
            datasets={datasets}
            adminToken={adminToken}
            onAddNew={() => {
              setEditingEntry(null);
              setFormOpen(true);
            }}
            onEdit={(ent) => {
              setEditingEntry(ent);
              setFormOpen(true);
            }}
            onDelete={setDeleteTarget}
            onResetAll={() => setResetConfirmOpen(true)}
            onApplyBatchEnrich={handleApplyBatchEnrich}
            onNotify={notify}
            onAudioError={(msg) => notify(msg, 'error')}
          />
        )}

        {/* ==================== REPORTS VIEW (ADMIN ONLY) ==================== */}
        {isAdmin && activeView === 'reports' && (
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
            <div className="border-b border-[#E2DCD0] pb-5">
              <h1 className="font-dictionary text-3xl sm:text-4xl font-bold text-[#171614]">
                דוחות ותמונת מצב של המילון
              </h1>
              <p className="mt-2 text-sm sm:text-base text-[#6B655B]">
                סיכום מצטבר של המאגר המאוחד והיסטוריית הדוחות מכל תהליכי האיחוד שביצעתם.
              </p>
            </div>

            <ImportReportPanel
              report={overallReport}
              titlePrefix="תמונת מצב כוללת של המילון"
              onJumpToLetter={handleJumpToLetter}
            />

            {importReports.length > 0 && (
              <div className="space-y-5">
                <h2 className="font-dictionary text-2xl font-bold text-[#171614]">
                  היסטוריית דוחות איחוד ({importReports.length})
                </h2>
                {importReports.map((rep) => (
                  <ImportReportPanel
                    key={rep.id}
                    report={rep}
                    titlePrefix="דוח קליטה ואיחוד"
                    onJumpToLetter={handleJumpToLetter}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Calm symmetrical editorial colophon footer */}
      <footer className="border-t border-[#E2DCD0] bg-[#FAF7F1]/80 mt-16">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-9 sm:py-10 text-center">
          {/* Delicate ornament echoing the hero */}
          <div aria-hidden="true" className="mb-4 flex items-center justify-center gap-2">
            <span className="w-8 h-px bg-[#D4C7AD]" />
            <span className="w-1.5 h-1.5 rotate-45 bg-[#8C6A2E]/55" />
            <span className="w-8 h-px bg-[#D4C7AD]" />
          </div>

          <p
            onClick={handleFooterSecretTap}
            className="select-none font-dictionary text-lg sm:text-xl font-bold text-[#171614] tracking-[-0.01em]"
          >
            המילון הדיגיטלי לעברית | מילון אוצר המילים
          </p>

          <div className="mt-6 pt-5 border-t border-[#E6DFD2] grid grid-cols-1 sm:grid-cols-2 gap-5 sm:gap-0 sm:divide-x sm:divide-x-reverse sm:divide-[#E6DFD2]">
            <div className="sm:px-6 space-y-1">
              <p className="text-[11px] font-semibold tracking-[0.14em] text-[#8C6A2E]">
                מקור המאגר
              </p>
              <p className="text-[13.5px] leading-relaxed text-[#4A453D]">
                מאגר המילים שולב מתוך אתר ״אצטבא״ – פורטל מורי העברית.
              </p>
            </div>

            <div className="sm:px-6 space-y-1">
              <p className="text-[11px] font-semibold tracking-[0.14em] text-[#8C6A2E]">
                פיתוח האתר
              </p>
              <p className="text-[13.5px] leading-relaxed text-[#4A453D]">
                האתר פותח בידי מייס עודה, מדריכת מחוז חיפה והצפון.
              </p>
            </div>
          </div>

          {isAdmin && (
            <div className="mt-6 pt-4 border-t border-[#E6DFD2] flex flex-wrap items-center justify-center gap-6 text-xs text-[#7B7468]">
              <button
                type="button"
                onClick={() => setExportOpen(true)}
                className="hover:text-[#171614] transition-colors cursor-pointer"
              >
                ייצוא וגיבוי
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingEntry(null);
                  setFormOpen(true);
                }}
                className="hover:text-[#171614] transition-colors cursor-pointer"
              >
                הוספת מילה ידנית
              </button>
              <button
                type="button"
                onClick={handleAdminLogout}
                className="hover:text-[#991B1B] transition-colors cursor-pointer"
              >
                יציאה מניהול
              </button>
            </div>
          )}
        </div>
      </footer>

      {/* Calm scroll-to-top button */}
      <button
        type="button"
        onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        aria-label="חזרה לראש העמוד"
        title="חזרה לראש העמוד"
        className={`fixed left-5 bottom-5 z-30 w-10 h-10 rounded-full bg-white/95 border border-[#DDD5C7] text-[#163274] shadow-[0_6px_20px_rgba(23,22,20,0.08)] flex items-center justify-center hover:bg-[#FAF6EE] hover:border-[#C2B8A6] transition-all duration-200 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#163274] ${
          showScrollTop
            ? 'opacity-100 translate-y-0 pointer-events-auto'
            : 'opacity-0 translate-y-2 pointer-events-none'
        }`}
      >
        <ArrowUp className="w-4 h-4" />
      </button>

      {/* Modals */}
      <EntryDetailModal
        entry={selectedEntry}
        isAdmin={isAdmin}
        isSaved={selectedEntry ? savedWordIdSet.has(selectedEntry.id) : false}
        onToggleSave={handleToggleSaveWord}
        onSearchTerm={handleSearchRelatedTerm}
        onClose={() => setSelectedEntry(null)}
        onEdit={(ent) => {
          if (!isAdmin) return;
          setSelectedEntry(null);
          setEditingEntry(ent);
          setFormOpen(true);
        }}
        onDelete={(ent) => {
          if (!isAdmin) return;
          setSelectedEntry(null);
          setDeleteTarget(ent);
        }}
        onAudioError={(msg) => notify(msg, 'error')}
      />

      <EntryFormModal
        open={isAdmin && formOpen}
        editingEntry={editingEntry}
        existingEntries={entries}
        onClose={() => {
          setFormOpen(false);
          setEditingEntry(null);
        }}
        onSave={handleSaveEntry}
      />

      <ExportBackupModal
        open={isAdmin && exportOpen}
        entries={entries}
        reviewItems={reviewItems}
        duplicateLogs={duplicateLogs}
        importReports={importReports}
        datasets={datasets}
        onClose={() => setExportOpen(false)}
        onRestoreBackup={handleRestoreBackup}
        onNotify={notify}
      />

      <AdminAuthModal
        open={adminAuthOpen}
        onClose={() => setAdminAuthOpen(false)}
        onAuthenticated={handleAdminAuthenticated}
      />

      <ConfirmDialog
        open={isAdmin && Boolean(deleteTarget)}
        title="מחיקת ערך מהמילון"
        description={
          deleteTarget
            ? `האם למחוק את הערך "${deleteTarget.word}" לצמיתות מהמילון?`
            : ''
        }
        confirmLabel="מחיקה"
        destructive
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmDialog
        open={isAdmin && resetConfirmOpen}
        title="איפוס מלא של המאגר"
        description="פעולה זו תמחק את כל הערכים, יומן הכפילויות והדוחות מהדפדפן. מומלץ לייצא גיבוי JSON לפני האיפוס."
        confirmLabel="איפוס המאגר"
        destructive
        onConfirm={handleResetAll}
        onCancel={() => setResetConfirmOpen(false)}
      />

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
