import { useEffect, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckSquare, Share2, Trash2 } from 'lucide-react';
import { Button } from '@/ui/components/Button';
import { cn } from '@/ui/cn';
import { useToast } from '@/ui/toast';
import type { Selection } from './useSelection';

/**
 * Above the list: "Select" when there is something to select, then, in selection mode,
 * the count (announced to screen readers), select all / deselect all and done.
 */
export function SelectionHeader({ selection, extra }: { selection: Selection; extra?: ReactNode }) {
  const { t } = useTranslation();
  if (!selection.active) {
    if (selection.selectableCount === 0) return null;
    return (
      <div className="flex items-center justify-end gap-2">
        {extra}
        <Button
          variant="ghost"
          icon={<CheckSquare className="size-5" aria-hidden />}
          onClick={selection.start}
        >
          {t('selection.select')}
        </Button>
      </div>
    );
  }
  return (
    <div className="bg-bg/95 sticky top-0 z-30 -mx-1 flex flex-wrap items-center gap-2 px-1 py-1 backdrop-blur">
      <p className="min-w-0 flex-1 font-semibold" aria-live="polite">
        {t('selection.count', { count: selection.count })}
      </p>
      <Button
        variant="ghost"
        onClick={selection.allSelected ? selection.deselectAll : selection.selectAll}
      >
        {selection.allSelected ? t('selection.deselectAll') : t('selection.selectAll')}
      </Button>
      <Button variant="secondary" onClick={selection.stop}>
        {t('selection.done')}
      </Button>
    </div>
  );
}

/**
 * Bulk actions, fixed above the phone's tab bar (and at the bottom of the content on a
 * computer). Toasts are raised above it while it is shown.
 */
export function SelectionBar({
  selection,
  onExport,
  onDelete,
}: {
  selection: Selection;
  onExport: () => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation();
  const { setLifted } = useToast();
  const shown = selection.active;
  useEffect(() => {
    setLifted(shown);
    return () => setLifted(false);
  }, [shown, setLifted]);
  if (!shown) return null;
  const empty = selection.count === 0;
  return (
    <>
      {/* Keeps the end of the list scrollable above the bar. */}
      <div className="h-20" aria-hidden />
      <div
        role="toolbar"
        aria-label={t('selection.actions')}
        className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-40 px-4 pb-2 lg:bottom-0 lg:left-[240px] lg:pb-6"
      >
        <div className="border-border bg-surface mx-auto flex max-w-md gap-2 rounded-2xl border p-2 shadow-lg">
          <Button
            variant="secondary"
            block
            disabled={empty}
            className="flex-1"
            icon={<Share2 className="size-5" aria-hidden />}
            onClick={onExport}
          >
            {t('selection.export')}
          </Button>
          <Button
            variant="danger"
            block
            disabled={empty}
            className={cn('flex-1', empty && 'opacity-50')}
            icon={<Trash2 className="size-5" aria-hidden />}
            onClick={onDelete}
          >
            {t('selection.delete')}
          </Button>
        </div>
      </div>
    </>
  );
}
