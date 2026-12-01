import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { IconButton } from './Button';
import { cn } from '../cn';

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  /** Use <DialogBody> and <DialogFooter> inside, or pass `footer`. */
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
}

/**
 * Accessible modal built on the native <dialog> element (focus trap, Escape and
 * inert background come for free). Shown as a bottom sheet on phones.
 */
export function Dialog({ open, onClose, title, children, footer, className }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const { t } = useTranslation();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal?.();
    if (!open && dialog.open) dialog.close?.();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === ref.current) onClose();
      }}
      className={cn(
        'border-border bg-surface text-text m-0 mt-auto w-full max-w-none rounded-t-3xl border p-0 backdrop:bg-black/60 sm:m-auto sm:max-w-lg sm:rounded-3xl',
        'open:animate-[cb-pop_160ms_ease-out]',
        className,
      )}
    >
      {open ? (
        <div className="flex max-h-[85dvh] flex-col">
          <div className="border-border flex items-center justify-between gap-2 border-b px-5 py-3">
            <h2 id="dialog-title" className="text-lg font-semibold">
              {title}
            </h2>
            <IconButton label={t('common.close')} onClick={onClose}>
              <X className="size-5" aria-hidden />
            </IconButton>
          </div>
          {children}
          {footer ? <DialogFooter>{footer}</DialogFooter> : null}
        </div>
      ) : null}
    </dialog>
  );
}

export function DialogBody({ children }: { children: ReactNode }) {
  return <div className="overflow-y-auto px-5 py-4">{children}</div>;
}

export function DialogFooter({ children }: { children: ReactNode }) {
  return (
    <div className="safe-bottom border-border flex gap-3 border-t px-5 py-3 [&>*]:flex-1">
      {children}
    </div>
  );
}
