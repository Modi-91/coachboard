import { cn } from '@/ui/cn';

/** Simple horizontal bars: one series, values written next to each bar (never color alone). */
export function Bars({
  rows,
  label,
  wide = false,
}: {
  rows: { key: string; label: string; value: number }[];
  label: string;
  /** Wider labels, e.g. player names. */
  wide?: boolean;
}) {
  const max = Math.max(1, ...rows.map((row) => row.value));
  return (
    <ul className="flex flex-col gap-1.5" aria-label={label}>
      {rows.map((row) => (
        <li
          key={row.key}
          className={cn(
            'grid items-center gap-2 text-sm',
            wide ? 'grid-cols-[9rem_1fr_2rem]' : 'grid-cols-[5.5rem_1fr_2rem]',
          )}
        >
          <span className="text-muted truncate">{row.label}</span>
          <span className="bg-surface-2 h-3 overflow-hidden rounded-full">
            <span
              className="bg-accent block h-full rounded-full"
              style={{ width: `${(row.value / max) * 100}%` }}
            />
          </span>
          <span className="tabular text-right font-semibold">{row.value}</span>
        </li>
      ))}
    </ul>
  );
}
