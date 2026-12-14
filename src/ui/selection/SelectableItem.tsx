import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Check } from 'lucide-react';
import { cn } from '@/ui/cn';

/**
 * A list row: a link normally, a full-width checkbox in selection mode (no navigation on
 * tap). Its accessible name is the item's name.
 */
export function SelectableItem({
  selecting,
  checked,
  onToggle,
  label,
  to,
  className,
  reserve = 'pr-12',
  children,
}: {
  selecting: boolean;
  checked: boolean;
  onToggle: () => void;
  label: string;
  to: string;
  className: string;
  /** Room kept for the check mark (top right) so it never covers the row's content. */
  reserve?: string;
  children: ReactNode;
}) {
  if (!selecting) {
    return (
      <Link to={to} className={className}>
        {children}
      </Link>
    );
  }
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={onToggle}
      className={cn(
        className,
        reserve,
        'focus-visible:outline-focus relative min-h-12 w-full text-left focus-visible:outline-2',
        checked && 'border-accent ring-accent ring-1',
      )}
    >
      <span
        aria-hidden
        className={cn(
          'absolute top-2 right-2 z-10 flex size-6 items-center justify-center rounded-md border-2',
          checked ? 'border-accent bg-accent text-on-accent' : 'border-muted bg-surface',
        )}
      >
        {checked ? <Check className="size-4" strokeWidth={3} /> : null}
      </span>
      {children}
    </button>
  );
}
