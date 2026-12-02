import type { ReactNode } from 'react';
import { cn } from '../cn';

type Tone = 'neutral' | 'accent' | 'made' | 'missed' | 'warning';

const tones: Record<Tone, string> = {
  neutral: 'bg-surface-2 text-muted border-border',
  accent: 'bg-accent/15 text-accent border-accent/40',
  made: 'bg-made/15 text-made border-made/40',
  missed: 'bg-missed/15 text-missed border-missed/40',
  warning: 'bg-warning/15 text-warning border-warning/40',
};

export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap',
        tones[tone],
      )}
    >
      {children}
    </span>
  );
}

/** Jersey number chip, with tabular digits so numbers line up in lists. */
export function JerseyChip({ number, className }: { number: string; className?: string }) {
  return (
    <span
      className={cn(
        'tabular bg-accent/15 text-accent inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-lg font-bold',
        className,
      )}
    >
      {number}
    </span>
  );
}
