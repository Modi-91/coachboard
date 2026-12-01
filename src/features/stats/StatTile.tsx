import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { ShootingSummary } from '@/core/stats';
import { cn } from '@/ui/cn';
import { formatPct } from './format';

export function StatTile({
  label,
  value,
  detail,
  className,
}: {
  label: string;
  value: ReactNode;
  detail?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('bg-surface-2 rounded-xl px-3 py-3', className)}>
      <p className="text-muted text-xs font-semibold tracking-wide uppercase">{label}</p>
      <p className="tabular mt-1 text-2xl leading-tight font-extrabold">{value}</p>
      {detail ? <p className="tabular text-muted mt-0.5 text-sm">{detail}</p> : null}
    </div>
  );
}

/** Field goals, twos, threes and free throws: percentage, then made/attempted. */
export function ShootingTiles({ shooting }: { shooting: ShootingSummary }) {
  const { t, i18n } = useTranslation();
  const tiles = [
    { key: 'fg', label: t('stats.fg'), split: shooting.fg },
    { key: 'fg2', label: t('stats.fg2'), split: shooting.fg2 },
    { key: 'fg3', label: t('stats.fg3'), split: shooting.fg3 },
    { key: 'ft', label: t('stats.ft'), split: shooting.ft },
  ];
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {tiles.map(({ key, label, split }) => (
        <StatTile
          key={key}
          label={label}
          value={formatPct(split, i18n.language)}
          detail={
            split.attempted === 0
              ? t('stats.noAttempt')
              : t('stats.madeOf', { made: split.made, attempted: split.attempted })
          }
        />
      ))}
    </div>
  );
}
