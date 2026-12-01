import { useTranslation } from 'react-i18next';
import type { PlayerLine } from '@/core/match/replay';
import { cn } from '@/ui/cn';
import { tapFeedback } from '@/ui/haptics';

export interface PlayerGridProps {
  players: PlayerLine[];
  onPick: (playerId: string) => void;
  /** Fouled-out players are shown but cannot be picked (except for corrections). */
  allowFouledOut?: boolean;
  selectedId?: string;
}

/**
 * Big jersey buttons for one-handed entry. Status is shown by color AND by text
 * (foul count badge, "OUT" label), never by color alone.
 */
export function PlayerGrid({
  players,
  onPick,
  allowFouledOut = false,
  selectedId,
}: PlayerGridProps) {
  const { t } = useTranslation();
  const sorted = [...players].sort(
    (a, b) => Number(a.jersey) - Number(b.jersey) || a.jersey.length - b.jersey.length,
  );
  return (
    <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
      {sorted.map((player) => {
        const out = player.status === 'fouled_out';
        const disabled = out && !allowFouledOut;
        return (
          <button
            key={player.playerId}
            type="button"
            disabled={disabled}
            aria-label={`#${player.jersey} ${player.firstName} ${player.lastName}${out ? `, ${t('live.fouledOut')}` : ''}${player.fouls.total ? `, ${player.fouls.total} F` : ''}`}
            onClick={() => {
              tapFeedback();
              onPick(player.playerId);
            }}
            className={cn(
              'bg-surface-2 relative flex min-h-18 flex-col items-center justify-center rounded-2xl border-2 px-1 py-2 transition-transform active:scale-95',
              selectedId === player.playerId ? 'border-accent bg-accent/15' : 'border-border',
              player.status === 'warning' && 'border-warning',
              out && 'border-missed opacity-60',
              disabled && 'cursor-not-allowed',
            )}
          >
            <span className="tabular text-2xl leading-none font-bold">{player.jersey}</span>
            <span className="text-muted mt-1 w-full truncate text-center text-xs">
              {player.lastName}
            </span>
            {player.fouls.total > 0 && !out ? (
              <span
                className={cn(
                  'tabular absolute -top-1.5 -right-1.5 flex size-6 items-center justify-center rounded-full text-xs font-bold',
                  player.status === 'warning' ? 'bg-warning text-on-status' : 'bg-border text-text',
                )}
              >
                {player.fouls.total}
              </span>
            ) : null}
            {out ? (
              <span className="bg-missed text-on-status absolute -top-1.5 -right-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold">
                {t('live.fouledOut')}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
