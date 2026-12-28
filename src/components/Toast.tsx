import { CheckCircle2, Info, X, XCircle } from 'lucide-react';

export type ToastTone = 'success' | 'error' | 'info';

export interface ToastMessage {
  id: number;
  message: string;
  tone: ToastTone;
}

interface ToastProps {
  toast: ToastMessage | null;
  onDismiss: () => void;
}

export function Toast({ toast, onDismiss }: ToastProps) {
  if (!toast) return null;

  const toneStyles: Record<ToastTone, string> = {
    success: 'bg-slate-900 text-white border-slate-800',
    error: 'bg-red-700 text-white border-red-800',
    info: 'bg-blue-700 text-white border-blue-800',
  };

  return (
    <div
      className="fixed bottom-20 left-4 right-4 z-50 flex justify-center pointer-events-none"
      role="status"
      aria-live="polite"
    >
      <div
        className={`pointer-events-auto max-w-md w-full flex items-center gap-3 px-4 py-3 rounded-xl border shadow-lg animate-fade-up ${toneStyles[toast.tone]}`}
      >
        {toast.tone === 'success' && <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />}
        {toast.tone === 'error' && <XCircle className="w-4 h-4 shrink-0 text-red-200" />}
        {toast.tone === 'info' && <Info className="w-4 h-4 shrink-0 text-blue-200" />}
        <p className="text-sm font-medium flex-1 leading-snug">{toast.message}</p>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Close notification"
          className="p-1 rounded-lg hover:bg-white/10 transition-colors cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
