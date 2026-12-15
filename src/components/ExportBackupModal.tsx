import { Download, FileSpreadsheet, FileJson, FileText, Upload, X } from 'lucide-react';
import { ChangeEvent, useRef, useState } from 'react';
import {
  DictionaryBackupPayload,
  DictionaryEntry,
  DuplicateLogItem,
  ImportReport,
  ReviewItem,
  SourceDataset,
} from '../types/dictionary';
import {
  downloadExcelTemplate,
  exportToCsv,
  exportToExcel,
  exportToJsonBackup,
  parseJsonBackup,
} from '../core/exportService';

interface ExportBackupModalProps {
  open: boolean;
  entries: DictionaryEntry[];
  reviewItems: ReviewItem[];
  duplicateLogs: DuplicateLogItem[];
  importReports: ImportReport[];
  datasets: SourceDataset[];
  onClose: () => void;
  onRestoreBackup: (backup: DictionaryBackupPayload, mode: 'replace' | 'merge') => void;
  onNotify: (text: string, tone?: 'success' | 'info' | 'error') => void;
}

export function ExportBackupModal({
  open,
  entries,
  reviewItems,
  duplicateLogs,
  importReports,
  datasets,
  onClose,
  onRestoreBackup,
  onNotify,
}: ExportBackupModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingBackup, setPendingBackup] = useState<DictionaryBackupPayload | null>(null);
  const [restoreError, setRestoreError] = useState('');

  if (!open) return null;

  const handleBackupFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRestoreError('');
    try {
      const parsed = await parseJsonBackup(file);
      setPendingBackup(parsed);
    } catch (err) {
      setRestoreError(err instanceof Error ? err.message : 'שגיאה בקריאת קובץ הגיבוי');
    } finally {
      e.target.value = '';
    }
  };

  const hasEntries = entries.length > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#171614]/45 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
      onClick={onClose}
    >
      <div
        className="bg-[#FFFFFF] border border-[#E2DCD0] rounded-lg max-w-xl w-full p-6 sm:p-7 shadow-xl max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 border-b border-[#E2DCD0] pb-4">
          <h2 id="export-modal-title" className="font-dictionary text-2xl font-bold text-[#171614]">
            ייצוא נתונים וגיבוי
          </h2>
          <button
            onClick={onClose}
            aria-label="סגירה"
            className="p-2 text-[#7B7468] hover:text-[#171614] hover:bg-[#F6F2EA] rounded-md cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="mt-4 text-sm text-[#6B655B]">
          המילון כולל כעת{' '}
          <span className="font-semibold text-[#171614] tabular-nums">{entries.length}</span>{' '}
          ערכים ייחודיים. כל הנתונים נשמרים באופן אוטומטי בדפדפן, וניתן לייצא או לגבות בכל עת.
        </p>

        {/* Export actions */}
        <div className="mt-5 divide-y divide-[#EFEAE0] border border-[#E2DCD0] rounded-lg overflow-hidden">
          <button
            disabled={!hasEntries}
            onClick={() => {
              exportToExcel(entries);
              onNotify('קובץ Excel הורד בהצלחה.');
            }}
            className="w-full flex items-center justify-between gap-4 p-4 text-right bg-white hover:bg-[#FBF9F4] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <FileSpreadsheet className="w-5 h-5 text-[#14532D] shrink-0" />
              <div>
                <div className="text-sm font-semibold text-[#171614]">ייצוא ל-Excel (.xlsx)</div>
                <div className="text-xs text-[#7B7468]">גיליון RTL מסודר עם כל השדות והעמודות</div>
              </div>
            </div>
            <Download className="w-4 h-4 text-[#7B7468] shrink-0" />
          </button>

          <button
            disabled={!hasEntries}
            onClick={() => {
              exportToCsv(entries);
              onNotify('קובץ CSV הורד בהצלחה.');
            }}
            className="w-full flex items-center justify-between gap-4 p-4 text-right bg-white hover:bg-[#FBF9F4] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <FileText className="w-5 h-5 text-[#163274] shrink-0" />
              <div>
                <div className="text-sm font-semibold text-[#171614]">ייצוא ל-CSV</div>
                <div className="text-xs text-[#7B7468]">קידוד UTF-8 עם תמיכה מלאה בעברית ובערבית</div>
              </div>
            </div>
            <Download className="w-4 h-4 text-[#7B7468] shrink-0" />
          </button>

          <button
            disabled={!hasEntries}
            onClick={() => {
              exportToJsonBackup({
                entries,
                reviewItems,
                duplicateLogs,
                importReports,
                datasets,
              });
              onNotify('קובץ הגיבוי המלא (JSON) הורד בהצלחה.');
            }}
            className="w-full flex items-center justify-between gap-4 p-4 text-right bg-white hover:bg-[#FBF9F4] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <FileJson className="w-5 h-5 text-[#8C6A2E] shrink-0" />
              <div>
                <div className="text-sm font-semibold text-[#171614]">ייצוא גיבוי מלא (.json)</div>
                <div className="text-xs text-[#7B7468]">כולל ערכים, תור בדיקה ידנית, יומן כפילויות ודוחות</div>
              </div>
            </div>
            <Download className="w-4 h-4 text-[#7B7468] shrink-0" />
          </button>

          <button
            onClick={() => {
              downloadExcelTemplate();
              onNotify('תבנית Excel מוכנה להורדה.');
            }}
            className="w-full flex items-center justify-between gap-4 p-4 text-right bg-[#FBF9F4] hover:bg-[#F6F2EA] transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <FileSpreadsheet className="w-5 h-5 text-[#6B655B] shrink-0" />
              <div>
                <div className="text-sm font-semibold text-[#171614]">הורדת תבנית Excel להעלאה</div>
                <div className="text-xs text-[#7B7468]">פורמט עמודות מומלץ לארגון רשימות מילים</div>
              </div>
            </div>
            <Download className="w-4 h-4 text-[#7B7468] shrink-0" />
          </button>
        </div>

        {/* Restore JSON Backup */}
        <div className="mt-6 pt-5 border-t border-[#E2DCD0]">
          <h3 className="text-sm font-semibold text-[#171614]">שחזור מגיבוי קודם (JSON)</h3>
          <p className="mt-1 text-xs text-[#7B7468]">
            ניתן לטעון קובץ גיבוי JSON שיוצא מהמערכת — למזג עם המילון הקיים או להחליף אותו.
          </p>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleBackupFileChange}
            className="hidden"
          />

          {!pendingBackup ? (
            <button
              onClick={() => fileInputRef.current?.click()}
              className="mt-3 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium border border-[#D6CEBE] text-[#171614] hover:bg-[#FBF9F4] rounded-md transition-colors cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              בחירת קובץ גיבוי JSON
            </button>
          ) : (
            <div className="mt-3 p-4 bg-[#FBF9F4] border border-[#D6CEBE] rounded-md space-y-3">
              <div className="text-sm text-[#171614]">
                נמצא גיבוי מתאריך{' '}
                <span className="font-medium">
                  {new Date(pendingBackup.exportedAt).toLocaleDateString('he-IL')}
                </span>{' '}
                עם{' '}
                <span className="font-semibold tabular-nums">
                  {pendingBackup.entries.length}
                </span>{' '}
                ערכים. כיצד תרצה לטעון אותו?
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => {
                    onRestoreBackup(pendingBackup, 'merge');
                    setPendingBackup(null);
                    onClose();
                  }}
                  className="px-4 py-2 text-sm font-medium bg-[#163274] text-white hover:bg-[#0F2456] rounded-md cursor-pointer"
                >
                  מיזוג עם הנתונים הקיימים
                </button>
                <button
                  onClick={() => {
                    onRestoreBackup(pendingBackup, 'replace');
                    setPendingBackup(null);
                    onClose();
                  }}
                  className="px-4 py-2 text-sm font-medium bg-[#991B1B] text-white hover:bg-[#7F1D1D] rounded-md cursor-pointer"
                >
                  החלפה מלאה בגיבוי
                </button>
                <button
                  onClick={() => setPendingBackup(null)}
                  className="px-3 py-2 text-sm text-[#6B655B] hover:bg-[#EFEAE0] rounded-md cursor-pointer"
                >
                  ביטול
                </button>
              </div>
            </div>
          )}

          {restoreError && (
            <p className="mt-2 text-xs text-[#991B1B]">{restoreError}</p>
          )}
        </div>
      </div>
    </div>
  );
}
