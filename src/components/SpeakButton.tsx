import { Loader2, Square, Volume2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  AudioPlaybackState,
  playHebrewPronunciation,
  subscribePronunciation,
} from '../core/pronunciationService';

interface SpeakButtonProps {
  audioKey: string;
  word: string;
  niqqud?: string;
  example?: string;
  mode?: 'word' | 'example';
  size?: 'sm' | 'md';
  label?: string;
  className?: string;
  onError?: (message: string) => void;
}

/**
 * Refined pronunciation trigger button wired to /api/tts.
 * Reflects loading and active playback states clearly without layout shift.
 */
export function SpeakButton({
  audioKey,
  word,
  niqqud,
  example,
  mode = 'word',
  size = 'md',
  label,
  className = '',
  onError,
}: SpeakButtonProps) {
  const [playback, setPlayback] = useState<AudioPlaybackState>({
    activeKey: null,
    status: 'idle',
  });

  useEffect(() => subscribePronunciation(setPlayback), []);

  const isActive = playback.activeKey === audioKey;
  const isLoading = isActive && playback.status === 'loading';
  const isPlaying = isActive && playback.status === 'playing';

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    void playHebrewPronunciation({
      key: audioKey,
      word,
      niqqud,
      example,
      mode,
      onError,
    });
  };

  const title = isPlaying
    ? 'עצירת ההקראה'
    : isLoading
      ? 'מכין הקראה...'
      : mode === 'example'
        ? 'האזנה למשפט לדוגמה'
        : `האזנה להגייה של "${word}"`;

  if (label) {
    return (
      <button
        type="button"
        onClick={handleClick}
        title={title}
        aria-label={title}
        aria-pressed={isPlaying}
        className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-full text-xs font-medium transition-all cursor-pointer whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#163274] ${
          isPlaying
            ? 'bg-[#163274] text-white shadow-sm'
            : isLoading
              ? 'bg-[#163274]/10 text-[#163274]'
              : 'bg-[#F3EFE6] text-[#163274] hover:bg-[#163274] hover:text-white border border-[#DFD8C8] hover:border-[#163274]'
        } ${className}`}
      >
        {isLoading ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : isPlaying ? (
          <Square className="w-3 h-3 fill-current" />
        ) : (
          <Volume2 className="w-3.5 h-3.5" />
        )}
        <span>{isLoading ? 'טוען קול...' : isPlaying ? 'מנגן...' : label}</span>
      </button>
    );
  }

  const dims = size === 'sm' ? 'w-8 h-8' : 'w-9 h-9';
  const iconSize = size === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4';

  return (
    <button
      type="button"
      onClick={handleClick}
      title={title}
      aria-label={title}
      aria-pressed={isPlaying}
      className={`${dims} rounded-full inline-flex items-center justify-center transition-all cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#163274] ${
        isPlaying
          ? 'bg-[#163274] text-white shadow-sm'
          : isLoading
            ? 'bg-[#163274]/10 text-[#163274]'
            : 'text-[#163274] bg-[#F4F0E7] hover:bg-[#163274] hover:text-white border border-[#E2DCD0] hover:border-[#163274]'
      } ${className}`}
    >
      {isLoading ? (
        <Loader2 className={`${iconSize} animate-spin`} />
      ) : isPlaying ? (
        <Square className="w-3 h-3 fill-current" />
      ) : (
        <Volume2 className={iconSize} />
      )}
    </button>
  );
}
