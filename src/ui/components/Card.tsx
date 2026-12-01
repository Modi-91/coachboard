import type { HTMLAttributes } from 'react';
import { cn } from '../cn';

export function Card({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('rounded-card border-border bg-surface border p-4 shadow-sm sm:p-5', className)}
      {...rest}
    />
  );
}

export function SectionTitle({ className, ...rest }: HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h2
      className={cn('text-muted mb-3 text-xs font-semibold tracking-wider uppercase', className)}
      {...rest}
    />
  );
}
