import { X } from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';
import { DictionaryEntry, EducationLevel } from '../types/dictionary';
import {
  cleanHebrewWord,
  cleanWhitespaceAndPunctuation,
  containsHebrew,
  getFirstHebrewLetter,
  hasNiqqud,
  normalizePartOfSpeech,
  parseSynonymsList,
  toCanonicalKey,
} from '../core/hebrewUtils';

interface EntryFormModalProps {
  open: boolean;
  editingEntry: DictionaryEntry | null;
  existingEntries: DictionaryEntry[];
  onClose: () => void;
  onSave: (entry: DictionaryEntry, isNew: boolean) => void;
}

const POS_OPTIONS = [
  'שם עצם',
  'פועל',
  'שם תואר',
  'תואר הפועל',
  'מילת קישור',
  'מילת יחס',
  'ניב / ביטוי',
  'צירוף לשוני',
  'שם מספר',
  'כינוי גוף',
];

export function EntryFormModal({
  open,
  editingEntry,
  existingEntries,
  onClose,
  onSave,
}: EntryFormModalProps) {
  const [word, setWord] = useState('');
  const [niqqud, setNiqqud] = useState('');
  const [partOfSpeech, setPartOfSpeech] = useState('');
  const [plural, setPlural] = useState('');
  const [definitionHe, setDefinitionHe] = useState('');
  const [additionalDefs, setAdditionalDefs] = useState('');
  const [translationAr, setTranslationAr] = useState('');
  const [synonyms, setSynonyms] = useState('');
  const [antonyms, setAntonyms] = useState('');
  const [collocations, setCollocations] = useState('');
  const [contentDomains, setContentDomains] = useState('');
  const [exampleSentence, setExampleSentence] = useState('');
  const [middleLevel, setMiddleLevel] = useState(false);
  const [highLevel, setHighLevel] = useState(false);
  const [sourceText, setSourceText] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    if (editingEntry) {
      setWord(editingEntry.word);
      setNiqqud(editingEntry.niqqud ?? '');
      setPartOfSpeech(editingEntry.partOfSpeech ?? '');
      setPlural(editingEntry.plural ?? '');
      setDefinitionHe(editingEntry.definitionHe ?? '');
      setAdditionalDefs((editingEntry.additionalDefinitionsHe ?? []).join('\n'));
      setTranslationAr(editingEntry.translationAr ?? '');
      setSynonyms((editingEntry.synonyms ?? []).join(', '));
      setAntonyms((editingEntry.antonyms ?? []).join(', '));
      setCollocations((editingEntry.collocations ?? []).join(', '));
      setContentDomains((editingEntry.contentDomains ?? []).join(', '));
      setExampleSentence(editingEntry.exampleSentence ?? '');
      setMiddleLevel(editingEntry.levels.includes('middle'));
      setHighLevel(editingEntry.levels.includes('high'));
      setSourceText(editingEntry.sources.join(', '));
      setNotes(editingEntry.notes ?? '');
    } else {
      setWord('');
      setNiqqud('');
      setPartOfSpeech('');
      setPlural('');
      setDefinitionHe('');
      setAdditionalDefs('');
      setTranslationAr('');
      setSynonyms('');
      setAntonyms('');
      setCollocations('');
      setContentDomains('');
      setExampleSentence('');
      setMiddleLevel(true);
      setHighLevel(false);
      setSourceText('הוספה ידנית');
      setNotes('');
    }
  }, [open, editingEntry]);

  if (!open) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = cleanHebrewWord(word);
    if (!cleaned.word || !containsHebrew(cleaned.word)) {
      setError('יש להזין מילה תקינה בעברית.');
      return;
    }

    const normalizedKey = toCanonicalKey(cleaned.word);
    const duplicate = existingEntries.find(
      (item) => item.normalizedKey === normalizedKey && item.id !== editingEntry?.id
    );
    if (duplicate) {
      setError(`הערך "${duplicate.word}" כבר קיים במילון. ניתן לערוך אותו במקום ליצור כפילות.`);
      return;
    }

    const levels: EducationLevel[] = [];
    if (middleLevel) levels.push('middle');
    if (highLevel) levels.push('high');

    const finalNiqqudRaw = cleanWhitespaceAndPunctuation(niqqud);
    const finalNiqqud =
      finalNiqqudRaw && hasNiqqud(finalNiqqudRaw) ? finalNiqqudRaw : cleaned.niqqud;

    const extraDefLines = additionalDefs
      .split(/\r?\n/)
      .map((s) => cleanWhitespaceAndPunctuation(s))
      .filter(Boolean);

    const sources = sourceText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const parsedAnts = parseSynonymsList(antonyms);
    const parsedCols = collocations
      .split(/[,•\n]+/)
      .map((s) => cleanWhitespaceAndPunctuation(s))
      .filter(Boolean);
    const parsedDomains = contentDomains
      .split(',')
      .map((s) => cleanWhitespaceAndPunctuation(s))
      .filter(Boolean);

    const now = new Date().toISOString();
    const nextEntry: DictionaryEntry = {
      ...(editingEntry ?? {}),
      id: editingEntry?.id ?? `entry_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      word: cleaned.word,
      normalizedKey,
      firstLetter: getFirstHebrewLetter(cleaned.word),
      niqqud: finalNiqqud || undefined,
      partOfSpeech: normalizePartOfSpeech(partOfSpeech),
      plural: cleanWhitespaceAndPunctuation(plural) || undefined,
      definitionHe: cleanWhitespaceAndPunctuation(definitionHe) || undefined,
      additionalDefinitionsHe: extraDefLines.length > 0 ? extraDefLines : undefined,
      translationAr: cleanWhitespaceAndPunctuation(translationAr) || undefined,
      synonyms: parseSynonymsList(synonyms).length > 0 ? parseSynonymsList(synonyms) : undefined,
      antonyms: parsedAnts.length > 0 ? parsedAnts : undefined,
      collocations: parsedCols.length > 0 ? Array.from(new Set(parsedCols)) : undefined,
      contentDomains: parsedDomains.length > 0 ? Array.from(new Set(parsedDomains)) : undefined,
      grades: editingEntry?.grades,
      curriculumTier: editingEntry?.curriculumTier,
      exampleSentence: cleanWhitespaceAndPunctuation(exampleSentence) || undefined,
      additionalExamples: editingEntry?.additionalExamples,
      levels,
      sources: sources.length > 0 ? sources : ['הוספה ידנית'],
      notes: cleanWhitespaceAndPunctuation(notes) || undefined,
      createdAt: editingEntry?.createdAt ?? now,
      updatedAt: now,
    };

    onSave(nextEntry, !editingEntry);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#171614]/45 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="entry-form-title"
    >
      <div className="bg-[#FFFFFF] border border-[#E2DCD0] rounded-lg max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 sm:p-7 shadow-xl">
        <div className="flex items-center justify-between gap-4 border-b border-[#E2DCD0] pb-4">
          <h2 id="entry-form-title" className="font-dictionary text-2xl font-bold text-[#171614]">
            {editingEntry ? `עריכת הערך "${editingEntry.word}"` : 'הוספת מילה חדשה למילון'}
          </h2>
          <button
            onClick={onClose}
            aria-label="סגור טופס"
            className="p-2 text-[#7B7468] hover:text-[#171614] hover:bg-[#F6F2EA] rounded-md cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {error && (
            <div className="px-4 py-3 text-sm text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-md">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="entry-word" className="block text-xs font-semibold text-[#6B655B] mb-1.5">
                המילה בעברית *
              </label>
              <input
                id="entry-word"
                type="text"
                required
                value={word}
                onChange={(e) => {
                  setWord(e.target.value);
                  setError('');
                }}
                placeholder="למשל: התמדה"
                className="w-full px-3 py-2 text-sm border border-[#D6CEBE] rounded-md bg-[#FBF9F4] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#163274]/30 focus:border-[#163274]"
              />
            </div>

            <div>
              <label htmlFor="entry-niqqud" className="block text-xs font-semibold text-[#6B655B] mb-1.5">
                ניקוד (אם קיים)
              </label>
              <input
                id="entry-niqqud"
                type="text"
                value={niqqud}
                onChange={(e) => setNiqqud(e.target.value)}
                placeholder="למשל: הַתְמָדָה"
                className="w-full px-3 py-2 text-sm border border-[#D6CEBE] rounded-md bg-[#FBF9F4] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#163274]/30 focus:border-[#163274]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="entry-pos" className="block text-xs font-semibold text-[#6B655B] mb-1.5">
                חלק הדיבור
              </label>
              <input
                id="entry-pos"
                type="text"
                list="pos-datalist"
                value={partOfSpeech}
                onChange={(e) => setPartOfSpeech(e.target.value)}
                placeholder="שם עצם, פועל, שם תואר..."
                className="w-full px-3 py-2 text-sm border border-[#D6CEBE] rounded-md bg-[#FBF9F4] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#163274]/30 focus:border-[#163274]"
              />
              <datalist id="pos-datalist">
                {POS_OPTIONS.map((opt) => (
                  <option key={opt} value={opt} />
                ))}
              </datalist>
            </div>

            <div>
              <label htmlFor="entry-ar" className="block text-xs font-semibold text-[#6B655B] mb-1.5">
                תרגום לערבית
              </label>
              <input
                id="entry-ar"
                type="text"
                dir="rtl"
                lang="ar"
                value={translationAr}
                onChange={(e) => setTranslationAr(e.target.value)}
                placeholder="مثابرة"
                className="w-full px-3 py-2 text-sm border border-[#D6CEBE] rounded-md bg-[#FBF9F4] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#163274]/30 focus:border-[#163274]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="entry-def" className="block text-xs font-semibold text-[#6B655B] mb-1.5">
              פירוש בעברית
            </label>
            <textarea
              id="entry-def"
              rows={2}
              value={definitionHe}
              onChange={(e) => setDefinitionHe(e.target.value)}
              placeholder="הזן פירוש ברור ותמציתי..."
              className="w-full px-3 py-2 text-sm border border-[#D6CEBE] rounded-md bg-[#FBF9F4] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#163274]/30 focus:border-[#163274]"
            />
          </div>

          {editingEntry && (
            <div>
              <label htmlFor="entry-defs-extra" className="block text-xs font-semibold text-[#6B655B] mb-1.5">
                פירושים נוספים (פירוש אחד בכל שורה)
              </label>
              <textarea
                id="entry-defs-extra"
                rows={2}
                value={additionalDefs}
                onChange={(e) => setAdditionalDefs(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#D6CEBE] rounded-md bg-[#FBF9F4] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#163274]/30 focus:border-[#163274]"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="entry-syns" className="block text-xs font-semibold text-[#6B655B] mb-1.5">
                מילים נרדפות (מופרדות בפסיק)
              </label>
              <input
                id="entry-syns"
                type="text"
                value={synonyms}
                onChange={(e) => setSynonyms(e.target.value)}
                placeholder="עקביות, דבקות במטרה"
                className="w-full px-3 py-2 text-sm border border-[#D6CEBE] rounded-md bg-[#FBF9F4] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#163274]/30 focus:border-[#163274]"
              />
            </div>

            <div>
              <label htmlFor="entry-plural" className="block text-xs font-semibold text-[#6B655B] mb-1.5">
                צורת רבים
              </label>
              <input
                id="entry-plural"
                type="text"
                value={plural}
                onChange={(e) => setPlural(e.target.value)}
                placeholder="למשל: דוגמאות"
                className="w-full px-3 py-2 text-sm border border-[#D6CEBE] rounded-md bg-[#FBF9F4] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#163274]/30 focus:border-[#163274]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="entry-antonyms" className="block text-xs font-semibold text-[#6B655B] mb-1.5">
                הפכים (מופרדים בפסיק)
              </label>
              <input
                id="entry-antonyms"
                type="text"
                value={antonyms}
                onChange={(e) => setAntonyms(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#D6CEBE] rounded-md bg-[#FBF9F4] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#163274]/30 focus:border-[#163274]"
              />
            </div>

            <div>
              <label htmlFor="entry-domains" className="block text-xs font-semibold text-[#6B655B] mb-1.5">
                עולם תוכן (מופרד בפסיק)
              </label>
              <input
                id="entry-domains"
                type="text"
                value={contentDomains}
                onChange={(e) => setContentDomains(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#D6CEBE] rounded-md bg-[#FBF9F4] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#163274]/30 focus:border-[#163274]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="entry-collocations" className="block text-xs font-semibold text-[#6B655B] mb-1.5">
              צירופים נפוצים (מופרדים בפסיק)
            </label>
            <input
              id="entry-collocations"
              type="text"
              value={collocations}
              onChange={(e) => setCollocations(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#D6CEBE] rounded-md bg-[#FBF9F4] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#163274]/30 focus:border-[#163274]"
            />
          </div>

          <div>
            <label htmlFor="entry-ex" className="block text-xs font-semibold text-[#6B655B] mb-1.5">
              משפט לדוגמה
            </label>
            <textarea
              id="entry-ex"
              rows={2}
              value={exampleSentence}
              onChange={(e) => setExampleSentence(e.target.value)}
              placeholder="משפט המדגים את השימוש במילה..."
              className="w-full px-3 py-2 text-sm border border-[#D6CEBE] rounded-md bg-[#FBF9F4] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#163274]/30 focus:border-[#163274]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <fieldset>
              <legend className="block text-xs font-semibold text-[#6B655B] mb-2">
                רמת לימוד
              </legend>
              <div className="flex flex-wrap items-center gap-4 pt-1">
                <label className="inline-flex items-center gap-2 text-sm text-[#171614] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={middleLevel}
                    onChange={(e) => setMiddleLevel(e.target.checked)}
                    className="w-4 h-4 accent-[#163274] rounded"
                  />
                  חטיבת ביניים
                </label>
                <label className="inline-flex items-center gap-2 text-sm text-[#171614] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={highLevel}
                    onChange={(e) => setHighLevel(e.target.checked)}
                    className="w-4 h-4 accent-[#163274] rounded"
                  />
                  חטיבה עליונה
                </label>
              </div>
            </fieldset>

            <div>
              <label htmlFor="entry-source" className="block text-xs font-semibold text-[#6B655B] mb-1.5">
                מקור המילה (מופרד בפסיק)
              </label>
              <input
                id="entry-source"
                type="text"
                value={sourceText}
                onChange={(e) => setSourceText(e.target.value)}
                placeholder="הוספה ידנית"
                className="w-full px-3 py-2 text-sm border border-[#D6CEBE] rounded-md bg-[#FBF9F4] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#163274]/30 focus:border-[#163274]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="entry-notes" className="block text-xs font-semibold text-[#6B655B] mb-1.5">
              הערות פנימיות (אופציונלי)
            </label>
            <input
              id="entry-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#D6CEBE] rounded-md bg-[#FBF9F4] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#163274]/30 focus:border-[#163274]"
            />
          </div>

          <div className="pt-4 border-t border-[#E2DCD0] flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-[#6B655B] hover:bg-[#F6F2EA] rounded-md transition-colors cursor-pointer"
            >
              ביטול
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-sm font-medium bg-[#163274] text-white hover:bg-[#0F2456] rounded-md transition-colors cursor-pointer"
            >
              {editingEntry ? 'שמירת שינויים' : 'הוספה למילון'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
