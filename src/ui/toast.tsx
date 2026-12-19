import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';
import { cn } from './cn';

type ToastTone = 'success' | 'error' | 'info' | 'warning';

interface Toast {
  id: number;
  message: string;
  tone: ToastTone;
  action?: { label: string; onClick: () => void };
}

interface ToastApi {
  show: (
    message: string,
    options?: { tone?: ToastTone; action?: Toast['action']; durationMs?: number },
  ) => void;
  /** Raises toasts above a bar fixed at the bottom (the selection bar) while it is shown. */
  setLifted: (lifted: boolean) => void;
}

const ToastContext = createContext<ToastApi | null>(null);
let nextId = 1;

const icons = {
  success: <CheckCircle2 className="text-made size-5" aria-hidden />,
  error: <XCircle className="text-missed size-5" aria-hidden />,
  info: <Info className="text-accent size-5" aria-hidden />,
  warning: <AlertTriangle className="text-warning size-5" aria-hidden />,
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [lifted, setLifted] = useState(false);

  const dismiss = useCallback((id: number) => {
    setToasts((list) => list.filter((toast) => toast.id !== id));
  }, []);

  const show = useCallback<ToastApi['show']>(
    (message, options) => {
      const id = nextId++;
      setToasts((list) => [
        ...list.slice(-2),
        { id, message, tone: options?.tone ?? 'success', action: options?.action },
      ]);
      const duration = options?.durationMs ?? (options?.action ? 10000 : 3000);
      if (Number.isFinite(duration)) window.setTimeout(() => dismiss(id), duration);
    },
    [dismiss],
  );

  const api = useMemo(() => ({ show, setLifted }), [show]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        aria-live="polite"
        className={cn(
          'pointer-events-none fixed inset-x-0 z-50 flex flex-col items-center gap-2 px-4',
          lifted ? 'bottom-40 lg:bottom-28' : 'bottom-20 lg:bottom-6',
        )}
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role={toast.tone === 'error' || toast.tone === 'warning' ? 'alert' : 'status'}
            className={cn(
              'border-border bg-surface-2 pointer-events-auto flex w-full max-w-md animate-[cb-pop_160ms_ease-out] items-center gap-3 rounded-2xl border px-4 py-3 shadow-lg',
            )}
          >
            {icons[toast.tone]}
            <p className="flex-1 text-sm">{toast.message}</p>
            {toast.action ? (
              <button
                type="button"
                className="text-accent hover:bg-surface min-h-10 rounded-lg px-3 text-sm font-semibold"
                onClick={() => {
                  toast.action?.onClick();
                  dismiss(toast.id);
                }}
              >
                {toast.action.label}
              </button>
            ) : null}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useToast(): ToastApi {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast must be used inside <ToastProvider>');
  return context;
}
