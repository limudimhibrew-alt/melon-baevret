import { Languages, Loader2, Pause, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  DictionaryEntry,
  DuplicateLogItem,
  SourceDataset,
} from '../types/dictionary';
import { formatEducationLevels, toSearchKey } from '../core/hebrewUtils';
import {
  BatchEnrichItemResult,
  fetchBatchArabicAndSynonyms,
} from '../core/enrichService';
import { SpeakButton } from './SpeakButton';

interface AdminViewProps {
  entries: DictionaryEntry[];
  duplicateLogs: DuplicateLogItem[];
  datasets: SourceDataset[];
  adminToken: string | null;
  onAddNew: () => void;
  onEdit: (entry: DictionaryEntry) => void;
  onDelete: (entry: DictionaryEntry) => void;
  onResetAll: () => void;
  onApplyBatchEnrich: (results: BatchEnrichItemResult[]) => void;
  onNotify: (text: string, tone?: 'success' | 'info' | 'error') => void;
  onAudioError?: (message: string) => void;
}

type AdminTab = 'entries' | 'duplicates' | 'datasets';

export function AdminView({
  entries,
  duplicateLogs,
  datasets,
  adminToken,
  onAddNew,
  onEdit,
  onDelete,
  onResetAll,
  onApplyBatchEnrich,
  onNotify,
  onAudioError,
}: AdminViewProps) {
  const [tab, setTab] = useState<AdminTab>('entries');
  const [filterText, setFilterText] = useState('');
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 40;

  // Batch Arabic + Hebrew synonyms enrichment state
  const [batchRunning, setBatchRunning] = useState(false);
  const [batchStatusText, setBatchStatusText] = useState('');
  const [batchUpdatedCount, setBatchUpdatedCount] = useState(0);
  const stopFlagRef = useRef(false);
  const entriesRef = useRef(entries);
  entriesRef.current = entries;

  useEffect(() => {
    return () => {
      stopFlagRef.current = true;
    };
  }, []);

  const missingArabicCount = useMemo(
    () => entries.filter((e) => !e.translationAr || !e.translationAr.trim()).length,
    [entries]
  );

  const withArabicCount = entries.length - missingArabicCount;
  const coveragePct =
    entries.length > 0 ? Math.round((withArabicCount / entries.length) * 100) : 0;

  const handleToggleBatchEnrich = async () => {
    if (batchRunning) {
      stopFlagRef.current = true;
      setBatchStatusText('עוצר לאחר סיום האצווה הנוכחית...');
      return;
    }

    stopFlagRef.current = false;
    setBatchRunning(true);
    setBatchUpdatedCount(0);

    try {
      while (!stopFlagRef.current) {
        const pending = entriesRef.current.filter(
          (e) => !e.translationAr || !e.translationAr.trim()
        );
        if (pending.length === 0) {
          onNotify('כל הערכים במילון כוללים כעת תרגום לערבית!');
          break;
        }

        const chunk = pending.slice(0, 30);
        setBatchStatusText(`משלים תרגום לערבית ונרדפות עבור ${chunk.length} ערכים...`);
        const results = await fetchBatchArabicAndSynonyms(chunk, adminToken);

        if (results.length > 0) {
          onApplyBatchEnrich(results);
          setBatchUpdatedCount((n) => n + results.length);
        }

        if (stopFlagRef.current || pending.length <= 30) break;

        // Safe pacing (14s) to respect Gemini free-tier 5 RPM cap
        setBatchStatusText('המתנה קצרה בין אצוות לשמירה על יציבות השירות...');
        await new Promise((resolve) => setTimeout(resolve, 14000));
      }
    } catch (err: any) {
      onNotify(
        err?.message || 'אירעה שגיאה בהשלמת האצווה. ניתן להמשיך שוב בעוד רגע.',
        'error'
      );
    } finally {
      setBatchRunning(false);
      setBatchStatusText('');
    }
  };

  const filteredEntries = useMemo(() => {
    const q = filterText.trim();
    if (!q) return entries;
    const sk = toSearchKey(q);
    return entries.filter(
      (e) =>
        (sk && e.normalizedKey.includes(sk)) ||
        (e.definitionHe ?? '').toLowerCase().includes(q.toLowerCase()) ||
        (e.translationAr ?? '').toLowerCase().includes(q.toLowerCase()) ||
        e.sources.some((s) => s.toLowerCase().includes(q.toLowerCase()))
    );
  }, [entries, filterText]);

  const totalPages = Math.max(1, Math.ceil(filteredEntries.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedEntries = filteredEntries.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E2DCD0] pb-5">
        <div>
          <h1 className="font-dictionary text-3xl sm:text-4xl font-bold text-[#171614]">
            ניהול המאגר
          </h1>
          <p className="mt-2 text-sm sm:text-base text-[#6B655B]">
            צפייה, הוספה ידנית, עריכה, מחיקה ומעקב אחר כפילויות ומקורות המילון.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {entries.length > 0 && (
            <button
              type="button"
              onClick={onResetAll}
              className="px-3.5 py-2 text-sm font-medium text-[#991B1B] border border-[#FECACA] bg-white hover:bg-[#FEF2F2] rounded-md transition-colors cursor-pointer"
            >
              איפוס המאגר
            </button>
          )}
          <button
            type="button"
            onClick={onAddNew}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[#163274] text-white hover:bg-[#0F2456] rounded-md transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            הוספת מילה ידנית
          </button>
        </div>
      </div>

      {/* Arabic translation & Hebrew synonyms coverage & batch enrichment bar */}
      {entries.length > 0 && (
        <section className="bg-[#FFFFFF] border border-[#E2DCD0] rounded-lg px-5 py-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-2 flex-1 min-w-0">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex items-center gap-2">
                <Languages className="w-4 h-4 text-[#8C6A2E] shrink-0" />
                <h2 className="text-sm font-semibold text-[#171614]">
                  תרגום לערבית ומילים נרדפות בעברית
                </h2>
              </div>
              <span className="text-xs text-[#6B655B] tabular-nums">
                {withArabicCount} מתוך {entries.length} ערכים עם תרגום לערבית ({coveragePct}%)
              </span>
            </div>
            <div className="w-full h-1.5 bg-[#EFEAE0] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#163274] transition-all duration-300"
                style={{ width: `${coveragePct}%` }}
              />
            </div>
            {batchRunning && (
              <p className="text-xs text-[#8C6A2E] tabular-nums">
                {batchStatusText}
                {batchUpdatedCount > 0 ? ` · הושלמו עד כה בסבב זה: ${batchUpdatedCount}` : ''}
              </p>
            )}
          </div>

          {missingArabicCount > 0 && (
            <button
              type="button"
              onClick={() => void handleToggleBatchEnrich()}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                batchRunning
                  ? 'bg-[#F7F3EA] text-[#8C6A2E] border border-[#DFD2B8] hover:bg-[#EFE7D6]'
                  : 'bg-[#163274] text-white hover:bg-[#0F2456]'
              }`}
            >
              {batchRunning ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <Pause className="w-3.5 h-3.5" />
                  <span>עצירת השלמה</span>
                </>
              ) : (
                <>
                  <Languages className="w-3.5 h-3.5" />
                  <span>השלמה אוטומטית ({missingArabicCount} חסרים)</span>
                </>
              )}
            </button>
          )}
        </section>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-[#EFEAE0] rounded-lg">
          <button
            type="button"
            onClick={() => setTab('entries')}
            className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors cursor-pointer ${
              tab === 'entries'
                ? 'bg-white text-[#171614] shadow-sm'
                : 'text-[#6B655B] hover:text-[#171614]'
            }`}
          >
            כל הערכים ({entries.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('duplicates')}
            className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors cursor-pointer ${
              tab === 'duplicates'
                ? 'bg-white text-[#171614] shadow-sm'
                : 'text-[#6B655B] hover:text-[#171614]'
            }`}
          >
            כפילויות שזוהו ({duplicateLogs.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('datasets')}
            className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors cursor-pointer ${
              tab === 'datasets'
                ? 'bg-white text-[#171614] shadow-sm'
                : 'text-[#6B655B] hover:text-[#171614]'
            }`}
          >
            מאגרים שנקלטו ({datasets.length})
          </button>
        </div>

        {tab === 'entries' && entries.length > 0 && (
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-[#7B7468] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={filterText}
              onChange={(e) => {
                setFilterText(e.target.value);
                setPage(1);
              }}
              placeholder="סינון לפי מילה, פירוש, ערבית או מקור..."
              className="w-full pr-9 pl-3 py-2 text-sm bg-white border border-[#D6CEBE] rounded-md focus:outline-none focus:ring-2 focus:ring-[#163274]/30 focus:border-[#163274]"
            />
          </div>
        )}
      </div>

      {/* Tab 1: All entries */}
      {tab === 'entries' && (
        <div className="bg-[#FFFFFF] border border-[#E2DCD0] rounded-lg overflow-hidden">
          {filteredEntries.length === 0 ? (
            <div className="p-12 text-center text-sm text-[#7B7468]">
              {entries.length === 0
                ? 'המילון עדיין ריק. העלו קבצים או הוסיפו מילה ידנית.'
                : 'לא נמצאו ערכים התואמים את הסינון.'}
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-right">
                  <thead className="bg-[#FBF9F4] text-xs text-[#6B655B] border-b border-[#E2DCD0]">
                    <tr>
                      <th className="py-3 px-4 font-semibold">מילה</th>
                      <th className="py-3 px-4 font-semibold">חלק דיבור</th>
                      <th className="py-3 px-4 font-semibold">פירוש בעברית</th>
                      <th className="py-3 px-4 font-semibold">תרגום לערבית</th>
                      <th className="py-3 px-4 font-semibold">רמת לימוד</th>
                      <th className="py-3 px-4 font-semibold">מקור</th>
                      <th className="py-3 px-4 font-semibold w-24">פעולות</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFEAE0]">
                    {pagedEntries.map((entry) => (
                      <tr key={entry.id} className="hover:bg-[#FCFBFA]">
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-2.5">
                            <SpeakButton
                              audioKey={`admin_${entry.id}`}
                              word={entry.word}
                              niqqud={entry.niqqud}
                              size="sm"
                              onError={onAudioError}
                            />
                            <span className="font-dictionary text-lg font-bold text-[#171614]">
                              {entry.niqqud ?? entry.word}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-[#163274] whitespace-nowrap">
                          {entry.partOfSpeech ?? '—'}
                        </td>
                        <td className="py-3 px-4 text-[#292524] max-w-xs truncate">
                          {entry.definitionHe ?? '—'}
                        </td>
                        <td
                          className="py-3 px-4 text-[#163274] whitespace-nowrap"
                          dir="rtl"
                          lang="ar"
                        >
                          {entry.translationAr ?? '—'}
                        </td>
                        <td className="py-3 px-4 text-xs text-[#6B655B] whitespace-nowrap">
                          {formatEducationLevels(entry.levels) || '—'}
                        </td>
                        <td className="py-3 px-4 text-xs text-[#7B7468] max-w-[180px] truncate">
                          {entry.sources.join(', ') || '—'}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onEdit(entry)}
                              aria-label={`עריכת ${entry.word}`}
                              className="p-1.5 text-[#7B7468] hover:text-[#163274] hover:bg-[#F6F2EA] rounded cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDelete(entry)}
                              aria-label={`מחיקת ${entry.word}`}
                              className="p-1.5 text-[#7B7468] hover:text-[#991B1B] hover:bg-[#FEF2F2] rounded cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {totalPages > 1 && (
                <div className="px-4 py-3 bg-[#FBF9F4] border-t border-[#E2DCD0] flex items-center justify-between text-xs text-[#6B655B]">
                  <span className="tabular-nums">
                    עמוד {safePage} מתוך {totalPages} · סך הכל {filteredEntries.length} ערכים
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={safePage <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="px-3 py-1.5 border border-[#D6CEBE] bg-white rounded disabled:opacity-40 cursor-pointer"
                    >
                      הקודם
                    </button>
                    <button
                      type="button"
                      disabled={safePage >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className="px-3 py-1.5 border border-[#D6CEBE] bg-white rounded disabled:opacity-40 cursor-pointer"
                    >
                      הבא
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Tab 2: Duplicates Log */}
      {tab === 'duplicates' && (
        <div className="bg-[#FFFFFF] border border-[#E2DCD0] rounded-lg overflow-hidden">
          {duplicateLogs.length === 0 ? (
            <div className="p-12 text-center text-sm text-[#7B7468]">
              לא תועדו כפילויות שמוזגו עד כה.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-right">
                <thead className="bg-[#FBF9F4] text-xs text-[#6B655B] border-b border-[#E2DCD0]">
                  <tr>
                    <th className="py-3 px-4 font-semibold">המילה שנמצאה</th>
                    <th className="py-3 px-4 font-semibold">מוזגה עם</th>
                    <th className="py-3 px-4 font-semibold">מקור</th>
                    <th className="py-3 px-4 font-semibold">מידע שהושלם</th>
                    <th className="py-3 px-4 font-semibold">תאריך</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFEAE0]">
                  {duplicateLogs.slice(0, 200).map((log) => (
                    <tr key={log.id}>
                      <td className="py-3 px-4 font-dictionary font-bold text-[#171614]">
                        {log.word}
                      </td>
                      <td className="py-3 px-4 font-dictionary font-bold text-[#163274]">
                        {log.matchedWithWord}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#7B7468]">{log.sourceName}</td>
                      <td className="py-3 px-4 text-xs text-[#14532D]">
                        {log.mergedFields.length > 0
                          ? log.mergedFields.join(' · ')
                          : 'כפילות זהה ללא שדות נוספים'}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#7B7468] tabular-nums whitespace-nowrap">
                        {new Date(log.timestamp).toLocaleDateString('he-IL')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Source Datasets */}
      {tab === 'datasets' && (
        <div className="bg-[#FFFFFF] border border-[#E2DCD0] rounded-lg overflow-hidden">
          {datasets.length === 0 ? (
            <div className="p-12 text-center text-sm text-[#7B7468]">
              עדיין לא נקלטו קבצי מאגרים.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-right">
                <thead className="bg-[#FBF9F4] text-xs text-[#6B655B] border-b border-[#E2DCD0]">
                  <tr>
                    <th className="py-3 px-4 font-semibold">שם המאגר</th>
                    <th className="py-3 px-4 font-semibold">פורמט</th>
                    <th className="py-3 px-4 font-semibold">רמות לימוד</th>
                    <th className="py-3 px-4 font-semibold">מילים שחולצו</th>
                    <th className="py-3 px-4 font-semibold">מועד קליטה</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFEAE0]">
                  {datasets.map((ds) => (
                    <tr key={ds.id}>
                      <td className="py-3 px-4 font-medium text-[#171614]">{ds.name}</td>
                      <td className="py-3 px-4 text-xs font-mono text-[#6B655B]">
                        {ds.fileType.toUpperCase()}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#6B655B]">
                        {formatEducationLevels(ds.levels) || 'ללא ציון'}
                      </td>
                      <td className="py-3 px-4 tabular-nums font-medium text-[#171614]">
                        {ds.wordCount}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#7B7468] tabular-nums">
                        {new Date(ds.importedAt).toLocaleString('he-IL')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
