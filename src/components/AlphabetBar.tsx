import { ChevronDown, ChevronUp } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { HEBREW_ALPHABET, HebrewLetter } from '../types/dictionary';

interface AlphabetBarProps {
  selectedLetter: HebrewLetter | 'all';
  letterCounts: Record<string, number>;
  totalCount: number;
  onSelectLetter: (letter: HebrewLetter | 'all') => void;
}

/**
 * Right-side sticky Hebrew thumb-index rail with native mouse-wheel scrolling,
 * a visible archival scrollbar, and subtle step buttons.
 */
export function AlphabetBar({
  selectedLetter,
  letterCounts,
  totalCount,
  onSelectLetter,
}: AlphabetBarProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  // Keep the selected letter comfortably visible inside the rail
  useEffect(() => {
    if (selectedLetter === 'all') {
      scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const el = itemRefs.current[selectedLetter];
    if (el) {
      el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [selectedLetter]);

  const scrollStep = (delta: number) => {
    scrollRef.current?.scrollBy({ top: delta, behavior: 'smooth' });
  };

  return (
    <aside
      aria-label="אינדקס אותיות האלף-בית העברי"
      className="sticky top-[4.5rem] sm:top-[5rem] z-20 shrink-0 w-[62px] sm:w-[78px] self-start"
    >
      <div className="bg-[#FFFFFF] border border-[#E2DCD0] rounded-xl shadow-[0_2px_10px_rgba(23,22,20,0.035)] flex flex-col overflow-hidden max-h-[calc(100vh-5.75rem)] sm:max-h-[calc(100vh-6.5rem)]">
        {/* Pinned "הכל" button */}
        <button
          type="button"
          role="tab"
          aria-selected={selectedLetter === 'all'}
          onClick={() => onSelectLetter('all')}
          className={`relative px-1 py-2.5 text-center border-b border-[#E2DCD0] transition-colors duration-200 cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#163274] ${
            selectedLetter === 'all'
              ? 'bg-[#163274] text-white'
              : 'bg-[#FAF7F1] text-[#3F3B34] hover:bg-[#F2EDE3] hover:text-[#171614]'
          }`}
        >
          <span className="block text-xs sm:text-[13px] font-semibold leading-tight">הכל</span>
          <span
            className={`block text-[10px] leading-tight mt-0.5 tabular-nums ${
              selectedLetter === 'all' ? 'text-white/80' : 'text-[#8C8477]'
            }`}
          >
            {totalCount}
          </span>
          {selectedLetter === 'all' && (
            <span
              aria-hidden="true"
              className="absolute right-0 inset-y-1.5 w-[3px] bg-[#D4B47A] rounded-l-full"
            />
          )}
        </button>

        {/* Scroll up wheel control */}
        <button
          type="button"
          onClick={() => scrollStep(-160)}
          aria-label="גלול אותיות למעלה"
          className="hidden sm:flex items-center justify-center py-1 text-[#8C8477] hover:text-[#163274] hover:bg-[#F6F2EA] border-b border-[#ECE6DA] transition-colors duration-150 cursor-pointer shrink-0"
        >
          <ChevronUp className="w-3.5 h-3.5" />
        </button>

        {/* Scrollable 22-letter Hebrew wheel with visible scrollbar */}
        <div
          ref={scrollRef}
          role="tablist"
          aria-orientation="vertical"
          aria-label="סינון לפי אותיות האלף-בית העברי"
          className="alphabet-rail-scroll flex-1 overflow-y-auto overscroll-contain py-1.5 px-1 space-y-0.5"
        >
          {HEBREW_ALPHABET.map((letter) => {
            const count = letterCounts[letter] ?? 0;
            const isSelected = selectedLetter === letter;
            const isEmpty = count === 0;

            return (
              <button
                key={letter}
                ref={(el) => {
                  itemRefs.current[letter] = el;
                }}
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-label={`האות ${letter}, ${count} ערכים`}
                onClick={() => onSelectLetter(letter)}
                className={`relative w-full py-1.5 sm:py-2 px-1 rounded-lg flex flex-col items-center justify-center transition-all duration-150 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#163274] ${
                  isSelected
                    ? 'bg-[#163274] text-white shadow-[0_2px_6px_rgba(22,50,116,0.22)]'
                    : isEmpty
                      ? 'text-[#C6BFAE] hover:bg-[#F6F2EA] hover:text-[#6B655B]'
                      : 'text-[#171614] hover:bg-[#F6F2EA]'
                }`}
              >
                <span className="font-dictionary text-lg sm:text-[1.25rem] leading-none font-bold">
                  {letter}
                </span>
                {count > 0 && (
                  <span
                    className={`text-[10px] leading-none mt-0.5 tabular-nums ${
                      isSelected ? 'text-white/80' : 'text-[#8C8477]'
                    }`}
                  >
                    {count}
                  </span>
                )}
                {isSelected && (
                  <span
                    aria-hidden="true"
                    className="absolute right-0 inset-y-1.5 w-[3px] bg-[#D4B47A] rounded-l-full"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Scroll down wheel control */}
        <button
          type="button"
          onClick={() => scrollStep(160)}
          aria-label="גלול אותיות למטה"
          className="hidden sm:flex items-center justify-center py-1 text-[#8C8477] hover:text-[#163274] hover:bg-[#F6F2EA] border-t border-[#ECE6DA] transition-colors duration-150 cursor-pointer shrink-0"
        >
          <ChevronDown className="w-3.5 h-3.5" />
        </button>
      </div>
    </aside>
  );
}
