/**
 * Client-side Hebrew pronunciation player backed by /api/tts (Gemini 3.8 TTS WAV output).
 * Caches generated audio URLs in memory for instant replay, handles quota cooldowns
 * without throwing console errors, and falls back smoothly to the browser's Hebrew
 * speech synthesizer (using clean unpointed ktiv male for optimal device pronunciation).
 */

export type AudioPlaybackState = {
  activeKey: string | null;
  status: 'idle' | 'loading' | 'playing';
};

type TtsFetchResult =
  | { kind: 'audio'; url: string }
  | { kind: 'fallback'; retryAfterSeconds: number; reason: 'daily_quota' | 'rate_limit' }
  | { kind: 'error'; message: string };

type Listener = (state: AudioPlaybackState) => void;

const listeners = new Set<Listener>();
const blobUrlCache = new Map<string, string>();
const inFlightRequests = new Map<string, Promise<TtsFetchResult>>();

let currentAudio: HTMLAudioElement | null = null;
let fallbackUntil = 0;
let state: AudioPlaybackState = { activeKey: null, status: 'idle' };

function emit() {
  for (const fn of listeners) fn(state);
}

function setState(next: AudioPlaybackState) {
  state = next;
  emit();
}

export function subscribePronunciation(listener: Listener): () => void {
  listeners.add(listener);
  listener(state);
  return () => {
    listeners.delete(listener);
  };
}

function stopBrowserSpeech() {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

export function stopPronunciation() {
  if (currentAudio) {
    currentAudio.pause();
    currentAudio.currentTime = 0;
    currentAudio = null;
  }
  stopBrowserSpeech();
  setState({ activeKey: null, status: 'idle' });
}

function base64WavToObjectUrl(base64: string, mimeType = 'audio/wav'): string {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  return URL.createObjectURL(blob);
}

/**
 * OS/browser speechSynthesis voices often mispronounce or stumble over Hebrew niqqud
 * combining marks and slashes. Feed clean unpointed ktiv male for crisp Hebrew playback.
 */
function toBrowserReadableHebrew(text: string): string {
  return text
    .replace(/[\u0591-\u05C7]/g, '')
    .replace(/\s*\/\s*/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();
}

function speakWithBrowserFallback(text: string, key: string): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return false;
  }
  try {
    const synth = window.speechSynthesis;
    synth.cancel();

    const cleanText = toBrowserReadableHebrew(text);
    if (!cleanText) return false;

    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.lang = 'he-IL';
    utterance.rate = 0.92;

    const voices = synth.getVoices();
    const heVoice =
      voices.find((v) => v.lang.toLowerCase() === 'he-il') ??
      voices.find((v) => v.lang.toLowerCase().startsWith('he'));
    if (heVoice) {
      utterance.voice = heVoice;
    }

    utterance.onend = () => {
      if (state.activeKey === key) {
        setState({ activeKey: null, status: 'idle' });
      }
    };
    utterance.onerror = () => {
      if (state.activeKey === key) {
        setState({ activeKey: null, status: 'idle' });
      }
    };

    setState({ activeKey: key, status: 'playing' });
    synth.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

export async function playHebrewPronunciation(params: {
  key: string;
  word: string;
  niqqud?: string;
  example?: string;
  mode?: 'word' | 'example';
  onError?: (message: string) => void;
}): Promise<void> {
  const { key, word, niqqud, example, mode = 'word', onError } = params;

  // Clicking the currently active word toggles stop cleanly
  if (state.activeKey === key && (state.status === 'playing' || state.status === 'loading')) {
    stopPronunciation();
    return;
  }

  // Stop any other audio before starting
  if (currentAudio) {
    currentAudio.pause();
    currentAudio.currentTime = 0;
    currentAudio = null;
  }
  stopBrowserSpeech();

  const spokenText = mode === 'example' && example ? example : niqqud || word;
  const fallbackText = mode === 'example' && example ? example : word;
  const normalizedServerText =
    mode === 'example' ? spokenText : spokenText.replace(/\s*\/\s*/g, ' — ').trim();
  const cacheKey = `${mode}::${normalizedServerText}`;
  const cachedUrl = blobUrlCache.get(cacheKey);

  const playUrl = async (url: string) => {
    const audio = new Audio(url);
    currentAudio = audio;
    audio.onended = () => {
      if (currentAudio === audio) {
        currentAudio = null;
        setState({ activeKey: null, status: 'idle' });
      }
    };
    audio.onerror = () => {
      if (currentAudio === audio) {
        currentAudio = null;
        setState({ activeKey: null, status: 'idle' });
      }
      onError?.('לא ניתן לנגן את קובץ השמע בדפדפן זה.');
    };
    setState({ activeKey: key, status: 'playing' });
    await audio.play();
  };

  if (cachedUrl) {
    try {
      await playUrl(cachedUrl);
    } catch {
      setState({ activeKey: null, status: 'idle' });
      onError?.('ההשמעה נחסמה בדפדפן. נסו ללחוץ שוב על כפתור ההאזנה.');
    }
    return;
  }

  // During quota cooldown, speak immediately via the browser's Hebrew voice
  if (Date.now() < fallbackUntil) {
    if (!speakWithBrowserFallback(fallbackText, key)) {
      onError?.('שירות ההקראה במכשיר אינו זמין בדפדפן זה.');
    }
    return;
  }

  setState({ activeKey: key, status: 'loading' });

  let pending = inFlightRequests.get(cacheKey);
  if (!pending) {
    pending = (async (): Promise<TtsFetchResult> => {
      try {
        const res = await fetch('/api/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ word, niqqud, example, mode }),
        });

        const data = (await res.json().catch(() => ({}))) as {
          audioBase64?: string;
          mimeType?: string;
          fallback?: 'browser';
          reason?: 'daily_quota' | 'rate_limit';
          retryAfterSeconds?: number;
          error?: string;
        };

        if (data.fallback === 'browser' || res.status === 429) {
          const retrySec =
            typeof data.retryAfterSeconds === 'number' && data.retryAfterSeconds > 0
              ? data.retryAfterSeconds
              : 60;
          fallbackUntil = Date.now() + retrySec * 1000;
          return {
            kind: 'fallback',
            retryAfterSeconds: retrySec,
            reason: data.reason === 'daily_quota' ? 'daily_quota' : 'rate_limit',
          };
        }

        if (!res.ok || !data.audioBase64) {
          return {
            kind: 'error',
            message: data.error || 'לא ניתן להפיק הקראה כרגע. נסו שוב.',
          };
        }

        const url = base64WavToObjectUrl(data.audioBase64, data.mimeType || 'audio/wav');
        blobUrlCache.set(cacheKey, url);
        return { kind: 'audio', url };
      } catch {
        return {
          kind: 'fallback',
          retryAfterSeconds: 15,
          reason: 'rate_limit',
        };
      } finally {
        inFlightRequests.delete(cacheKey);
      }
    })();

    inFlightRequests.set(cacheKey, pending);
  }

  const result = await pending;

  // If user clicked another item while loading, do not play stale audio
  if (state.activeKey !== key) return;

  if (result.kind === 'audio') {
    try {
      await playUrl(result.url);
    } catch {
      if (state.activeKey === key) {
        setState({ activeKey: null, status: 'idle' });
      }
      onError?.('ההשמעה נחסמה בדפדפן. נסו ללחוץ שוב על כפתור ההאזנה.');
    }
    return;
  }

  if (result.kind === 'fallback') {
    if (speakWithBrowserFallback(fallbackText, key)) {
      return;
    }
    setState({ activeKey: null, status: 'idle' });
    onError?.('הגעת למגבלת ההקראה החינמית להיום (10 הקראות חדשות ביום).');
    return;
  }

  // Genuine upstream/network error: try device voice only as backup, otherwise show message
  if (speakWithBrowserFallback(fallbackText, key)) {
    return;
  }
  setState({ activeKey: null, status: 'idle' });
  onError?.(result.message);
}
