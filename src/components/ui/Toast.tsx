import { CheckCircle2, AlertCircle, Info, Loader2, X } from 'lucide-react';

export interface ToastItem {
  id: string;
  message: string;
  variant: 'success' | 'error' | 'info';
}

export function ActivityBanner({ label }: { label: string | null }) {
  if (!label) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-4 left-1/2 -translate-x-1/2 z-[70] pointer-events-none px-4 max-w-[calc(100%-2rem)]"
    >
      <div className="inline-flex items-center gap-2.5 px-4 py-2.5 rounded-full bg-[#35145E] text-white border border-[#E8BD43]/60 shadow-xl text-[13px] font-semibold whitespace-nowrap">
        <Loader2 className="w-4 h-4 text-[#E8BD43] animate-spin shrink-0" />
        <span>{label}</span>
      </div>
    </div>
  );
}

export function ToastStack({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-5 right-5 z-[60] flex flex-col gap-2 max-w-sm w-[calc(100%-2.5rem)] pointer-events-none">
      {toasts.map((toast) => {
        const Icon =
          toast.variant === 'success'
            ? CheckCircle2
            : toast.variant === 'error'
              ? AlertCircle
              : Info;
        const styleClass =
          toast.variant === 'success'
            ? 'bg-[#291047] text-white border-[#4D2380]'
            : toast.variant === 'error'
              ? 'bg-[#7A1E2C] text-white border-[#9B2C3B]'
              : 'bg-white text-[#292333] border-[#E8E4ED]';
        const iconColor =
          toast.variant === 'success'
            ? 'text-[#E8BD43]'
            : toast.variant === 'error'
              ? 'text-red-200'
              : 'text-[#4D2380]';

        return (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto flex items-center gap-3 px-4 py-3 rounded-xl border shadow-lg text-sm font-medium transition-all ${styleClass}`}
          >
            <Icon className={`w-4 h-4 shrink-0 ${iconColor}`} />
            <span className="flex-1 leading-snug">{toast.message}</span>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="opacity-70 hover:opacity-100 transition-opacity shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
