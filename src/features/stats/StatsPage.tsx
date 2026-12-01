import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { BarChart3, ChevronRight } from 'lucide-react';
import {
  availablePeriods,
  benchTechnicals,
  collectRecords,
  completedGames,
  heavyFoulGames,
  pct,
  playerSummary,
  seasonSummary,
  summarizeFouls,
  summarizeShooting,
  type Split,
} from '@/core/stats';
import { db } from '@/db/db';
import { formatDate } from '@/i18n/format';
import { Badge } from '@/ui/components/Badge';
import { Card, SectionTitle } from '@/ui/components/Card';
import { EmptyState } from '@/ui/components/EmptyState';
import { PageHeader } from '@/ui/components/PageHeader';
import { ListSkeleton } from '@/ui/components/Skeleton';
import { FilterBar } from './FilterBar';
import { NO_FILTER, type FilterValues } from './filters';
import { formatAverage, formatPct, formatSigned, periodKeyLabel } from './format';
import { FoulsCard } from './FoulsCard';
import { LineChart } from './LineChart';
import { ShootingTiles, StatTile } from './StatTile';
import { ShotChart } from './ShotChart';
import { playerName, playersOf, useTeamGames } from './useTeamGames';

const outcomeTone = { won: 'made', lost: 'missed', tied: 'neutral' } as const;

/** Team dashboard: season record, shooting, shot chart, fouls and players. */
export function StatsPage() {
  const { t, i18n } = useTranslation();
  const [params, setParams] = useSearchParams();
  const teams = useLiveQuery(() => db.teams.orderBy('name').toArray(), []);
  const teamId = params.get('team') ?? teams?.[0]?.id ?? null;
  const allGames = useTeamGames(teamId);
  const [filter, setFilter] = useState<FilterValues>(NO_FILTER);

  const games = useMemo(() => completedGames(allGames ?? []), [allGames]);
  const players = useMemo(() => playersOf(games), [games]);
  const season = useMemo(() => seasonSummary(games), [games]);
  const periods = useMemo(() => availablePeriods(games), [games]);
  const records = useMemo(() => collectRecords(games, filter), [games, filter]);

  if (teams === undefined || allGames === undefined) return <ListSkeleton rows={4} />;
  const team = teams.find((item) => item.id === teamId);
  const name = (playerId: string) => playerName(players.get(playerId));

  const header = (
    <PageHeader
      title={t('stats.title')}
      subtitle={team?.name}
      actions={
        teams.length > 1 ? (
          <select
            aria-label={t('stats.team')}
            value={teamId ?? ''}
            onChange={(event) => {
              setFilter(NO_FILTER);
              setParams({ team: event.target.value }, { replace: true });
            }}
            className="bg-surface-2 border-border min-h-11 rounded-xl border px-3 text-sm"
          >
            {teams.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        ) : null
      }
    />
  );

  if (games.length === 0) {
    return (
      <div className="mx-auto max-w-3xl">
        {header}
        <EmptyState
          icon={<BarChart3 className="size-8" aria-hidden />}
          title={t('stats.emptyTitle')}
          body={t('stats.emptyBody')}
        />
      </div>
    );
  }

  const shooting = summarizeShooting(records.shots, records.freeThrows);
  const fouls = summarizeFouls(records.fouls, filter.periodKey ? [filter.periodKey] : periods);
  const scoped = filter.matchId ? games.filter((g) => g.match.id === filter.matchId) : games;
  const heavy = heavyFoulGames(scoped).filter(
    (row) => !filter.playerId || row.playerId === filter.playerId,
  ).length;
  const gameLabel = (g: (typeof games)[number]) =>
    `${formatDate(g.match.date, i18n.language, { day: 'numeric', month: 'short' })} · ${g.match.opponent}`;
  const evolution = (pick: (s: typeof season.shooting) => Split) =>
    season.results.map((r) => {
      const value = pct(pick(r.shooting));
      return {
        y: value,
        label: `${r.opponent} · ${formatPct(pick(r.shooting), i18n.language)} (${pick(r.shooting).made}/${pick(r.shooting).attempted})`,
      };
    });
  const roster = [...players.values()]
    .map((player) => ({ player, summary: playerSummary(games, player.playerId) }))
    .sort((a, b) => (b.summary.averages?.points ?? 0) - (a.summary.averages?.points ?? 0));

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      {header}
      <p className="text-muted -mt-4 text-sm">{t('stats.scopeHint', { count: games.length })}</p>

      <Card>
        <SectionTitle>{t('stats.season')}</SectionTitle>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <StatTile
            label={t('stats.record')}
            value={t('stats.recordValue', { won: season.won, lost: season.lost })}
            detail={season.tied ? t('stats.tied', { count: season.tied }) : undefined}
          />
          <StatTile
            label={t('stats.pointsFor')}
            value={formatAverage(season.averages!.pointsFor, i18n.language)}
            detail={t('stats.perGame')}
          />
          <StatTile
            label={t('stats.pointsAgainst')}
            value={formatAverage(season.averages!.pointsAgainst, i18n.language)}
            detail={t('stats.perGame')}
          />
          <StatTile
            label={t('stats.margin')}
            value={formatSigned(season.averages!.margin, i18n.language)}
            detail={t('stats.perGame')}
          />
        </div>
        <ul className="mt-4 flex flex-col">
          {[...season.results].reverse().map((result) => (
            <li key={result.matchId} className="border-border border-t first:border-t-0">
              <Link
                to={`/matches/${result.matchId}`}
                className="hover:bg-surface-2 -mx-2 flex min-h-12 items-center gap-3 rounded-lg px-2"
              >
                <Badge tone={outcomeTone[result.outcome]}>
                  {t(`stats.outcome.${result.outcome}`)}
                </Badge>
                <span className="min-w-0 flex-1 truncate">
                  <span className="font-medium">{result.opponent}</span>{' '}
                  <span className="text-muted text-sm">
                    {formatDate(result.date, i18n.language, { day: 'numeric', month: 'short' })}
                  </span>
                </span>
                <span className="tabular font-bold">
                  {result.us}–{result.them}
                </span>
                <ChevronRight className="text-muted size-4" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </Card>

      <div className="bg-bg/95 sticky top-0 z-20 -mx-1 px-1 py-2 backdrop-blur">
        <FilterBar
          values={filter}
          onChange={setFilter}
          players={[...players.values()].map((p) => ({
            value: p.playerId,
            label: name(p.playerId),
          }))}
          matches={[...games].reverse().map((g) => ({ value: g.match.id, label: gameLabel(g) }))}
          periods={periods.map((key) => ({ value: key, label: periodKeyLabel(t, key, true) }))}
        />
      </div>

      <Card className="flex flex-col gap-4">
        <SectionTitle className="mb-0">{t('stats.shooting')}</SectionTitle>
        <ShootingTiles shooting={shooting} />
        <ShotChart shots={records.shots} title={t('stats.shotChart')} />
      </Card>

      {season.results.length >= 2 && !filter.matchId ? (
        <Card className="flex flex-col gap-4">
          <SectionTitle className="mb-0">{t('stats.evolution')}</SectionTitle>
          {(
            [
              ['fg', (s: typeof season.shooting) => s.fg],
              ['fg3', (s: typeof season.shooting) => s.fg3],
              ['ft', (s: typeof season.shooting) => s.ft],
            ] as const
          ).map(([key, pick]) => (
            <div key={key}>
              <h3 className="text-sm font-semibold">{t(`stats.${key}`)}</h3>
              <LineChart
                points={evolution(pick)}
                yMin={0}
                yMax={100}
                yTicks={[0, 50, 100]}
                formatTick={(v) => `${v}%`}
                ariaLabel={t('stats.evolutionOf', { stat: t(`stats.${key}`) })}
                height={120}
                dots
              />
            </div>
          ))}
          <p className="text-muted text-xs">{t('stats.evolutionHint')}</p>
        </Card>
      ) : null}

      <FoulsCard
        fouls={fouls}
        playerName={filter.playerId ? undefined : name}
        heavyGames={heavy}
        technicals={filter.playerId ? undefined : benchTechnicals(scoped)}
      />

      <Card>
        <SectionTitle>{t('stats.players')}</SectionTitle>
        <ul className="flex flex-col">
          {roster.map(({ player, summary }) => (
            <li key={player.playerId} className="border-border border-t first:border-t-0">
              <Link
                to={`/stats/${teamId}/players/${player.playerId}`}
                className="hover:bg-surface-2 -mx-2 flex min-h-14 items-center gap-3 rounded-lg px-2"
              >
                <span className="min-w-0 flex-1 truncate font-medium">{name(player.playerId)}</span>
                <span className="tabular text-muted text-sm">
                  {t('stats.ppg', {
                    value: formatAverage(summary.averages?.points ?? 0, i18n.language),
                  })}
                </span>
                <span className="tabular text-muted w-16 text-right text-sm">
                  {formatPct(summary.shooting.fg, i18n.language)}
                </span>
                <ChevronRight className="text-muted size-4" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
