import { Check, GitMerge, Plus, Trash2 } from 'lucide-react';
import { DictionaryEntry, ReviewItem } from '../types/dictionary';
import { formatEducationLevels } from '../core/hebrewUtils';

interface ReviewQueueViewProps {
  reviewItems: ReviewItem[];
  entries: DictionaryEntry[];
  onMergeIntoExisting: (item: ReviewItem) => void;
  onKeepAsSeparate: (item: ReviewItem) => void;
  onDismiss: (item: ReviewItem) => void;
}

export function ReviewQueueView({
  reviewItems,
  entries,
  onMergeIntoExisting,
  onKeepAsSeparate,
  onDismiss,
}: ReviewQueueViewProps) {
  const pendingItems = reviewItems.filter((item) => item.status === 'pending');
  const resolvedItems = reviewItems.filter((item) => item.status !== 'pending');

  const statusLabel = (status: ReviewItem['status']) => {
    switch (status) {
      case 'merged':
        return 'מוזג לערך קיים';
      case 'kept_separate':
        return 'נוסף כערך נפרד';
      case 'dismissed':
        return 'הוסר מתור הבדיקה';
      default:
        return 'ממתין לבדיקה';
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <div className="border-b border-[#E2DCD0] pb-5">
        <h1 className="font-dictionary text-3xl sm:text-4xl font-bold text-[#171614]">
          תור בדיקה ידנית ווריאציות כתיב
        </h1>
        <p className="mt-2 text-sm sm:text-base text-[#6B655B] max-w-2xl">
          המערכת אינה מוחקת אוטומטית וריאציות כתיב (כגון דוגמה / דוגמא או הבדלי כתיב מלא וחסר)
          ורשומות לא ודאיות. כאן ניתן להחליט האם למזג, להשאיר כערך נפרד או לדחות.
        </p>
      </div>

      {pendingItems.length === 0 ? (
        <div className="bg-[#FFFFFF] border border-[#E2DCD0] rounded-lg p-12 text-center">
          <Check className="w-8 h-8 text-[#14532D] mx-auto" />
          <h2 className="mt-3 font-dictionary text-2xl font-bold text-[#171614]">
            אין פריטים הממתינים לבדיקה
          </h2>
          <p className="mt-1.5 text-sm text-[#7B7468]">
            כל וריאציות הכתיב והרשומות הלא ודאיות טופלו.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {pendingItems.map((item) => {
            const matchedEntry = item.matchedEntryId
              ? entries.find((e) => e.id === item.matchedEntryId)
              : undefined;

            return (
              <div
                key={item.id}
                className="bg-[#FFFFFF] border border-[#E2DCD0] rounded-lg p-5 sm:p-6 space-y-4"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#EFEAE0] pb-3">
                  <div className="flex flex-wrap items-baseline gap-2.5 text-sm">
                    <span className="font-semibold text-[#8C6A2E]">{item.reasonLabel}</span>
                    <span aria-hidden="true" className="text-[#D6CEBE]">·</span>
                    <span className="text-[#6B655B]">{item.details}</span>
                  </div>
                  <span className="text-xs text-[#7B7468]">
                    מקור: {item.candidate.sourceName}
                  </span>
                </div>

                <div
                  className={`grid grid-cols-1 gap-4 ${
                    matchedEntry ? 'md:grid-cols-2' : ''
                  }`}
                >
                  {/* Incoming candidate */}
                  <div className="bg-[#FBF9F4] border border-[#EFEAE0] rounded-md p-4 space-y-1.5">
                    <div className="text-xs font-semibold text-[#7B7468]">רשומה חדשה שנקלטה</div>
                    <div className="font-dictionary text-2xl font-bold text-[#171614]">
                      {item.candidate.niqqud ?? item.candidate.word}
                    </div>
                    {item.candidate.definitionHe && (
                      <p className="text-sm text-[#292524]">{item.candidate.definitionHe}</p>
                    )}
                    {item.candidate.translationAr && (
                      <p dir="rtl" lang="ar" className="text-sm text-[#163274] font-medium">
                        {item.candidate.translationAr}
                      </p>
                    )}
                    {item.candidate.levels.length > 0 && (
                      <p className="text-xs text-[#7B7468]">
                        רמה: {formatEducationLevels(item.candidate.levels)}
                      </p>
                    )}
                    {item.candidate.rawLine && !item.candidate.definitionHe && (
                      <p className="text-xs text-[#7B7468]">שורה מקורית: {item.candidate.rawLine}</p>
                    )}
                  </div>

                  {/* Matched existing entry */}
                  {matchedEntry && (
                    <div className="bg-[#FFFFFF] border border-[#163274]/25 rounded-md p-4 space-y-1.5">
                      <div className="text-xs font-semibold text-[#163274]">
                        ערך קיים דומה במילון
                      </div>
                      <div className="font-dictionary text-2xl font-bold text-[#171614]">
                        {matchedEntry.niqqud ?? matchedEntry.word}
                      </div>
                      {matchedEntry.definitionHe && (
                        <p className="text-sm text-[#292524]">{matchedEntry.definitionHe}</p>
                      )}
                      {matchedEntry.translationAr && (
                        <p dir="rtl" lang="ar" className="text-sm text-[#163274] font-medium">
                          {matchedEntry.translationAr}
                        </p>
                      )}
                      <p className="text-xs text-[#7B7468]">
                        {formatEducationLevels(matchedEntry.levels) || 'ללא רמה'}
                        {matchedEntry.sources.length > 0
                          ? ` · מקור: ${matchedEntry.sources.join(', ')}`
                          : ''}
                      </p>
                    </div>
                  )}
                </div>

                {/* Actions */}
                <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => onDismiss(item)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm text-[#7B7468] hover:text-[#991B1B] hover:bg-[#FEF2F2] rounded-md transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    דחייה והסרה
                  </button>
                  <button
                    type="button"
                    onClick={() => onKeepAsSeparate(item)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium border border-[#D6CEBE] text-[#171614] hover:bg-[#F6F2EA] rounded-md transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    הוספה כערך נפרד
                  </button>
                  {matchedEntry && (
                    <button
                      type="button"
                      onClick={() => onMergeIntoExisting(item)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-[#163274] text-white hover:bg-[#0F2456] rounded-md transition-colors cursor-pointer"
                    >
                      <GitMerge className="w-4 h-4" />
                      מיזוג לתוך &ldquo;{matchedEntry.word}&rdquo;
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Resolved history */}
      {resolvedItems.length > 0 && (
        <div className="pt-4 space-y-3">
          <h2 className="text-sm font-semibold text-[#6B655B]">
            פריטים שטופלו ({resolvedItems.length})
          </h2>
          <div className="bg-[#FFFFFF] border border-[#E2DCD0] rounded-lg divide-y divide-[#EFEAE0] max-h-72 overflow-y-auto">
            {resolvedItems.slice(0, 50).map((item) => (
              <div
                key={item.id}
                className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-sm"
              >
                <div className="flex items-center gap-3">
                  <span className="font-dictionary font-bold text-[#171614]">
                    {item.candidate.word}
                  </span>
                  <span className="text-xs text-[#7B7468]">{item.reasonLabel}</span>
                </div>
                <span className="text-xs font-medium text-[#6B655B]">
                  {statusLabel(item.status)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
