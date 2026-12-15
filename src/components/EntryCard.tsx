import { ArrowLeft, Bookmark, Pencil } from 'lucide-react';
import { ReactNode } from 'react';
import { DictionaryEntry } from '../types/dictionary';
import { formatEducationLevels } from '../core/hebrewUtils';
import { SpeakButton } from './SpeakButton';

interface EntryCardProps {
  entry: DictionaryEntry;
  searchQuery?: string;
  isAdmin?: boolean;
  isSaved?: boolean;
  onToggleSave?: (entry: DictionaryEntry) => void;
  onSearchTerm?: (term: string) => void;
  onSelect: (entry: DictionaryEntry) => void;
  onEdit: (entry: DictionaryEntry) => void;
  onAudioError?: (message: string) => void;
}

const NIQQUD_REGEX = /[\u0591-\u05C7\u064B-\u065F\u0670]/;

/**
 * Safely highlights matching search tokens inside Hebrew (with or without niqqud)
 * or Arabic text using pure React nodes and the calm archival bronze wash.
 */
function highlightMatch(text: string, query?: string): ReactNode {
  const trimmed = query?.trim();
  if (!trimmed || !text) return text;

  const tokens = Array.from(
    new Set(
      trimmed
        .split(/\s+/)
        .map((t) => t.replace(/[\u0591-\u05C7\u064B-\u065F\u0670]/g, '').toLowerCase())
        .filter((t) => t.length >= 2)
    )
  ).sort((a, b) => b.length - a.length);

  if (tokens.length === 0) return text;

  // Build stripped text plus map from stripped index -> original character range
  const chars = Array.from(text);
  const strippedChars: string[] = [];
  const origIndices: number[] = [];

  for (let i = 0; i < chars.length; i++) {
    if (!NIQQUD_REGEX.test(chars[i])) {
      strippedChars.push(chars[i].toLowerCase());
      origIndices.push(i);
    }
  }
  const stripped = strippedChars.join('');

  // Collect non-overlapping match intervals on the stripped string
  const intervals: Array<[number, number]> = [];
  for (const token of tokens) {
    let from = 0;
    while (from < stripped.length) {
      const idx = stripped.indexOf(token, from);
      if (idx === -1) break;
      const end = idx + token.length;
      const overlaps = intervals.some(([s, e]) => idx < e && end > s);
      if (!overlaps) {
        intervals.push([idx, end]);
      }
      from = end;
    }
  }

  if (intervals.length === 0) return text;
  intervals.sort((a, b) => a[0] - b[0]);

  const nodes: ReactNode[] = [];
  let cursor = 0;

  intervals.forEach(([sStart, sEnd], idx) => {
    const oStart = origIndices[sStart];
    // Include trailing niqqud attached to the last matched base letter
    let oEnd = origIndices[sEnd - 1] + 1;
    while (oEnd < chars.length && NIQQUD_REGEX.test(chars[oEnd])) {
      oEnd++;
    }

    if (oStart > cursor) {
      nodes.push(chars.slice(cursor, oStart).join(''));
    }
    nodes.push(
      <mark key={`${oStart}-${idx}`} className="calm-highlight">
        {chars.slice(oStart, oEnd).join('')}
      </mark>
    );
    cursor = oEnd;
  });

  if (cursor < chars.length) {
    nodes.push(chars.slice(cursor).join(''));
  }

  return nodes;
}

/**
 * Museum-editorial Hebrew dictionary entry layout.
 * Clear typographic hierarchy, calm audio playback button, Arabic translation,
 * synonyms, hairline pull-quote examples, safe search highlighting, and zero pill clutter.
 */
export function EntryCard({
  entry,
  searchQuery,
  isAdmin = false,
  isSaved = false,
  onToggleSave,
  onSearchTerm,
  onSelect,
  onEdit,
  onAudioError,
}: EntryCardProps) {
  const levelLabel = formatEducationLevels(entry.levels);
  const allDefinitions = [
    entry.definitionHe,
    ...(entry.additionalDefinitionsHe ?? []),
  ].filter(Boolean) as string[];

  const allExamples = [
    entry.exampleSentence,
    ...(entry.additionalExamples ?? []),
  ].filter(Boolean) as string[];

  const hasSynonyms = Boolean(entry.synonyms && entry.synonyms.length > 0);
  const hasAntonyms = Boolean(entry.antonyms && entry.antonyms.length > 0);
  const hasCollocations = Boolean(entry.collocations && entry.collocations.length > 0);
  const hasGrades = Boolean(entry.grades && entry.grades.length > 0);
  const hasDomains = Boolean(entry.contentDomains && entry.contentDomains.length > 0);
  const hasSources = Boolean(entry.sources && entry.sources.length > 0);

  const gradeLabel = hasGrades
    ? entry.grades!.length === 1
      ? `כיתה ${entry.grades![0]}׳`
      : `כיתות ${entry.grades!.map((g) => `${g}׳`).join(', ')}`
    : '';

  const metaParts: string[] = [];
  if (levelLabel) metaParts.push(levelLabel);
  if (gradeLabel) metaParts.push(gradeLabel);
  if (entry.curriculumTier) metaParts.push(entry.curriculumTier);
  if (hasDomains) metaParts.push(entry.contentDomains!.join(', '));

  return (
    <article className="group bg-[#FFFFFF] border-b border-[#ECE6DA] last:border-b-0 py-7 sm:py-8 px-5 sm:px-9 transition-colors duration-200 hover:bg-[#FCFBF8] focus-within:bg-[#FCFBF8]">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3.5 sm:gap-4 min-w-0 flex-1">
          {/* Audio pronunciation button directly beside headword */}
          <div className="pt-1.5 shrink-0">
            <SpeakButton
              audioKey={`word:${entry.id}`}
              word={entry.word}
              niqqud={entry.niqqud}
              size="md"
              onError={onAudioError}
            />
          </div>

          <button
            type="button"
            onClick={() => onSelect(entry)}
            className="text-right min-w-0 flex-1 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#163274] focus-visible:ring-offset-2 rounded"
          >
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h3 className="font-dictionary text-[1.95rem] sm:text-[2.25rem] font-bold text-[#171614] leading-[1.18] tracking-[-0.012em] group-hover:text-[#163274] transition-colors duration-200">
                {highlightMatch(entry.niqqud ?? entry.word, searchQuery)}
              </h3>
              {entry.niqqud && entry.niqqud !== entry.word && (
                <span className="text-[13.5px] text-[#8C8477] font-normal">
                  ({highlightMatch(entry.word, searchQuery)})
                </span>
              )}
              {entry.partOfSpeech && (
                <span className="text-[13.5px] font-medium text-[#163274]/90">
                  {entry.partOfSpeech}
                </span>
              )}
              {entry.plural && (
                <span className="text-[13.5px] text-[#7B7468]">
                  רבים: <span className="text-[#3C3831]">{entry.plural}</span>
                </span>
              )}
            </div>
          </button>
        </div>

        {/* Quiet utility actions */}
        <div className="flex items-center gap-1.5 shrink-0 pt-1.5">
          <button
            type="button"
            onClick={() => onSelect(entry)}
            className="hidden sm:inline-flex items-center gap-1 text-xs font-medium text-[#8C8477] opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:text-[#163274] transition-all duration-200 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#163274] rounded px-1.5 py-1"
          >
            <span>לפרטים</span>
            <ArrowLeft className="w-3.5 h-3.5 transition-transform duration-200 group-hover:-translate-x-0.5" />
          </button>

          {onToggleSave && (
            <button
              type="button"
              onClick={() => onToggleSave(entry)}
              aria-label={
                isSaved
                  ? `הסרת ${entry.word} מ„המילים שלי”`
                  : `שמירת ${entry.word} ב„המילים שלי”`
              }
              aria-pressed={isSaved}
              title={isSaved ? 'שמור ב„המילים שלי”' : 'שמירה ב„המילים שלי”'}
              className={`p-2 rounded-lg transition-all duration-150 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#163274] ${
                isSaved
                  ? 'text-[#8C6A2E] hover:bg-[#F5EFE2]'
                  : 'text-[#B2AA9C] hover:text-[#8C6A2E] hover:bg-[#F6F2EA]'
              }`}
            >
              <Bookmark className={`w-4 h-4 ${isSaved ? 'fill-[#8C6A2E]' : ''}`} />
            </button>
          )}

          {isAdmin && (
            <button
              type="button"
              onClick={() => onEdit(entry)}
              aria-label={`עריכת הערך ${entry.word}`}
              title="עריכת ערך"
              className="p-2 text-[#A29B8E] opacity-75 sm:opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-[#163274] hover:bg-[#F3EFE6] rounded-md transition-all duration-200 cursor-pointer shrink-0"
            >
              <Pencil className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Body indented cleanly beneath headword */}
      <div className="mt-3.5 sm:pr-[52px] space-y-3">
        {/* Definitions */}
        {allDefinitions.length > 0 && (
          <div className="max-w-[66ch] space-y-1.5">
            {allDefinitions.length === 1 ? (
              <p className="text-[16px] leading-[1.72] text-[#2A2723]">
                {highlightMatch(allDefinitions[0], searchQuery)}
              </p>
            ) : (
              <ol className="list-decimal list-inside space-y-1.5 text-[16px] leading-[1.72] text-[#2A2723]">
                {allDefinitions.map((def, idx) => (
                  <li key={idx}>{highlightMatch(def, searchQuery)}</li>
                ))}
              </ol>
            )}
          </div>
        )}

        {/* Arabic translation line */}
        {entry.translationAr && (
          <div className="flex flex-wrap items-baseline gap-2.5 text-[15.5px]">
            <span className="text-[11px] font-semibold text-[#8C6A2E] tracking-[0.06em]">
              ערבית
            </span>
            <span dir="rtl" lang="ar" className="text-[#163274] font-semibold leading-relaxed">
              {highlightMatch(entry.translationAr, searchQuery)}
            </span>
          </div>
        )}

        {/* Synonyms, Antonyms & Collocations */}
        {(hasSynonyms || hasAntonyms || hasCollocations) && (
          <div className="pt-0.5 space-y-1.5 text-[14.5px] text-[#3F3B34] max-w-[66ch]">
            {hasSynonyms && (
              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                <span className="text-[11px] font-semibold text-[#7B7468] tracking-[0.04em]">
                  נרדפות
                </span>
                <span>
                  {entry.synonyms!.map((syn, idx) => (
                    <span key={idx}>
                      {idx > 0 && (
                        <span aria-hidden="true" className="text-[#C8C0B2] mx-1.5">
                          ·
                        </span>
                      )}
                      {onSearchTerm ? (
                        <button
                          type="button"
                          onClick={() => onSearchTerm(syn)}
                          title={`חיפוש „${syn}” במילון`}
                          className="text-[#3F3B34] hover:text-[#163274] underline decoration-transparent hover:decoration-[#163274]/60 underline-offset-4 transition-colors duration-150 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#163274] rounded"
                        >
                          {highlightMatch(syn, searchQuery)}
                        </button>
                      ) : (
                        highlightMatch(syn, searchQuery)
                      )}
                    </span>
                  ))}
                </span>
              </div>
            )}
            {hasAntonyms && (
              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                <span className="text-[11px] font-semibold text-[#7B7468] tracking-[0.04em]">
                  הפכים
                </span>
                <span>
                  {entry.antonyms!.map((ant, idx) => (
                    <span key={idx}>
                      {idx > 0 && (
                        <span aria-hidden="true" className="text-[#C8C0B2] mx-1.5">
                          ·
                        </span>
                      )}
                      {onSearchTerm ? (
                        <button
                          type="button"
                          onClick={() => onSearchTerm(ant)}
                          title={`חיפוש „${ant}” במילון`}
                          className="text-[#3F3B34] hover:text-[#163274] underline decoration-transparent hover:decoration-[#163274]/60 underline-offset-4 transition-colors duration-150 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#163274] rounded"
                        >
                          {highlightMatch(ant, searchQuery)}
                        </button>
                      ) : (
                        highlightMatch(ant, searchQuery)
                      )}
                    </span>
                  ))}
                </span>
              </div>
            )}
            {hasCollocations && (
              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                <span className="text-[11px] font-semibold text-[#7B7468] tracking-[0.04em]">
                  צירופים
                </span>
                <span>
                  {entry.collocations!.map((col, idx) => (
                    <span key={idx}>
                      {idx > 0 && (
                        <span aria-hidden="true" className="text-[#C8C0B2] mx-1.5">
                          ·
                        </span>
                      )}
                      {highlightMatch(col, searchQuery)}
                    </span>
                  ))}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Example sentence(s) styled as serene hairline pull-quotes (no nested boxes) */}
        {allExamples.length > 0 && (
          <div className="pt-1.5 max-w-[66ch] divide-y divide-[#ECE6DA] border-y border-[#ECE6DA]/85">
            {allExamples.map((ex, idx) => (
              <div
                key={idx}
                className="flex items-start justify-between gap-3.5 py-2.5"
              >
                <p className="text-[14.5px] text-[#4A453D] leading-[1.68]">
                  <span className="text-[11px] font-semibold text-[#8C6A2E] tracking-[0.04em] ml-2">
                    דוגמה
                  </span>
                  <span className="font-dictionary text-[15.5px] text-[#3C3831]">
                    ״{highlightMatch(ex, searchQuery)}״
                  </span>
                </p>
                <SpeakButton
                  audioKey={`ex:${entry.id}:${idx}`}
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
        )}

        {/* Quiet unboxed metadata line */}
        {(metaParts.length > 0 || hasSources) && (
          <div className="pt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#7B7468]">
            {metaParts.map((part, idx) => (
              <span key={idx} className="inline-flex items-center gap-x-2">
                {idx > 0 && (
                  <span aria-hidden="true" className="text-[#C8C0B2]">
                    ·
                  </span>
                )}
                <span className={idx === 0 ? 'font-medium text-[#544E45]' : ''}>{part}</span>
              </span>
            ))}
            {metaParts.length > 0 && hasSources && (
              <span aria-hidden="true" className="text-[#C8C0B2]">
                ·
              </span>
            )}
            {hasSources && (
              <span className="text-[#8C8477]">{entry.sources.join(', ')}</span>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
