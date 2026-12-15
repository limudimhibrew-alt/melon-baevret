import { Bookmark, Pencil, Trash2, X } from 'lucide-react';
import { useEffect } from 'react';
import { DictionaryEntry } from '../types/dictionary';
import { formatEducationLevels } from '../core/hebrewUtils';
import { SpeakButton } from './SpeakButton';

interface EntryDetailModalProps {
  entry: DictionaryEntry | null;
  isAdmin?: boolean;
  isSaved?: boolean;
  onToggleSave?: (entry: DictionaryEntry) => void;
  onSearchTerm?: (term: string) => void;
  onClose: () => void;
  onEdit: (entry: DictionaryEntry) => void;
  onDelete: (entry: DictionaryEntry) => void;
  onAudioError?: (message: string) => void;
}

export function EntryDetailModal({
  entry,
  isAdmin = false,
  isSaved = false,
  onToggleSave,
  onSearchTerm,
  onClose,
  onEdit,
  onDelete,
  onAudioError,
}: EntryDetailModalProps) {
  useEffect(() => {
    if (!entry) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [entry, onClose]);

  if (!entry) return null;

  const allDefinitions = [
    entry.definitionHe,
    ...(entry.additionalDefinitionsHe ?? []),
  ].filter(Boolean) as string[];

  const allExamples = [
    entry.exampleSentence,
    ...(entry.additionalExamples ?? []),
  ].filter(Boolean) as string[];

  const hasSynonyms = Boolean(entry.synonyms && entry.synonyms.length > 0);
  const hasBothDefAndAr = allDefinitions.length > 0 && Boolean(entry.translationAr);

  const levelLabel = formatEducationLevels(entry.levels);
  const formattedUpdated = new Date(entry.updatedAt).toLocaleDateString('he-IL', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-[#171614]/40 backdrop-blur-[3px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="entry-detail-title"
      onClick={onClose}
    >
      <div
        className="bg-[#FFFFFF] border border-[#E2DCD0] rounded-xl max-w-2xl w-full max-h-[88vh] overflow-y-auto shadow-[0_24px_60px_rgba(23,22,20,0.16)] animate-subtle-fade"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Serene Alabaster Editorial Header Band */}
        <div className="bg-gradient-to-b from-[#FAF7F1] to-[#F6F2EA]/75 border-b border-[#E2DCD0] px-6 sm:px-9 pt-7 pb-6">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-[#8C6A2E] tracking-[0.14em] mb-2">
                ערך מילוני · האות {entry.firstLetter}
              </p>
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <h2
                  id="entry-detail-title"
                  className="font-dictionary text-4xl sm:text-[3.1rem] font-bold text-[#171614] leading-[1.12] tracking-[-0.015em]"
                >
                  {entry.niqqud ?? entry.word}
                </h2>
                {entry.partOfSpeech && (
                  <span className="text-[15px] font-medium text-[#163274]">
                    {entry.partOfSpeech}
                  </span>
                )}
              </div>
              {entry.niqqud && entry.niqqud !== entry.word && (
                <p className="mt-1.5 text-sm text-[#7B7468]">כתיב ללא ניקוד: {entry.word}</p>
              )}

              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                <SpeakButton
                  audioKey={`modal-word:${entry.id}`}
                  word={entry.word}
                  niqqud={entry.niqqud}
                  label="האזנה להגייה"
                  onError={onAudioError}
                />

                {onToggleSave && (
                  <button
                    type="button"
                    onClick={() => onToggleSave(entry)}
                    aria-pressed={isSaved}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors duration-150 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#163274] ${
                      isSaved
                        ? 'border-[#C9B792] bg-[#F5EFE2] text-[#6E5221]'
                        : 'border-[#DDD5C7] bg-white text-[#544E45] hover:bg-[#F6F2EA] hover:text-[#171614]'
                    }`}
                  >
                    <Bookmark className={`w-3.5 h-3.5 ${isSaved ? 'fill-[#8C6A2E] text-[#8C6A2E]' : ''}`} />
                    <span>{isSaved ? 'שמור ב„המילים שלי”' : 'שמירה ב„המילים שלי”'}</span>
                  </button>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="סגור חלונית"
              className="p-2 text-[#7B7468] hover:text-[#171614] hover:bg-[#EAE3D5]/70 rounded-lg transition-colors duration-200 cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#163274]"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="px-6 sm:px-9 py-7 space-y-6">
          {/* Calm 2-column Hebrew Definition / Arabic Translation display */}
          {(allDefinitions.length > 0 || entry.translationAr) && (
            <div
              className={
                hasBothDefAndAr
                  ? 'grid grid-cols-1 sm:grid-cols-[1.35fr_1fr] gap-6 sm:gap-8'
                  : 'space-y-6'
              }
            >
              {allDefinitions.length > 0 && (
                <section>
                  <h3 className="text-[11px] font-semibold text-[#8C6A2E] tracking-[0.12em] mb-2">
                    פירוש בעברית
                  </h3>
                  {allDefinitions.length === 1 ? (
                    <p className="text-[17.5px] leading-[1.72] text-[#171614]">
                      {allDefinitions[0]}
                    </p>
                  ) : (
                    <ol className="list-decimal list-inside space-y-2 text-[17.5px] leading-[1.72] text-[#171614]">
                      {allDefinitions.map((d, i) => (
                        <li key={i}>{d}</li>
                      ))}
                    </ol>
                  )}
                </section>
              )}

              {entry.translationAr && (
                <section
                  className={
                    hasBothDefAndAr
                      ? 'sm:border-r sm:border-[#ECE6DA] sm:pr-7 flex flex-col justify-start'
                      : ''
                  }
                >
                  <h3 className="text-[11px] font-semibold text-[#8C6A2E] tracking-[0.12em] mb-2">
                    תרגום לערבית
                  </h3>
                  <p dir="rtl" lang="ar" className="text-2xl font-semibold text-[#163274] leading-snug">
                    {entry.translationAr}
                  </p>
                </section>
              )}
            </div>
          )}

          {/* Lexical relations grouped calmly with top hairline */}
          {(entry.plural ||
            hasSynonyms ||
            (entry.antonyms && entry.antonyms.length > 0) ||
            (entry.collocations && entry.collocations.length > 0)) && (
            <div className="pt-5 border-t border-[#ECE6DA] space-y-4">
              {entry.plural && (
                <section>
                  <h3 className="text-[11px] font-semibold text-[#7B7468] tracking-[0.08em] mb-1">
                    צורת רבים
                  </h3>
                  <p className="text-base text-[#171614]">{entry.plural}</p>
                </section>
              )}

              {hasSynonyms && (
                <section>
                  <h3 className="text-[11px] font-semibold text-[#7B7468] tracking-[0.08em] mb-1">
                    מילים נרדפות בעברית
                  </h3>
                  <p className="text-[15.5px] text-[#2A2723] leading-relaxed">
                    {entry.synonyms!.map((syn, idx) => (
                      <span key={idx}>
                        {idx > 0 && (
                          <span aria-hidden="true" className="text-[#C8C0B2] mx-2">
                            ·
                          </span>
                        )}
                        {onSearchTerm ? (
                          <button
                            type="button"
                            onClick={() => onSearchTerm(syn)}
                            title={`חיפוש „${syn}” במילון`}
                            className="text-[#2A2723] hover:text-[#163274] underline decoration-[#D6CEBE] hover:decoration-[#163274] underline-offset-4 transition-colors duration-150 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#163274] rounded"
                          >
                            {syn}
                          </button>
                        ) : (
                          syn
                        )}
                      </span>
                    ))}
                  </p>
                </section>
              )}

              {entry.antonyms && entry.antonyms.length > 0 && (
                <section>
                  <h3 className="text-[11px] font-semibold text-[#7B7468] tracking-[0.08em] mb-1">
                    הפכים
                  </h3>
                  <p className="text-[15.5px] text-[#2A2723] leading-relaxed">
                    {entry.antonyms.map((ant, idx) => (
                      <span key={idx}>
                        {idx > 0 && (
                          <span aria-hidden="true" className="text-[#C8C0B2] mx-2">
                            ·
                          </span>
                        )}
                        {onSearchTerm ? (
                          <button
                            type="button"
                            onClick={() => onSearchTerm(ant)}
                            title={`חיפוש „${ant}” במילון`}
                            className="text-[#2A2723] hover:text-[#163274] underline decoration-[#D6CEBE] hover:decoration-[#163274] underline-offset-4 transition-colors duration-150 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#163274] rounded"
                          >
                            {ant}
                          </button>
                        ) : (
                          ant
                        )}
                      </span>
                    ))}
                  </p>
                </section>
              )}

              {entry.collocations && entry.collocations.length > 0 && (
                <section>
                  <h3 className="text-[11px] font-semibold text-[#7B7468] tracking-[0.08em] mb-1">
                    צירופים נפוצים
                  </h3>
                  <p className="text-[15.5px] text-[#2A2723] leading-relaxed">
                    {entry.collocations.map((col, idx) => (
                      <span key={idx}>
                        {idx > 0 && (
                          <span aria-hidden="true" className="text-[#C8C0B2] mx-2">
                            ·
                          </span>
                        )}
                        {col}
                      </span>
                    ))}
                  </p>
                </section>
              )}
            </div>
          )}

          {/* Serene pull-quote examples (zero nested boxes) */}
          {allExamples.length > 0 && (
            <section>
              <h3 className="text-[11px] font-semibold text-[#8C6A2E] tracking-[0.12em] mb-2">
                משפטים לדוגמה
              </h3>
              <div className="divide-y divide-[#ECE6DA] border-y border-[#ECE6DA]">
                {allExamples.map((ex, idx) => (
                  <div
                    key={idx}
                    className="flex items-start justify-between gap-4 py-3.5"
                  >
                    <p className="font-dictionary text-[17px] leading-[1.68] text-[#3A352E]">
                      ״{ex}״
                    </p>
                    <SpeakButton
                      audioKey={`modal-ex:${entry.id}:${idx}`}
                      word={entry.word}
                      example={ex}
                      mode="example"
                      size="sm"
                      onError={onAudioError}
                      className="bg-[#FAF7F1] shrink-0"
                    />
                  </div>
                ))}
              </div>
            </section>
          )}

          {entry.notes && (
            <section>
              <h3 className="text-[11px] font-semibold text-[#7B7468] tracking-[0.08em] mb-1">
                הערות עריכה
              </h3>
              <p className="text-sm text-[#544E45] leading-relaxed">{entry.notes}</p>
            </section>
          )}

          {/* Crisp archival metadata ledger */}
          <dl className="pt-5 border-t border-[#ECE6DA] grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4 text-sm">
            {levelLabel && (
              <div>
                <dt className="text-[11px] text-[#7B7468] tracking-[0.04em]">רמת לימוד</dt>
                <dd className="mt-0.5 font-medium text-[#171614]">{levelLabel}</dd>
              </div>
            )}
            {entry.grades && entry.grades.length > 0 && (
              <div>
                <dt className="text-[11px] text-[#7B7468] tracking-[0.04em]">כיתות</dt>
                <dd className="mt-0.5 font-medium text-[#171614]">
                  {entry.grades.map((g) => `${g}׳`).join(', ')}
                </dd>
              </div>
            )}
            {entry.curriculumTier && (
              <div>
                <dt className="text-[11px] text-[#7B7468] tracking-[0.04em]">
                  סיווג תוכנית לימודים
                </dt>
                <dd className="mt-0.5 font-medium text-[#171614]">{entry.curriculumTier}</dd>
              </div>
            )}
            {entry.contentDomains && entry.contentDomains.length > 0 && (
              <div>
                <dt className="text-[11px] text-[#7B7468] tracking-[0.04em]">עולם תוכן</dt>
                <dd className="mt-0.5 font-medium text-[#171614]">
                  {entry.contentDomains.join(', ')}
                </dd>
              </div>
            )}
            {entry.sources.length > 0 && (
              <div className="sm:col-span-2">
                <dt className="text-[11px] text-[#7B7468] tracking-[0.04em]">מקור המילה</dt>
                <dd className="mt-0.5 font-medium text-[#171614]">
                  {entry.sources.join(', ')}
                </dd>
              </div>
            )}
            <div>
              <dt className="text-[11px] text-[#7B7468] tracking-[0.04em]">אות אלפביתית</dt>
              <dd className="mt-0.5 font-dictionary font-bold text-[#171614]">
                {entry.firstLetter}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-[#7B7468] tracking-[0.04em]">עודכן לאחרונה</dt>
              <dd className="mt-0.5 text-[#544E45] tabular-nums">{formattedUpdated}</dd>
            </div>
          </dl>
        </div>

        {/* Footer actions */}
        <div
          className={`px-6 sm:px-9 py-4 bg-[#FAF7F1]/70 border-t border-[#E2DCD0] flex items-center gap-3 ${
            isAdmin ? 'justify-between' : 'justify-end'
          }`}
        >
          {isAdmin && (
            <button
              type="button"
              onClick={() => onDelete(entry)}
              className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium text-[#991B1B] hover:bg-[#991B1B]/8 rounded-lg transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              מחיקת ערך
            </button>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-[#6B655B] hover:text-[#171614] hover:bg-[#EFEAE0] rounded-lg transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#163274]"
            >
              סגירה
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => onEdit(entry)}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[#163274] text-white hover:bg-[#0F2456] rounded-lg transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#163274] focus-visible:ring-offset-2"
              >
                <Pencil className="w-4 h-4" />
                עריכה
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
