import { CheckCircle2, FileSpreadsheet, FileText, Trash2, UploadCloud } from 'lucide-react';
import { ChangeEvent, DragEvent, useRef, useState } from 'react';
import {
  DictionaryEntry,
  EducationLevel,
  FileImportStat,
  HebrewLetter,
  ImportReport,
  MergePreview,
  RawExtractedRecord,
} from '../types/dictionary';
import { detectFileType, parseUploadedFile } from '../core/fileParsers';
import { buildMergePreview } from '../core/dictionaryEngine';
import { detectEducationLevels, formatEducationLevels } from '../core/hebrewUtils';
import { downloadExcelTemplate } from '../core/exportService';
import { buildSampleVocabularyBatch } from '../core/sampleLoader';
import { ImportReportPanel } from './ImportReportPanel';

interface QueuedFile {
  id: string;
  file: File;
  fileType: string;
  defaultLevels: EducationLevel[];
}

interface UploadWorkspaceProps {
  existingEntries: DictionaryEntry[];
  onCommitMerge: (preview: MergePreview) => void;
  onJumpToLetter: (letter: HebrewLetter) => void;
  onGoToReview: () => void;
  onGoToDictionary: () => void;
  onNotify: (text: string, tone?: 'success' | 'info' | 'error') => void;
}

export function UploadWorkspace({
  existingEntries,
  onCommitMerge,
  onJumpToLetter,
  onGoToReview,
  onGoToDictionary,
  onNotify,
}: UploadWorkspaceProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [queuedFiles, setQueuedFiles] = useState<QueuedFile[]>([]);
  const [processing, setProcessing] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [preview, setPreview] = useState<MergePreview | null>(null);
  const [lastCommittedReport, setLastCommittedReport] = useState<ImportReport | null>(null);
  const [previewTab, setPreviewTab] = useState<'added' | 'updated' | 'review'>('added');

  const addFiles = (files: FileList | File[]) => {
    const incoming = Array.from(files);
    const valid: QueuedFile[] = [];
    let rejected = 0;

    for (const file of incoming) {
      const fType = detectFileType(file.name);
      if (fType === 'unknown') {
        rejected++;
        continue;
      }
      const detected = detectEducationLevels(file.name);
      valid.push({
        id: `${file.name}_${file.size}_${Math.random().toString(36).slice(2, 7)}`,
        file,
        fileType: fType,
        defaultLevels: detected,
      });
    }

    if (rejected > 0) {
      onNotify(
        `${rejected} קבצים נדחו. פורמטים נתמכים: XLSX, XLS, CSV, DOCX, PDF.`,
        'error'
      );
    }

    if (valid.length > 0) {
      setPreview(null);
      setLastCommittedReport(null);
      setQueuedFiles((prev) => [...prev, ...valid]);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files?.length) {
      addFiles(e.dataTransfer.files);
    }
  };

  const handleFileSelect = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.length) {
      addFiles(e.target.files);
      e.target.value = '';
    }
  };

  const updateFileLevel = (
    id: string,
    mode: 'none' | 'middle' | 'high' | 'both'
  ) => {
    const levels: EducationLevel[] =
      mode === 'both'
        ? ['middle', 'high']
        : mode === 'middle'
          ? ['middle']
          : mode === 'high'
            ? ['high']
            : [];
    setQueuedFiles((prev) =>
      prev.map((item) => (item.id === id ? { ...item, defaultLevels: levels } : item))
    );
  };

  const getLevelMode = (
    levels: EducationLevel[]
  ): 'none' | 'middle' | 'high' | 'both' => {
    const hasM = levels.includes('middle');
    const hasH = levels.includes('high');
    if (hasM && hasH) return 'both';
    if (hasM) return 'middle';
    if (hasH) return 'high';
    return 'none';
  };

  const handleProcessFiles = async () => {
    if (queuedFiles.length === 0) return;
    setProcessing(true);
    setLastCommittedReport(null);

    const allRecords: RawExtractedRecord[] = [];
    const fileStats: FileImportStat[] = [];

    try {
      for (let i = 0; i < queuedFiles.length; i++) {
        const q = queuedFiles[i];
        setProgressText(`מעבד קובץ ${i + 1} מתוך ${queuedFiles.length}: ${q.file.name}...`);
        const bundle = await parseUploadedFile(q.file, q.defaultLevels);
        allRecords.push(...bundle.records);
        fileStats.push(bundle.stat);
      }

      setProgressText('מנקה כפילויות ומכין תצוגה מקדימה...');
      const computed = buildMergePreview(existingEntries, allRecords, fileStats);
      setPreview(computed);

      if (computed.addedEntries.length > 0) setPreviewTab('added');
      else if (computed.updatedEntries.length > 0) setPreviewTab('updated');
      else setPreviewTab('review');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'אירעה שגיאה בעיבוד הקבצים.',
        'error'
      );
    } finally {
      setProcessing(false);
      setProgressText('');
    }
  };

  const handleLoadSamplePreview = () => {
    const { records, fileStats } = buildSampleVocabularyBatch();
    const computed = buildMergePreview(existingEntries, records, fileStats);
    setPreview(computed);
    setLastCommittedReport(null);
    setPreviewTab('added');
    onNotify('הוכנה תצוגה מקדימה של שני מאגרי הדגמה לבדיקה לפני שמירה.', 'info');
  };

  const handleConfirmSave = () => {
    if (!preview) return;
    onCommitMerge(preview);
    setLastCommittedReport(preview.report);
    setPreview(null);
    setQueuedFiles([]);
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E2DCD0] pb-5">
        <div>
          <h1 className="font-dictionary text-3xl sm:text-4xl font-bold text-[#171614]">
            העלאת ואיחוד מאגרי מילים
          </h1>
          <p className="mt-2 text-sm sm:text-base text-[#6B655B] max-w-2xl">
            ניתן להעלות מספר קבצים במקביל (Excel, CSV, Word, PDF). המערכת אינה מוחקת את הנתונים
            הקיימים במילון — כל קליטה חדשה מוצגת תחילה בתצוגה מקדימה לאישור.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={downloadExcelTemplate}
            className="px-3.5 py-2 text-sm font-medium border border-[#D6CEBE] text-[#171614] bg-white hover:bg-[#F6F2EA] rounded-md transition-colors cursor-pointer"
          >
            הורדת תבנית Excel
          </button>
          <button
            type="button"
            onClick={handleLoadSamplePreview}
            className="px-3.5 py-2 text-sm font-medium border border-[#163274]/30 text-[#163274] bg-[#163274]/5 hover:bg-[#163274]/10 rounded-md transition-colors cursor-pointer"
          >
            בדיקה עם מאגרי הדגמה
          </button>
        </div>
      </div>

      {/* Dropzone */}
      {!preview && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          onClick={() => inputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          className={`border-2 border-dashed rounded-lg p-10 sm:p-14 text-center transition-colors cursor-pointer ${
            dragging
              ? 'border-[#163274] bg-[#163274]/5'
              : 'border-[#D6CEBE] bg-[#FFFFFF] hover:border-[#163274]/60'
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            multiple
            accept=".xlsx,.xls,.csv,.docx,.pdf"
            onChange={handleFileSelect}
            className="hidden"
          />
          <UploadCloud className="w-10 h-10 text-[#163274] mx-auto" />
          <p className="mt-4 text-lg font-semibold text-[#171614]">
            גררו קבצים לכאן או לחצו לבחירת קבצים מהמחשב
          </p>
          <p className="mt-1.5 text-sm text-[#7B7468]">
            פורמטים נתמכים: Excel (.xlsx, .xls) · CSV · Word (.docx) · PDF
          </p>
          {existingEntries.length > 0 && (
            <p className="mt-3 text-xs text-[#14532D] font-medium">
              מצב הוספה בטוח: {existingEntries.length} הערכים הקיימים במילון יישמרו וימוזגו עם המידע החדש.
            </p>
          )}
        </div>
      )}

      {/* Queued files table */}
      {queuedFiles.length > 0 && !preview && (
        <div className="bg-[#FFFFFF] border border-[#E2DCD0] rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-[#EFEAE0] flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-[#171614]">
              קבצים מוכנים לעיבוד ({queuedFiles.length})
            </h2>
            <button
              type="button"
              onClick={() => setQueuedFiles([])}
              className="text-xs text-[#7B7468] hover:text-[#991B1B] cursor-pointer"
            >
              ניקוי רשימה
            </button>
          </div>

          <div className="divide-y divide-[#EFEAE0]">
            {queuedFiles.map((q) => {
              const isSheet = q.fileType === 'xlsx' || q.fileType === 'xls' || q.fileType === 'csv';
              return (
                <div
                  key={q.id}
                  className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {isSheet ? (
                      <FileSpreadsheet className="w-5 h-5 text-[#14532D] shrink-0" />
                    ) : (
                      <FileText className="w-5 h-5 text-[#163274] shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#171614] truncate">
                        {q.file.name}
                      </div>
                      <div className="text-xs text-[#7B7468] tabular-nums">
                        {q.fileType.toUpperCase()} · {(q.file.size / 1024).toFixed(1)} KB
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <label className="text-xs text-[#6B655B] flex items-center gap-2">
                      <span>רמת ברירת מחדל:</span>
                      <select
                        value={getLevelMode(q.defaultLevels)}
                        onChange={(e) =>
                          updateFileLevel(
                            q.id,
                            e.target.value as 'none' | 'middle' | 'high' | 'both'
                          )
                        }
                        className="px-2.5 py-1.5 text-xs border border-[#D6CEBE] rounded-md bg-[#FBF9F4] text-[#171614] focus:outline-none focus:ring-2 focus:ring-[#163274]/30"
                      >
                        <option value="none">לפי התוכן / לא צוין</option>
                        <option value="middle">חטיבת ביניים</option>
                        <option value="high">חטיבה עליונה</option>
                        <option value="both">ביניים ועליונה (ז׳–יב׳)</option>
                      </select>
                    </label>

                    <button
                      type="button"
                      onClick={() =>
                        setQueuedFiles((prev) => prev.filter((item) => item.id !== q.id))
                      }
                      aria-label={`הסר את ${q.file.name}`}
                      className="p-1.5 text-[#A8A29E] hover:text-[#991B1B] hover:bg-[#FEF2F2] rounded cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="px-5 py-4 bg-[#FBF9F4] border-t border-[#EFEAE0] flex flex-wrap items-center justify-between gap-4">
            <p className="text-xs text-[#6B655B]">
              {processing
                ? progressText
                : 'לפני השמירה במילון תוצג תצוגה מקדימה של הערכים החדשים, הכפילויות ווריאציות הכתיב.'}
            </p>
            <button
              type="button"
              disabled={processing}
              onClick={handleProcessFiles}
              className="px-5 py-2.5 text-sm font-medium bg-[#163274] text-white hover:bg-[#0F2456] disabled:opacity-60 rounded-md transition-colors cursor-pointer"
            >
              {processing ? 'מעבד קבצים...' : 'חילוץ ובניית תצוגה מקדימה'}
            </button>
          </div>
        </div>
      )}

      {/* Interactive Merge Preview BEFORE Saving */}
      {preview && (
        <div className="space-y-6">
          <div className="bg-[#FFFFFF] border border-[#163274]/30 rounded-lg p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="font-dictionary text-2xl sm:text-3xl font-bold text-[#171614]">
                  תצוגה מקדימה לאישור לפני שמירה
                </h2>
                <p className="mt-1 text-sm text-[#6B655B]">
                  הנתונים עדיין לא נשמרו במילון. בדקו את הסיכום ולחצו על &ldquo;אישור ושמירה במילון&rdquo; כדי
                  לבצע את האיחוד.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => setPreview(null)}
                  className="px-4 py-2 text-sm font-medium text-[#6B655B] border border-[#D6CEBE] hover:bg-[#F6F2EA] rounded-md cursor-pointer"
                >
                  ביטול וחזרה
                </button>
                <button
                  type="button"
                  onClick={handleConfirmSave}
                  className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium bg-[#14532D] text-white hover:bg-[#0F3F22] rounded-md cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  אישור ושמירה במילון
                </button>
              </div>
            </div>

            {/* Preview summary numbers */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-[#EFEAE0]">
              <div>
                <div className="text-xs text-[#7B7468]">ערכים חדשים שיתווספו</div>
                <div className="font-dictionary text-2xl font-bold text-[#163274] tabular-nums">
                  {preview.addedEntries.length}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#7B7468]">ערכים קיימים שיועשרו</div>
                <div className="font-dictionary text-2xl font-bold text-[#14532D] tabular-nums">
                  {preview.updatedEntries.length}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#7B7468]">כפילויות שמוזגו</div>
                <div className="font-dictionary text-2xl font-bold text-[#171614] tabular-nums">
                  {preview.duplicateLogs.length}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#7B7468]">פריטים לבדיקה ידנית</div>
                <div className="font-dictionary text-2xl font-bold text-[#8C6A2E] tabular-nums">
                  {preview.reviewItems.length}
                </div>
              </div>
            </div>

            {/* Preview tabs */}
            <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F6F2EA] rounded-lg w-fit">
              <button
                type="button"
                onClick={() => setPreviewTab('added')}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  previewTab === 'added'
                    ? 'bg-white text-[#171614] shadow-sm'
                    : 'text-[#6B655B] hover:text-[#171614]'
                }`}
              >
                חדשים ({preview.addedEntries.length})
              </button>
              <button
                type="button"
                onClick={() => setPreviewTab('updated')}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  previewTab === 'updated'
                    ? 'bg-white text-[#171614] shadow-sm'
                    : 'text-[#6B655B] hover:text-[#171614]'
                }`}
              >
                מיזוג כפילויות ({preview.updatedEntries.length})
              </button>
              <button
                type="button"
                onClick={() => setPreviewTab('review')}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  previewTab === 'review'
                    ? 'bg-white text-[#171614] shadow-sm'
                    : 'text-[#6B655B] hover:text-[#171614]'
                }`}
              >
                לבדיקה ידנית ({preview.reviewItems.length})
              </button>
            </div>

            {/* Preview table */}
            <div className="max-h-96 overflow-y-auto border border-[#EFEAE0] rounded-md">
              {previewTab === 'added' && (
                preview.addedEntries.length === 0 ? (
                  <p className="p-6 text-sm text-[#7B7468] text-center">אין ערכים חדשים לגמרי בקליטה זו.</p>
                ) : (
                  <table className="w-full text-sm text-right">
                    <thead className="sticky top-0 bg-[#FBF9F4] border-b border-[#EFEAE0] text-xs text-[#6B655B]">
                      <tr>
                        <th className="py-2.5 px-4 font-semibold">מילה</th>
                        <th className="py-2.5 px-4 font-semibold">פירוש בעברית</th>
                        <th className="py-2.5 px-4 font-semibold">ערבית</th>
                        <th className="py-2.5 px-4 font-semibold">רמה</th>
                        <th className="py-2.5 px-4 font-semibold">מקור</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFEAE0]">
                      {preview.addedEntries.slice(0, 120).map((e) => (
                        <tr key={e.id}>
                          <td className="py-2.5 px-4 font-dictionary text-base font-bold text-[#171614]">
                            {e.niqqud ?? e.word}
                          </td>
                          <td className="py-2.5 px-4 text-[#292524] max-w-xs truncate">
                            {e.definitionHe ?? '—'}
                          </td>
                          <td className="py-2.5 px-4 text-[#163274]" dir="rtl" lang="ar">
                            {e.translationAr ?? '—'}
                          </td>
                          <td className="py-2.5 px-4 text-xs text-[#6B655B]">
                            {formatEducationLevels(e.levels) || '—'}
                          </td>
                          <td className="py-2.5 px-4 text-xs text-[#7B7468]">
                            {e.sources.join(', ')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )
              )}

              {previewTab === 'updated' && (
                preview.updatedEntries.length === 0 ? (
                  <p className="p-6 text-sm text-[#7B7468] text-center">אין ערכים קיימים שמוזגו.</p>
                ) : (
                  <table className="w-full text-sm text-right">
                    <thead className="sticky top-0 bg-[#FBF9F4] border-b border-[#EFEAE0] text-xs text-[#6B655B]">
                      <tr>
                        <th className="py-2.5 px-4 font-semibold">ערך קיים</th>
                        <th className="py-2.5 px-4 font-semibold">שדות שמוזגו</th>
                        <th className="py-2.5 px-4 font-semibold">רמות לאחר איחוד</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFEAE0]">
                      {preview.updatedEntries.slice(0, 120).map((u) => (
                        <tr key={u.after.id}>
                          <td className="py-2.5 px-4 font-dictionary text-base font-bold text-[#171614]">
                            {u.after.word}
                          </td>
                          <td className="py-2.5 px-4 text-[#14532D] text-xs font-medium">
                            {u.mergedFields.length > 0 ? u.mergedFields.join(' · ') : 'רשומה כפולה ללא מידע נוסף'}
                          </td>
                          <td className="py-2.5 px-4 text-xs text-[#6B655B]">
                            {formatEducationLevels(u.after.levels) || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )
              )}

              {previewTab === 'review' && (
                preview.reviewItems.length === 0 ? (
                  <p className="p-6 text-sm text-[#7B7468] text-center">לא אותרו פריטים הדורשים בדיקה ידנית.</p>
                ) : (
                  <table className="w-full text-sm text-right">
                    <thead className="sticky top-0 bg-[#FBF9F4] border-b border-[#EFEAE0] text-xs text-[#6B655B]">
                      <tr>
                        <th className="py-2.5 px-4 font-semibold">ערך שנקלט</th>
                        <th className="py-2.5 px-4 font-semibold">סיבת בדיקה</th>
                        <th className="py-2.5 px-4 font-semibold">פירוט</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFEAE0]">
                      {preview.reviewItems.slice(0, 120).map((item) => (
                        <tr key={item.id}>
                          <td className="py-2.5 px-4 font-dictionary text-base font-bold text-[#171614]">
                            {item.candidate.word}
                          </td>
                          <td className="py-2.5 px-4 text-xs font-medium text-[#8C6A2E]">
                            {item.reasonLabel}
                          </td>
                          <td className="py-2.5 px-4 text-xs text-[#6B655B]">
                            {item.details}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )
              )}
            </div>
          </div>

          <ImportReportPanel
            report={preview.report}
            titlePrefix="תצוגה מקדימה של הדוח לאחר האיחוד"
          />
        </div>
      )}

      {/* Post-save report */}
      {lastCommittedReport && !preview && (
        <div className="space-y-4">
          <div className="bg-[#FFFFFF] border border-[#14532D]/30 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="w-6 h-6 text-[#14532D] shrink-0" />
              <div>
                <div className="text-base font-semibold text-[#171614]">
                  המאגרים אוחדו ונשמרו בהצלחה במילון
                </div>
                <div className="text-xs text-[#6B655B]">
                  כל הנתונים נשמרו באופן קבוע בדפדפן וזמינים לחיפוש ולסינון מידי.
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {lastCommittedReport.reviewItemsCreated > 0 && (
                <button
                  type="button"
                  onClick={onGoToReview}
                  className="px-4 py-2 text-sm font-medium border border-[#8C6A2E]/40 text-[#8C6A2E] hover:bg-[#8C6A2E]/5 rounded-md cursor-pointer"
                >
                  מעבר לבדיקה ידנית ({lastCommittedReport.reviewItemsCreated})
                </button>
              )}
              <button
                type="button"
                onClick={onGoToDictionary}
                className="px-4 py-2 text-sm font-medium bg-[#163274] text-white hover:bg-[#0F2456] rounded-md cursor-pointer"
              >
                צפייה במילון המאוחד
              </button>
            </div>
          </div>

          <ImportReportPanel
            report={lastCommittedReport}
            onJumpToLetter={onJumpToLetter}
          />
        </div>
      )}
    </div>
  );
}
