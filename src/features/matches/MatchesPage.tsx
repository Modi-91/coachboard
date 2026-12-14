import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { useState } from 'react';
import { CalendarPlus, ChevronRight, Inbox, Trophy, Users } from 'lucide-react';
import { replay } from '@/core/match/replay';
import { db } from '@/db/db';
import { matchRepository } from '@/db/matches';
import { formatDate } from '@/i18n/format';
import { Badge } from '@/ui/components/Badge';
import { matchHref } from './labels';
import { Button } from '@/ui/components/Button';
import { EmptyState } from '@/ui/components/EmptyState';
import { PageHeader } from '@/ui/components/PageHeader';
import { ListSkeleton } from '@/ui/components/Skeleton';
import { ReceiveDialog } from '@/features/share/ReceiveDialog';
import { BulkActions } from '@/features/bulk/BulkActions';
import { SelectableItem } from '@/ui/selection/SelectableItem';
import { SelectionHeader } from '@/ui/selection/SelectionBar';
import { useSelection } from '@/ui/selection/useSelection';

const statusTone = { live: 'accent', finished: 'warning', validated: 'neutral' } as const;
const NO_ROWS: never[] = [];

export function MatchesPage() {
  const [receiving, setReceiving] = useState(false);
  const { t, i18n } = useTranslation();
  const data = useLiveQuery(async () => {
    const [teamCount, matches] = await Promise.all([
      db.teams.count(),
      matchRepository.listMatches(),
    ]);
    const rows = await Promise.all(
      matches.map(async (match) => ({
        match,
        score: replay(match, await matchRepository.listEvents(match.id)).score,
      })),
    );
    return { teamCount, rows };
  });
  // A game in progress is never selected: it stays a plain link.
  const selection = useSelection(
    data?.rows ?? NO_ROWS,
    ({ match }) => match.id,
    ({ match }) => match.status !== 'live',
  );

  return (
    <>
      <PageHeader
        title={t('matches.title')}
        actions={
          <>
            <Button
              variant="secondary"
              icon={<Inbox className="size-5" aria-hidden />}
              onClick={() => setReceiving(true)}
            >
              {t('share.receive')}
            </Button>
            {data && data.teamCount > 0 && data.rows.length > 0 ? (
              <Link to="/matches/new">
                <Button tabIndex={-1} icon={<CalendarPlus className="size-5" aria-hidden />}>
                  {t('matches.new')}
                </Button>
              </Link>
            ) : null}
          </>
        }
      />
      {receiving ? <ReceiveDialog onClose={() => setReceiving(false)} /> : null}
      {data === undefined ? (
        <ListSkeleton />
      ) : data.teamCount === 0 ? (
        <EmptyState
          icon={<Users className="size-8" aria-hidden />}
          title={t('matches.noTeamTitle')}
          body={t('matches.noTeamBody')}
          action={
            <Link
              to="/"
              className="bg-accent text-on-accent inline-flex min-h-14 items-center rounded-xl px-5 font-semibold"
            >
              {t('matches.goToTeams')}
            </Link>
          }
        />
      ) : data.rows.length === 0 ? (
        <EmptyState
          icon={<Trophy className="size-8" aria-hidden />}
          title={t('matches.emptyTitle')}
          body={t('matches.emptyBody')}
          action={
            <Link
              to="/matches/new"
              className="bg-accent text-on-accent inline-flex min-h-14 items-center gap-2 rounded-xl px-5 font-semibold"
            >
              <CalendarPlus className="size-5" aria-hidden />
              {t('matches.new')}
            </Link>
          }
        />
      ) : (
        <div className="flex flex-col gap-3">
          <SelectionHeader selection={selection} />
          <ul className="flex flex-col gap-3">
            {data.rows.map(({ match, score }) => {
              const result =
                score.us > score.them ? 'made' : score.us < score.them ? 'missed' : 'neutral';
              const label = `${formatDate(match.date, i18n.language, { day: 'numeric', month: 'short' })} · ${match.venue === 'home' ? t('matches.vs') : t('matches.at')} ${match.opponent} · ${score.us}–${score.them}`;
              const live = match.status === 'live';
              return (
                <li key={match.id}>
                  <SelectableItem
                    selecting={selection.active && !live}
                    checked={selection.isSelected(match.id)}
                    onToggle={() => selection.toggle(match.id)}
                    label={label}
                    to={matchHref(match)}
                    className="group rounded-card border-border bg-surface hover:border-accent/60 flex min-h-20 items-center gap-4 border p-4 transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-muted text-sm">
                        {formatDate(match.date, i18n.language, {
                          weekday: 'short',
                          day: 'numeric',
                          month: 'short',
                        })}
                        {data.teamCount > 1 ? ` · ${match.teamName}` : ''}
                        {match.competition ? ` · ${match.competition}` : ''}
                      </p>
                      {/* The opponent first: the team is the same on most games of a coach. */}
                      <p className="truncate text-lg font-semibold">
                        <span className="text-muted text-base font-medium">
                          {match.venue === 'home' ? t('matches.vs') : t('matches.at')}
                        </span>{' '}
                        {match.opponent}
                      </p>
                      {/* Validated is the normal end state: only live and unchecked games stand out. */}
                      {match.status !== 'validated' ? (
                        <div className="mt-1">
                          <Badge tone={statusTone[match.status]}>
                            {t(`matches.status.${match.status}`)}
                          </Badge>
                        </div>
                      ) : null}
                      {selection.active && live ? (
                        <p className="text-muted mt-1 text-xs">
                          {t('selection.liveNotSelectable')}
                        </p>
                      ) : null}
                    </div>
                    <p
                      className={`tabular text-2xl font-bold ${result === 'made' ? 'text-made' : result === 'missed' ? 'text-missed' : 'text-text'}`}
                    >
                      {score.us}–{score.them}
                    </p>
                    {selection.active && !live ? null : (
                      <ChevronRight className="text-muted size-5" aria-hidden />
                    )}
                  </SelectableItem>
                </li>
              );
            })}
          </ul>
          <BulkActions kind="matches" selection={selection} />
        </div>
      )}
    </>
  );
}
