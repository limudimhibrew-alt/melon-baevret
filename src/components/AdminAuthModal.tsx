import { Eye, EyeOff, Loader2, Lock, X } from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';

interface AdminAuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (token: string, isFirstSetup: boolean) => void;
}

export function AdminAuthModal({ open, onClose, onAuthenticated }: AdminAuthModalProps) {
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    let active = true;
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setError('');
    setLoadingStatus(true);

    fetch('/api/admin/status')
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        setNeedsSetup(Boolean(data?.needsSetup));
      })
      .catch(() => {
        if (!active) return;
        setError('לא ניתן לבדוק את מצב הכניסה כרגע. נסו שוב.');
      })
      .finally(() => {
        if (!active) return;
        setLoadingStatus(false);
      });

    return () => {
      active = false;
    };
  }, [open]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (needsSetup) {
      if (password.length < 8) {
        setError('יש לבחור סיסמה באורך 8 תווים לפחות.');
        return;
      }
      if (password !== confirmPassword) {
        setError('הסיסמאות אינן תואמות.');
        return;
      }
    } else if (!password) {
      setError('יש להזין סיסמת מנהלת.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = needsSetup ? '/api/admin/setup' : '/api/admin/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });

      let payload: any = null;
      try {
        payload = await res.json();
      } catch {
        payload = null;
      }

      if (!res.ok) {
        if (res.status === 409 && needsSetup) {
          setNeedsSetup(false);
        }
        setError(
          typeof payload?.error === 'string' && payload.error.trim()
            ? payload.error
            : 'הכניסה למערכת הניהול נכשלה. נסו שוב.'
        );
        return;
      }

      if (typeof payload?.token !== 'string' || !payload.token) {
        setError('לא התקבל אישור כניסה מהשרת. נסו שוב.');
        return;
      }

      setPassword('');
      setConfirmPassword('');
      onAuthenticated(payload.token, needsSetup);
    } catch {
      setError('לא ניתן להתחבר לשרת כרגע. נסו שוב בעוד רגע.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#171614]/45 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-auth-title"
      onClick={onClose}
    >
      <div
        className="bg-[#FFFFFF] border border-[#E2DCD0] rounded-lg max-w-md w-full p-6 sm:p-8 shadow-2xl animate-subtle-fade"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#E2DCD0] pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-[#163274]/8 text-[#163274] flex items-center justify-center shrink-0">
              <Lock className="w-4 h-4" />
            </div>
            <div>
              <h2
                id="admin-auth-title"
                className="font-dictionary text-2xl font-bold text-[#171614] leading-tight"
              >
                {needsSetup ? 'הגדרת סיסמת מנהלת' : 'כניסה למערכת הניהול'}
              </h2>
              <p className="text-xs text-[#6B655B] mt-0.5">
                {needsSetup
                  ? 'הגדרה חד־פעמית להגנה על כלי הניהול של המילון'
                  : 'מיועד למנהלת האתר בלבד'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="סגור חלונית"
            className="p-1.5 text-[#7B7468] hover:text-[#171614] hover:bg-[#F3EFE6] rounded-md transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {loadingStatus ? (
          <div className="py-10 flex flex-col items-center gap-2 text-sm text-[#6B655B]">
            <Loader2 className="w-5 h-5 animate-spin text-[#163274]" />
            <span>בודק מצב כניסה...</span>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="pt-5 space-y-4">
            {needsSetup && (
              <p className="text-xs leading-relaxed text-[#544E45] bg-[#F8F5EE] border border-[#ECE6DA] rounded-md p-3">
                טרם הוגדרה סיסמת מנהלת. בחרו כעת סיסמה אישית חזקה (8 תווים לפחות) שתידרש לפתיחת
                בדיקה ידנית, ניהול המאגר, דוחות, ייצוא וגיבוי והעלאת מאגרים.
              </p>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="admin-password-input"
                className="block text-xs font-semibold text-[#3F3B34]"
              >
                {needsSetup ? 'סיסמת מנהלת חדשה' : 'סיסמת מנהלת'}
              </label>
              <div className="relative">
                <input
                  id="admin-password-input"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete={needsSetup ? 'new-password' : 'current-password'}
                  autoFocus
                  placeholder={needsSetup ? 'לפחות 8 תווים' : 'הזינו סיסמה'}
                  className="w-full h-11 pr-3.5 pl-10 text-sm bg-white border border-[#D6CEBE] rounded-md text-[#171614] focus:outline-none focus:ring-2 focus:ring-[#163274]/25 focus:border-[#163274]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'הסתר סיסמה' : 'הצג סיסמה'}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1 text-[#7B7468] hover:text-[#171614] cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {needsSetup && (
              <div className="space-y-1.5">
                <label
                  htmlFor="admin-password-confirm"
                  className="block text-xs font-semibold text-[#3F3B34]"
                >
                  אימות סיסמה
                </label>
                <input
                  id="admin-password-confirm"
                  type={showPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                  placeholder="הזינו שוב את הסיסמה"
                  className="w-full h-11 px-3.5 text-sm bg-white border border-[#D6CEBE] rounded-md text-[#171614] focus:outline-none focus:ring-2 focus:ring-[#163274]/25 focus:border-[#163274]"
                />
              </div>
            )}

            {error && (
              <p
                role="alert"
                className="text-xs font-medium text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-md px-3 py-2"
              >
                {error}
              </p>
            )}

            <div className="pt-2 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="px-4 py-2 text-sm font-medium text-[#6B655B] hover:bg-[#F3EFE6] rounded-md transition-colors cursor-pointer disabled:opacity-50"
              >
                ביטול
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium bg-[#163274] text-white hover:bg-[#0F2456] rounded-md transition-colors cursor-pointer disabled:opacity-60"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{needsSetup ? 'שמירה וכניסה' : 'כניסה'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
