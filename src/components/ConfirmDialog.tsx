import { AlertTriangle, X } from 'lucide-react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = 'ביטול',
  destructive = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#171614]/45 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="bg-[#FFFFFF] border border-[#E2DCD0] rounded-lg max-w-md w-full p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {destructive && (
              <AlertTriangle className="w-5 h-5 text-[#991B1B] shrink-0" />
            )}
            <h3
              id="confirm-dialog-title"
              className="font-dictionary text-xl font-bold text-[#171614]"
            >
              {title}
            </h3>
          </div>
          <button
            onClick={onCancel}
            aria-label="סגירה"
            className="p-1 text-[#7B7468] hover:text-[#171614] hover:bg-[#F6F2EA] rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="mt-3 text-sm text-[#6B655B] leading-relaxed">{description}</p>

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            onClick={onCancel}
            className="px-4 py-2 text-sm font-medium text-[#6B655B] hover:text-[#171614] hover:bg-[#F6F2EA] rounded-md transition-colors cursor-pointer"
          >
            {cancelLabel}
          </button>
          <button
            onClick={onConfirm}
            className={`px-4 py-2 text-sm font-medium text-white rounded-md transition-colors cursor-pointer ${
              destructive
                ? 'bg-[#991B1B] hover:bg-[#7F1D1D]'
                : 'bg-[#163274] hover:bg-[#0F2456]'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
