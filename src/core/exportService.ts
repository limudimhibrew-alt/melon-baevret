import * as XLSX from 'xlsx';
import {
  DictionaryBackupPayload,
  DictionaryEntry,
  DuplicateLogItem,
  ImportReport,
  ReviewItem,
  SourceDataset,
} from '../types/dictionary';
import { formatEducationLevels } from './hebrewUtils';

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function formatDateStamp(): string {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function entryToExportRow(entry: DictionaryEntry) {
  const definitions = [entry.definitionHe, ...(entry.additionalDefinitionsHe ?? [])]
    .filter(Boolean)
    .join(' | ');
  const examples = [entry.exampleSentence, ...(entry.additionalExamples ?? [])]
    .filter(Boolean)
    .join(' | ');

  return {
    'מילה בעברית': entry.word,
    'ניקוד': entry.niqqud ?? '',
    'חלק הדיבור': entry.partOfSpeech ?? '',
    'צורת רבים': entry.plural ?? '',
    'פירוש בעברית': definitions,
    'תרגום לערבית': entry.translationAr ?? '',
    'מילים נרדפות': (entry.synonyms ?? []).join(', '),
    'הפכים': (entry.antonyms ?? []).join(', '),
    'צירופים': (entry.collocations ?? []).join(' • '),
    'משפט לדוגמה': examples,
    'רמת לימוד': formatEducationLevels(entry.levels),
    'כיתות': (entry.grades ?? []).join(', '),
    'ליבה/מורחב': entry.curriculumTier ?? '',
    'עולם תוכן': (entry.contentDomains ?? []).join(', '),
    'מקור המילה': entry.sources.join(', '),
  };
}

/** Export dictionary to Excel (.xlsx) with RTL sheet direction */
export function exportToExcel(entries: DictionaryEntry[], filenamePrefix = 'hebrew-dictionary') {
  const rows = entries.map(entryToExportRow);
  const ws = XLSX.utils.json_to_sheet(rows);

  // Set RTL view & comfortable column widths
  ws['!views'] = [{ RTL: true }];
  ws['!cols'] = [
    { wch: 18 },
    { wch: 18 },
    { wch: 16 },
    { wch: 16 },
    { wch: 42 },
    { wch: 24 },
    { wch: 24 },
    { wch: 18 },
    { wch: 30 },
    { wch: 44 },
    { wch: 22 },
    { wch: 12 },
    { wch: 14 },
    { wch: 26 },
    { wch: 32 },
  ];

  const wb = XLSX.utils.book_new();
  wb.Workbook = { Views: [{ RTL: true }] };
  XLSX.utils.book_append_sheet(wb, ws, 'מילון אוצר המילים');

  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerDownload(blob, `${filenamePrefix}-${formatDateStamp()}.xlsx`);
}

/** Export dictionary to CSV with UTF-8 BOM for proper Hebrew/Arabic display in Excel */
export function exportToCsv(entries: DictionaryEntry[], filenamePrefix = 'hebrew-dictionary') {
  const rows = entries.map(entryToExportRow);
  const ws = XLSX.utils.json_to_sheet(rows);
  const csv = XLSX.utils.sheet_to_csv(ws);
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(blob, `${filenamePrefix}-${formatDateStamp()}.csv`);
}

/** Export complete JSON backup including entries, review queue, duplicate logs, and import reports */
export function exportToJsonBackup(payload: {
  entries: DictionaryEntry[];
  reviewItems: ReviewItem[];
  duplicateLogs: DuplicateLogItem[];
  importReports: ImportReport[];
  datasets: SourceDataset[];
}) {
  const backup: DictionaryBackupPayload = {
    schemaVersion: 1,
    appName: 'המילון הדיגיטלי לעברית | מילון אוצר המילים',
    exportedAt: new Date().toISOString(),
    ...payload,
  };
  const blob = new Blob([JSON.stringify(backup, null, 2)], {
    type: 'application/json;charset=utf-8;',
  });
  triggerDownload(blob, `hebrew-dictionary-backup-${formatDateStamp()}.json`);
}

/** Parse and validate an uploaded JSON backup file */
export async function parseJsonBackup(file: File): Promise<DictionaryBackupPayload> {
  const text = await file.text();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('הקובץ אינו קובץ JSON תקין.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('מבנה הגיבוי אינו תקין.');
  }

  const obj = parsed as Partial<DictionaryBackupPayload>;
  if (!Array.isArray(obj.entries)) {
    throw new Error('לא נמצאה רשימת ערכי מילון (entries) בקובץ הגיבוי.');
  }

  return {
    schemaVersion: 1,
    appName: obj.appName ?? 'המילון הדיגיטלי לעברית | מילון אוצר המילים',
    exportedAt: obj.exportedAt ?? new Date().toISOString(),
    entries: obj.entries,
    reviewItems: Array.isArray(obj.reviewItems) ? obj.reviewItems : [],
    duplicateLogs: Array.isArray(obj.duplicateLogs) ? obj.duplicateLogs : [],
    importReports: Array.isArray(obj.importReports) ? obj.importReports : [],
    datasets: Array.isArray(obj.datasets) ? obj.datasets : [],
  };
}

/** Download a clean RTL Excel template for educators to prepare vocabulary lists */
export function downloadExcelTemplate() {
  const sampleRows = [
    {
      'מילה בעברית': 'דוגמה (יש למחוק שורה זו)',
      'ניקוד': 'דּוּגְמָה',
      'חלק הדיבור': 'שם עצם',
      'פירוש בעברית': 'מקרה פרטי הממחיש רעיון או כלל כללי',
      'תרגום לערבית': 'مثال',
      'מילים נרדפות': 'מופת, המחשה',
      'משפט לדוגמה': 'המורה הציגה דוגמה ברורה לפתרון השאלה.',
      'רמת לימוד': 'חטיבת ביניים',
    },
  ];
  const ws = XLSX.utils.json_to_sheet(sampleRows);
  ws['!views'] = [{ RTL: true }];
  ws['!cols'] = [
    { wch: 24 },
    { wch: 16 },
    { wch: 14 },
    { wch: 36 },
    { wch: 18 },
    { wch: 22 },
    { wch: 38 },
    { wch: 18 },
  ];
  const wb = XLSX.utils.book_new();
  wb.Workbook = { Views: [{ RTL: true }] };
  XLSX.utils.book_append_sheet(wb, ws, 'תבנית מאגר מילים');
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerDownload(blob, 'template-hebrew-vocabulary.xlsx');
}
