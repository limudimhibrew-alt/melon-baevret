import {
  DictionaryEntry,
  DuplicateLogItem,
  ImportReport,
  ReviewItem,
  SourceDataset,
} from '../types/dictionary';

const DB_NAME = 'hebrew_digital_dictionary_db';
const DB_VERSION = 1;
const STORE_NAME = 'app_state';
const STATE_KEY = 'dictionary_root_state';
const FALLBACK_LS_KEY = 'hebrew_digital_dictionary_state_v1';

export interface PersistedDictionaryState {
  entries: DictionaryEntry[];
  reviewItems: ReviewItem[];
  duplicateLogs: DuplicateLogItem[];
  importReports: ImportReport[];
  datasets: SourceDataset[];
  lastSavedAt: string;
}

export function createEmptyState(): PersistedDictionaryState {
  return {
    entries: [],
    reviewItems: [],
    duplicateLogs: [],
    importReports: [],
    datasets: [],
    lastSavedAt: new Date().toISOString(),
  };
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
  });
}

/** Load persisted dictionary state from IndexedDB (falling back to localStorage) */
export async function loadDictionaryState(): Promise<PersistedDictionaryState> {
  try {
    const db = await openDatabase();
    return await new Promise<PersistedDictionaryState>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(STATE_KEY);
      req.onsuccess = () => {
        const result = req.result as PersistedDictionaryState | undefined;
        if (result && Array.isArray(result.entries)) {
          resolve({
            entries: result.entries,
            reviewItems: Array.isArray(result.reviewItems) ? result.reviewItems : [],
            duplicateLogs: Array.isArray(result.duplicateLogs) ? result.duplicateLogs : [],
            importReports: Array.isArray(result.importReports) ? result.importReports : [],
            datasets: Array.isArray(result.datasets) ? result.datasets : [],
            lastSavedAt: result.lastSavedAt ?? new Date().toISOString(),
          });
        } else {
          resolve(createEmptyState());
        }
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Graceful fallback to localStorage
    try {
      const raw = localStorage.getItem(FALLBACK_LS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as PersistedDictionaryState;
        if (parsed && Array.isArray(parsed.entries)) {
          return {
            entries: parsed.entries,
            reviewItems: Array.isArray(parsed.reviewItems) ? parsed.reviewItems : [],
            duplicateLogs: Array.isArray(parsed.duplicateLogs) ? parsed.duplicateLogs : [],
            importReports: Array.isArray(parsed.importReports) ? parsed.importReports : [],
            datasets: Array.isArray(parsed.datasets) ? parsed.datasets : [],
            lastSavedAt: parsed.lastSavedAt ?? new Date().toISOString(),
          };
        }
      }
    } catch {
      // Ignore storage parse failure
    }
    return createEmptyState();
  }
}

/** Save dictionary state persistently in IndexedDB (and mirror safely if small) */
export async function saveDictionaryState(state: PersistedDictionaryState): Promise<void> {
  const stamped: PersistedDictionaryState = {
    ...state,
    lastSavedAt: new Date().toISOString(),
  };

  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(stamped, STATE_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Fallback to localStorage if IndexedDB is blocked
    localStorage.setItem(FALLBACK_LS_KEY, JSON.stringify(stamped));
  }
}
