/**
 * Resumable batch lexicography script:
 * Uses Gemini 4 Hydrogen (structured JSON) to populate accurate Modern Standard
 * Arabic translations (`translationAr`) and genuine Hebrew synonyms (`synonyms`)
 * for Hebrew dictionary entries missing Arabic translation.
 *
 * Saves progress incrementally after every wave to:
 *  - src/data/preloadedDictionary.json
 *  - src/data/v3FullEnrichment.json (compact id/key map for non-destructive browser upgrade)
 *
 * Usage: npx tsx scripts/batch-enrich-ar-syn.ts [--limit=600] [--batch=45] [--concurrency=8]
 */

import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { DictionaryBackupPayload, DictionaryEntry } from '../src/types/dictionary.ts';
import { toCanonicalKey } from '../src/core/hebrewUtils.ts';

const BUNDLE_VERSION = 'v3_full_ar_syn';
const PRELOADED_PATH = path.resolve(process.cwd(), 'src/data/preloadedDictionary.json');
const V3_OVERLAY_PATH = path.resolve(process.cwd(), 'src/data/v3FullEnrichment.json');

const args = process.argv.slice(2);
const getArg = (name: string, fallback: number) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  const parsed = hit ? Number(hit.split('=')[1]) : NaN;
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
};

const LIMIT = getArg('limit', 4000);
const BATCH_SIZE = getArg('batch', 45);
const CONCURRENCY = getArg('concurrency', 2);

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

interface BatchItemResult {
  id: string;
  translationAr: string;
  synonyms: string[];
}

function cleanArabic(raw: string): string {
  const trimmed = raw.replace(/\s+/g, ' ').trim().slice(0, 160);
  // Reject mixed-script Hebrew characters inside Arabic translation
  if (/[\u0590-\u05FF]/.test(trimmed)) return '';
  if (!/[\u0600-\u06FF]/.test(trimmed)) return '';
  return trimmed;
}

function cleanHebrewSynonyms(rawList: unknown, entry: DictionaryEntry): string[] {
  if (!Array.isArray(rawList)) return [];
  const headKey = entry.normalizedKey;
  const niqKey = entry.niqqud ? toCanonicalKey(entry.niqqud) : '';
  const seen = new Set((entry.synonyms ?? []).map((s) => toCanonicalKey(s)));
  const out: string[] = [];
  for (const item of rawList) {
    if (typeof item !== 'string') continue;
    const s = item.replace(/\s+/g, ' ').trim();
    if (!s || s.length > 36) continue;
    // Pure Hebrew/punctuation only
    if (/[\u0600-\u06FF]/.test(s)) continue;
    if (!/[\u0590-\u05FF]/.test(s)) continue;
    const k = toCanonicalKey(s);
    if (!k || k === headKey || (niqKey && k === niqKey) || seen.has(k)) continue;
    seen.add(k);
    out.push(s);
    if (out.length >= 4) break;
  }
  return out;
}

async function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function enrichBatchWithRetry(
  batch: DictionaryEntry[],
  batchIndex: number,
  maxAttempts = 3
): Promise<BatchItemResult[]> {
  const payload = batch.map((e) => ({
    id: e.id,
    word: e.niqqud || e.word,
    pos: e.partOfSpeech || '',
    def: (e.definitionHe || '').slice(0, 100),
  }));

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents:
          'Translate each Hebrew dictionary entry below into accurate, concise Modern Standard Arabic (1-2 equivalents separated by " / ") ' +
          'and provide 0-3 genuine common Hebrew synonyms ONLY where real synonyms exist (return [] if none). ' +
          'Preserve the exact id for every item.\n\n' +
          JSON.stringify(payload),
        config: {
          systemInstruction:
            'You are an authoritative Hebrew-Arabic school dictionary lexicographer. ' +
            'Rules: translationAr MUST be PURE Modern Standard Arabic script (NO Hebrew letters, NO English). ' +
            'synonyms MUST be PURE Hebrew words/short phrases (NO Arabic letters, NEVER repeat the headword). ' +
            'Return strict JSON array matching the schema.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                translationAr: { type: Type.STRING },
                synonyms: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: ['id', 'translationAr', 'synonyms'],
            },
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '[]').trim());
      if (!Array.isArray(parsed)) throw new Error('Response is not an array');
      return parsed as BatchItemResult[];
    } catch (err: any) {
      const status = err?.status ?? 'ERR';
      if (attempt < maxAttempts) {
        const wait = 2000 * Math.pow(2, attempt - 1);
        console.warn(`  [batch ${batchIndex}] attempt ${attempt} failed (${status}), retrying in ${wait}ms...`);
        await sleep(wait);
      } else {
        console.error(`  [batch ${batchIndex}] FAILED permanently (${status}): ${err?.message ?? err}`);
        return [];
      }
    }
  }
  return [];
}

function saveProgress(payload: DictionaryBackupPayload & { bundleVersion?: string }) {
  payload.bundleVersion = BUNDLE_VERSION;
  payload.exportedAt = new Date().toISOString();
  fs.writeFileSync(PRELOADED_PATH, JSON.stringify(payload, null, 2), 'utf-8');

  // Compact overlay map keyed by normalizedKey for fast non-destructive client merge
  const map: Record<string, { ar?: string; syn?: string[] }> = {};
  for (const e of payload.entries) {
    if (e.translationAr || (e.synonyms && e.synonyms.length > 0)) {
      map[e.normalizedKey] = {
        ...(e.translationAr ? { ar: e.translationAr } : {}),
        ...(e.synonyms && e.synonyms.length > 0 ? { syn: e.synonyms } : {}),
      };
    }
  }
  fs.writeFileSync(
    V3_OVERLAY_PATH,
    JSON.stringify({ bundleVersion: BUNDLE_VERSION, entries: map }),
    'utf-8'
  );
}

async function main() {
  if (!process.env.GEMINI_API_KEY) {
    console.error('GEMINI_API_KEY is not set.');
    process.exit(1);
  }

  const payload = JSON.parse(fs.readFileSync(PRELOADED_PATH, 'utf-8')) as DictionaryBackupPayload & {
    bundleVersion?: string;
  };
  const entryById = new Map<string, DictionaryEntry>(payload.entries.map((e) => [e.id, e]));
  const targets = payload.entries
    .filter((e) => !e.translationAr || !e.translationAr.trim())
    .slice(0, LIMIT);

  console.log(
    `Starting enrichment: ${targets.length} target entries (batch=${BATCH_SIZE}, concurrency=${CONCURRENCY})`
  );
  if (targets.length === 0) {
    saveProgress(payload);
    console.log('All entries already have Arabic translations!');
    return;
  }

  const batches: DictionaryEntry[][] = [];
  for (let i = 0; i < targets.length; i += BATCH_SIZE) {
    batches.push(targets.slice(i, i + BATCH_SIZE));
  }

  let updatedCount = 0;
  let synAddedCount = 0;
  const startedAt = Date.now();

  for (let w = 0; w < batches.length; w += CONCURRENCY) {
    const wave = batches.slice(w, w + CONCURRENCY);
    const waveNum = Math.floor(w / CONCURRENCY) + 1;
    const totalWaves = Math.ceil(batches.length / CONCURRENCY);
    console.log(`Wave ${waveNum}/${totalWaves} (${wave.length} batches)...`);

    const results = await Promise.all(
      wave.map((batch, idx) => enrichBatchWithRetry(batch, w + idx + 1))
    );

    const now = new Date().toISOString();
    let waveUpdated = 0;
    for (const batchResult of results) {
      for (const item of batchResult) {
        const entry = entryById.get(item.id);
        if (!entry) continue;
        const ar = cleanArabic(item.translationAr ?? '');
        const syns = cleanHebrewSynonyms(item.synonyms, entry);
        let changed = false;
        if (ar && !entry.translationAr) {
          entry.translationAr = ar;
          changed = true;
        }
        if (syns.length > 0) {
          entry.synonyms = [...(entry.synonyms ?? []), ...syns];
          synAddedCount++;
          changed = true;
        }
        if (changed) {
          entry.updatedAt = now;
          updatedCount++;
          waveUpdated++;
        }
      }
    }

    saveProgress(payload);
    const elapsedSec = Math.round((Date.now() - startedAt) / 1000);
    const totalWithAr = payload.entries.filter((e) => e.translationAr && e.translationAr.trim()).length;
    console.log(
      `  -> Wave ${waveNum} saved (+${waveUpdated} entries). Total with Arabic: ${totalWithAr}/${payload.entries.length} (${elapsedSec}s)`
    );
  }

  const totalWithAr = payload.entries.filter((e) => e.translationAr && e.translationAr.trim()).length;
  const totalWithSyn = payload.entries.filter((e) => e.synonyms && e.synonyms.length > 0).length;
  console.log('\n=== DONE ===');
  console.log(`Updated entries this run: ${updatedCount} (synonyms enriched on ${synAddedCount})`);
  console.log(`Total with Arabic: ${totalWithAr}/${payload.entries.length}`);
  console.log(`Total with Hebrew synonyms: ${totalWithSyn}/${payload.entries.length}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
