import { CheckCircle2, Info, X, AlertCircle } from 'lucide-react';
import { useEffect } from 'react';

export interface ToastMessage {
  id: string;
  text: string;
  tone?: 'success' | 'info' | 'error';
}

interface ToastProps {
  toast: ToastMessage | null;
  onDismiss: () => void;
}

export function Toast({ toast, onDismiss }: ToastProps) {
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(onDismiss, 4200);
    return () => window.clearTimeout(timer);
  }, [toast, onDismiss]);

  if (!toast) return null;

  const tone = toast.tone ?? 'success';
  const Icon =
    tone === 'error' ? AlertCircle : tone === 'info' ? Info : CheckCircle2;
  const accentClass =
    tone === 'error'
      ? 'text-[#991B1B]'
      : tone === 'info'
        ? 'text-[#163274]'
        : 'text-[#14532D]';

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-5 left-5 right-5 sm:right-auto sm:max-w-md z-50 bg-[#FFFFFF] border border-[#D6CEBE] shadow-lg rounded-lg px-4 py-3 flex items-center gap-3"
    >
      <Icon className={`w-5 h-5 shrink-0 ${accentClass}`} />
      <p className="text-sm font-medium text-[#171614] flex-1">{toast.text}</p>
      <button
        onClick={onDismiss}
        aria-label="סגור הודעה"
        className="p-1 text-[#7B7468] hover:text-[#171614] rounded cursor-pointer"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
