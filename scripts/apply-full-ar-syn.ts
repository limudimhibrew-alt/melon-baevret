import fs from 'fs';
import path from 'path';
import { toCanonicalKey } from '../src/core/hebrewUtils';

const ROOT = process.cwd();
const LEX_DIR = path.join(ROOT, 'scripts', 'lexicon');
const DICT_PATH = path.join(ROOT, 'src', 'data', 'preloadedDictionary.json');
const V3_PATH = path.join(ROOT, 'src', 'data', 'v3FullEnrichment.json');

interface LexEntry {
  word: string;
  ar: string;
  syn: string[];
}

function loadLexicon(): { byWord: Map<string, LexEntry>; byKey: Map<string, LexEntry> } {
  const byWord = new Map<string, LexEntry>();
  const byKey = new Map<string, LexEntry>();

  const files = fs
    .readdirSync(LEX_DIR)
    .filter((f) => f.endsWith('.txt'))
    .sort();

  for (const file of files) {
    const content = fs.readFileSync(path.join(LEX_DIR, file), 'utf8');
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const parts = line.split('|');
      const word = (parts[0] ?? '').trim();
      const ar = (parts[1] ?? '').trim();
      const synRaw = (parts[2] ?? '').trim();
      if (!word || !ar) continue;

      const syn = synRaw
        ? Array.from(
            new Set(
              synRaw
                .split(/[,،·]/)
                .map((s) => s.trim())
                .filter((s) => s.length > 0 && toCanonicalKey(s) !== toCanonicalKey(word))
            )
          )
        : [];

      const entry: LexEntry = { word, ar, syn };
      byWord.set(word, entry);
      const key = toCanonicalKey(word);
      if (key && !byKey.has(key)) {
        byKey.set(key, entry);
      }
    }
  }

  return { byWord, byKey };
}

function main() {
  const { byWord, byKey } = loadLexicon();
  const data = JSON.parse(fs.readFileSync(DICT_PATH, 'utf8'));
  const entries = data.entries as Array<{
    word: string;
    normalizedKey: string;
    niqqud?: string;
    translationAr?: string;
    synonyms?: string[];
  }>;

  let addedAr = 0;
  let addedSynEntries = 0;
  const v3Entries: Record<string, { ar: string; syn?: string[] }> = {};

  for (const entry of entries) {
    const lex =
      byWord.get(entry.word) ??
      byKey.get(entry.normalizedKey) ??
      (entry.niqqud ? byKey.get(toCanonicalKey(entry.niqqud)) : undefined);

    if (lex) {
      if (!entry.translationAr || !entry.translationAr.trim()) {
        entry.translationAr = lex.ar;
        addedAr++;
      }

      if (lex.syn.length > 0) {
        const existing = entry.synonyms ?? [];
        const seen = new Set(existing.map((s) => toCanonicalKey(s)));
        const merged = [...existing];
        for (const s of lex.syn) {
          const sk = toCanonicalKey(s);
          if (sk && sk !== entry.normalizedKey && !seen.has(sk)) {
            seen.add(sk);
            merged.push(s);
          }
        }
        if (merged.length > existing.length) {
          entry.synonyms = merged;
          addedSynEntries++;
        }
      }
    }

    if (entry.translationAr && entry.translationAr.trim()) {
      v3Entries[entry.normalizedKey] =
        entry.synonyms && entry.synonyms.length > 0
          ? { ar: entry.translationAr.trim(), syn: entry.synonyms }
          : { ar: entry.translationAr.trim() };
    }
  }

  const withAr = entries.filter((e) => e.translationAr && e.translationAr.trim()).length;
  const withSyn = entries.filter((e) => e.synonyms && e.synonyms.length > 0).length;
  const stillMissing = entries.filter((e) => !e.translationAr || !e.translationAr.trim());

  // Final mixed-script sanity audit on the resulting dictionary JSON
  const hebRe = /[\u0590-\u05FF]/;
  const arRe = /[\u0600-\u06FF]/;
  let mixedErrors = 0;
  for (const e of entries) {
    if (e.translationAr && hebRe.test(e.translationAr)) {
      console.error('MIXED AR:', e.word, e.translationAr);
      mixedErrors++;
    }
    if (e.synonyms && e.synonyms.some((s) => arRe.test(s))) {
      console.error('MIXED SYN:', e.word, e.synonyms);
      mixedErrors++;
    }
  }

  data.bundleVersion = 'v3_full_ar_syn';
  data.exportedAt = new Date().toISOString();
  fs.writeFileSync(DICT_PATH, JSON.stringify(data), 'utf8');

  fs.writeFileSync(
    V3_PATH,
    JSON.stringify({
      bundleVersion: 'v3_full_ar_syn',
      entries: v3Entries,
    }),
    'utf8'
  );

  console.log(
    JSON.stringify(
      {
        totalEntries: entries.length,
        withArabic: withAr,
        withSynonyms: withSyn,
        addedAr,
        addedSynEntries,
        stillMissingCount: stillMissing.length,
        stillMissingWords: stillMissing.map((e) => e.word),
        mixedScriptErrors: mixedErrors,
        v3OverlayKeys: Object.keys(v3Entries).length,
      },
      null,
      2
    )
  );
}

main();
