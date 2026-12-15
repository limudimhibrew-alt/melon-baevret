import { DictionaryEntry } from '../types/dictionary';

export interface EnrichResult {
  translationAr: string;
  synonyms: string[];
  cached?: boolean;
}

/**
 * Calls server-side /api/enrich (Gemini 4 Hydrogen structured JSON) to obtain
 * an accurate Arabic translation and genuine Hebrew synonyms for an entry.
 */
export async function fetchArabicAndSynonyms(
  entry: DictionaryEntry,
  adminToken?: string | null
): Promise<EnrichResult> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (adminToken) headers.Authorization = `Bearer ${adminToken}`;
  const response = await fetch('/api/enrich', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      word: entry.word,
      niqqud: entry.niqqud,
      definitionHe: entry.definitionHe,
      partOfSpeech: entry.partOfSpeech,
    }),
  });

  let payload: any = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    throw new Error(
      typeof payload?.error === 'string' && payload.error.trim()
        ? payload.error
        : 'אירעה שגיאה בהפקת התרגום לערבית והמילים הנרדפות.'
    );
  }

  return {
    translationAr: typeof payload?.translationAr === 'string' ? payload.translationAr.trim() : '',
    synonyms: Array.isArray(payload?.synonyms)
      ? payload.synonyms.filter((s: unknown): s is string => typeof s === 'string' && s.trim().length > 0)
      : [],
    cached: Boolean(payload?.cached),
  };
}

export interface BatchEnrichItemResult {
  id: string;
  translationAr: string;
  synonyms: string[];
}

/**
 * Enriches up to 35 dictionary entries per call via POST /api/enrich-batch (admin only).
 */
export async function fetchBatchArabicAndSynonyms(
  entries: DictionaryEntry[],
  adminToken?: string | null
): Promise<BatchEnrichItemResult[]> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (adminToken) headers.Authorization = `Bearer ${adminToken}`;
  const response = await fetch('/api/enrich-batch', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      items: entries.slice(0, 35).map((e) => ({
        id: e.id,
        word: e.word,
        niqqud: e.niqqud,
        partOfSpeech: e.partOfSpeech,
        definitionHe: e.definitionHe,
      })),
    }),
  });

  let payload: any = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    throw new Error(
      typeof payload?.error === 'string' && payload.error.trim()
        ? payload.error
        : 'אירעה שגיאה בהשלמת התרגומים באצווה.'
    );
  }

  return Array.isArray(payload?.results) ? (payload.results as BatchEnrichItemResult[]) : [];
}
