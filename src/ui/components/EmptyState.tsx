import type { ReactNode } from 'react';

export interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  body: string;
  action?: ReactNode;
}

/** Friendly empty state that always points to the next action. */
export function EmptyState({ icon, title, body, action }: EmptyStateProps) {
  return (
    <div className="rounded-card border-border flex flex-col items-center gap-3 border border-dashed px-6 py-12 text-center">
      <div className="bg-accent/12 text-accent flex size-16 items-center justify-center rounded-2xl">
        {icon}
      </div>
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="text-muted max-w-sm">{body}</p>
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}
