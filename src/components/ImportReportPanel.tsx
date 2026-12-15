import { HEBREW_ALPHABET, HebrewLetter, ImportReport } from '../types/dictionary';
import { formatEducationLevels } from '../core/hebrewUtils';

interface ImportReportPanelProps {
  report: ImportReport;
  onJumpToLetter?: (letter: HebrewLetter) => void;
  titlePrefix?: string;
}

export function ImportReportPanel({
  report,
  onJumpToLetter,
  titlePrefix = 'דוח סיכום איחוד',
}: ImportReportPanelProps) {
  const formattedDate = new Date(report.createdAt).toLocaleString('he-IL', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const maxLetterCount = Math.max(
    1,
    ...HEBREW_ALPHABET.map((l) => report.letterDistribution[l] ?? 0)
  );

  const levelTotal =
    report.levelDistribution.middleOnly +
    report.levelDistribution.highOnly +
    report.levelDistribution.both +
    report.levelDistribution.unspecified;

  const pct = (val: number) => (levelTotal > 0 ? Math.round((val / levelTotal) * 100) : 0);

  return (
    <div className="bg-[#FFFFFF] border border-[#E2DCD0] rounded-xl p-6 sm:p-7 space-y-7 shadow-[0_1px_2px_rgba(23,22,20,0.03)]">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#ECE6DA] pb-4">
        <h3 className="font-dictionary text-2xl font-bold text-[#171614]">
          {titlePrefix}
        </h3>
        <span className="text-xs text-[#7B7468] tabular-nums">{formattedDate}</span>
      </div>

      {/* Headline KPI strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-6">
        <div>
          <div className="text-xs text-[#7B7468]">מאגרים מאוחדים</div>
          <div className="mt-1 font-dictionary text-3xl font-bold text-[#171614] tabular-nums">
            {report.filesCount}
          </div>
        </div>
        <div>
          <div className="text-xs text-[#7B7468]">מילים שנקלטו</div>
          <div className="mt-1 font-dictionary text-3xl font-bold text-[#171614] tabular-nums">
            {report.totalExtractedWords}
          </div>
        </div>
        <div>
          <div className="text-xs text-[#7B7468]">ערכים ייחודיים במילון</div>
          <div className="mt-1 font-dictionary text-3xl font-bold text-[#163274] tabular-nums">
            {report.totalUniqueAfterMerge}
          </div>
        </div>
        <div>
          <div className="text-xs text-[#7B7468]">כפילויות שמוזגו / הוסרו</div>
          <div className="mt-1 font-dictionary text-3xl font-bold text-[#14532D] tabular-nums">
            {report.duplicatesRemoved}
          </div>
        </div>
        <div>
          <div className="text-xs text-[#7B7468]">ממתינים לבדיקה ידנית</div>
          <div className="mt-1 font-dictionary text-3xl font-bold text-[#8C6A2E] tabular-nums">
            {report.reviewItemsCreated}
          </div>
        </div>
      </div>

      {/* Per-file breakdown */}
      {report.fileStats.length > 0 && (
        <div>
          <h4 className="text-sm font-semibold text-[#171614] mb-3">פירוט לפי מאגר</h4>
          <div className="overflow-x-auto border border-[#ECE6DA] rounded-lg">
            <table className="w-full text-sm text-right">
              <thead className="bg-[#FBF9F4] text-xs text-[#6B655B] border-b border-[#ECE6DA]">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">שם המאגר</th>
                  <th className="py-2.5 px-4 font-semibold">פורמט</th>
                  <th className="py-2.5 px-4 font-semibold">רמת לימוד</th>
                  <th className="py-2.5 px-4 font-semibold">מילים שחולצו</th>
                  <th className="py-2.5 px-4 font-semibold">סטטוס</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECE6DA]">
                {report.fileStats.map((fs, i) => (
                  <tr key={i}>
                    <td className="py-2.5 px-4 font-medium text-[#171614]">{fs.fileName}</td>
                    <td className="py-2.5 px-4 text-[#6B655B] font-mono text-xs">
                      {fs.fileType.toUpperCase()}
                    </td>
                    <td className="py-2.5 px-4 text-[#6B655B]">
                      {formatEducationLevels(fs.defaultLevels) || 'ללא ציון'}
                    </td>
                    <td className="py-2.5 px-4 tabular-nums font-medium text-[#171614]">
                      {fs.extractedCount}
                    </td>
                    <td className="py-2.5 px-4 text-xs">
                      {fs.error ? (
                        <span className="text-[#991B1B] font-medium">{fs.error}</span>
                      ) : (
                        <span className="text-[#14532D] font-medium">נקלט בהצלחה</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Education Level Distribution */}
      <div>
        <h4 className="text-sm font-semibold text-[#171614] mb-3">התפלגות לפי רמות לימוד</h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'חטיבת ביניים בלבד', val: report.levelDistribution.middleOnly, color: 'bg-[#163274]' },
            { label: 'חטיבה עליונה בלבד', val: report.levelDistribution.highOnly, color: 'bg-[#3B5BA5]' },
            { label: 'משותף לביניים ועליונה', val: report.levelDistribution.both, color: 'bg-[#14532D]' },
            { label: 'לא צוינה רמה', val: report.levelDistribution.unspecified, color: 'bg-[#A8A29E]' },
          ].map((item) => (
            <div key={item.label} className="space-y-1.5">
              <div className="flex items-baseline justify-between text-xs gap-2">
                <span className="text-[#6B655B]">{item.label}</span>
                <span className="tabular-nums font-semibold text-[#171614] whitespace-nowrap">
                  {item.val} ({pct(item.val)}%)
                </span>
              </div>
              <div className="h-2 bg-[#F3EFE6] rounded-full overflow-hidden">
                <div
                  className={`h-full ${item.color} transition-all`}
                  style={{ width: `${pct(item.val)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Letter Distribution */}
      <div>
        <h4 className="text-sm font-semibold text-[#171614] mb-3">
          התפלגות המילים לפי אותיות האלף-בית העברי
        </h4>
        <div className="grid grid-cols-11 lg:grid-cols-22 gap-1.5 items-end pt-2">
          {HEBREW_ALPHABET.map((letter) => {
            const count = report.letterDistribution[letter] ?? 0;
            const heightPct = count > 0 ? Math.max(12, Math.round((count / maxLetterCount) * 100)) : 4;
            return (
              <button
                key={letter}
                type="button"
                onClick={() => onJumpToLetter?.(letter)}
                title={`האות ${letter}: ${count} ערכים`}
                className="flex flex-col items-center gap-1 group cursor-pointer focus:outline-none"
              >
                <span className="text-[10px] text-[#7B7468] tabular-nums">{count}</span>
                <div className="w-full h-16 flex items-end justify-center">
                  <div
                    className={`w-full max-w-[20px] rounded-t transition-colors ${
                      count > 0
                        ? 'bg-[#163274]/80 group-hover:bg-[#163274]'
                        : 'bg-[#EFEAE0]'
                    }`}
                    style={{ height: `${heightPct}%` }}
                  />
                </div>
                <span className="font-dictionary text-sm font-bold text-[#171614] group-hover:text-[#163274]">
                  {letter}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
