import { useTranslation } from 'react-i18next';
import type { MatchState, TeamTimeouts } from '@/core/match/replay';
import type { Match } from '@/core/schemas/match';
import { cn } from '@/ui/cn';
import { periodLabel } from './labels';

function FoulPips({ count, limit, label }: { count: number; limit: number; label: string }) {
  const penalty = count >= limit;
  return (
    <div className="flex items-center gap-1.5" aria-label={`${label}: ${count}`}>
      <div className="flex gap-0.5" aria-hidden>
        {Array.from({ length: limit }, (_, i) => (
          <span
            key={i}
            className={cn(
              'h-2 w-3 rounded-full',
              i < count ? (penalty ? 'bg-missed' : 'bg-warning') : 'bg-border',
            )}
          />
        ))}
      </div>
      <span className={cn('tabular text-xs font-bold', penalty ? 'text-missed' : 'text-muted')}>
        {count}
      </span>
    </div>
  );
}

/** Timeouts left in the half (or overtime): filled dots are still available. */
function TimeoutPips({ timeouts, label }: { timeouts: TeamTimeouts; label: string }) {
  const { t } = useTranslation();
  return (
    <div
      className="flex items-center gap-1"
      aria-label={t('live.timeoutsLeftLabel', { label, count: timeouts.remaining })}
    >
      <span
        className={cn(
          'text-[10px] font-bold',
          timeouts.last ? 'text-warning' : timeouts.remaining === 0 ? 'text-missed' : 'text-muted',
        )}
        aria-hidden
      >
        {t('live.timeoutShort')}
      </span>
      <div className="flex gap-0.5" aria-hidden>
        {Array.from({ length: timeouts.allowed }, (_, i) => (
          <span
            key={i}
            className={cn(
              'size-2 rounded-full border',
              i < timeouts.remaining
                ? timeouts.last
                  ? 'border-warning bg-warning'
                  : 'border-text bg-text'
                : 'border-border bg-transparent',
            )}
          />
        ))}
      </div>
    </div>
  );
}

/** Always-visible score strip: big monospaced scores, period, team fouls, timeouts and penalty alerts. */
export function Scoreboard({ match, state }: { match: Match; state: MatchState }) {
  const { t } = useTranslation();
  const limit = match.rules.teamFoulLimit;
  return (
    <section
      aria-label={t('summary.final')}
      className="rounded-card border-border bg-surface border px-3 py-2.5"
    >
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <div className="min-w-0">
          <p className="text-muted truncate text-xs font-semibold tracking-wide uppercase">
            {match.teamName}
          </p>
          <p className="tabular text-5xl leading-none font-extrabold" aria-live="polite">
            {state.score.us}
          </p>
        </div>
        <div className="flex flex-col items-center">
          <span className="bg-accent/15 text-accent rounded-lg px-2.5 py-1 text-sm font-bold">
            {periodLabel(t, state.period, match.format)}
          </span>
        </div>
        <div className="min-w-0 text-right">
          <p className="text-muted truncate text-xs font-semibold tracking-wide uppercase">
            {match.opponent}
          </p>
          <p className="tabular text-5xl leading-none font-extrabold" aria-live="polite">
            {state.score.them}
          </p>
        </div>
      </div>
      <div className="border-border mt-2 flex items-center justify-between gap-2 border-t pt-2">
        <div className="flex items-center gap-2.5">
          <FoulPips
            count={state.teamFouls.us}
            limit={limit}
            label={`${t('live.teamFouls')} ${match.teamName}`}
          />
          <TimeoutPips timeouts={state.timeouts.us} label={match.teamName} />
        </div>
        <span className="text-muted text-[11px] font-medium">
          {state.inPenalty.us || state.inPenalty.them ? (
            <span className="text-missed font-bold">
              {t('live.penalty')}
              {state.inPenalty.us && state.inPenalty.them
                ? ' ×2'
                : state.inPenalty.us
                  ? ` · ${match.teamName}`
                  : ` · ${match.opponent}`}
            </span>
          ) : (
            t('live.teamFouls')
          )}
        </span>
        <div className="flex items-center gap-2.5">
          <TimeoutPips timeouts={state.timeouts.them} label={match.opponent} />
          <FoulPips
            count={state.teamFouls.them}
            limit={limit}
            label={`${t('live.teamFouls')} ${match.opponent}`}
          />
        </div>
      </div>
    </section>
  );
}
