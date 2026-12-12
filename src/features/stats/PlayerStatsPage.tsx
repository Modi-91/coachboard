import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft } from 'lucide-react';
import {
  availablePeriods,
  collectRecords,
  completedGames,
  playerSummary,
  summarizeFouls,
  summarizeShooting,
} from '@/core/stats';
import { formatDate } from '@/i18n/format';
import { Card, SectionTitle } from '@/ui/components/Card';
import { PageHeader } from '@/ui/components/PageHeader';
import { ListSkeleton } from '@/ui/components/Skeleton';
import { FilterBar } from './FilterBar';
import { NO_FILTER, type FilterValues } from './filters';
import { formatAverage, periodKeyLabel } from './format';
import { FoulsCard } from './FoulsCard';
import { LineChart } from './LineChart';
import { niceTicks } from './ticks';
import { ShootingTiles, StatTile } from './StatTile';
import { ShotChart } from './ShotChart';
import { playersOf, useTeamGames } from './useTeamGames';

const pair = (made: number, attempted: number) => `${made}/${attempted}`;

/** A player's card: averages, shooting, shot chart, points per game and game log. */
export function PlayerStatsPage() {
  const { teamId = '', playerId = '' } = useParams();
  const { t, i18n } = useTranslation();
  const allGames = useTeamGames(teamId);
  const [filter, setFilter] = useState<FilterValues>(NO_FILTER);

  const games = useMemo(
    () =>
      completedGames(allGames ?? []).filter((g) =>
        g.match.players.some((p) => p.playerId === playerId),
      ),
    [allGames, playerId],
  );
  const summary = useMemo(() => playerSummary(games, playerId), [games, playerId]);
  const periods = useMemo(() => availablePeriods(games), [games]);
  const records = useMemo(
    () => collectRecords(games, { ...filter, playerId }),
    [games, filter, playerId],
  );

  if (allGames === undefined) return <ListSkeleton rows={4} />;
  const player = playersOf(games).get(playerId);
  const back = (
    <Link
      to={`/stats?team=${teamId}`}
      className="text-muted hover:text-text mb-2 inline-flex min-h-10 items-center gap-1 text-sm font-medium"
    >
      <ArrowLeft className="size-4" aria-hidden />
      {t('stats.title')}
    </Link>
  );
  if (!player || !summary.averages) {
    return (
      <div className="mx-auto max-w-3xl">
        <PageHeader title={t('stats.playerTitle')} back={back} />
        <p className="text-muted">{t('stats.playerEmpty')}</p>
      </div>
    );
  }

  const signedAverage = (n: number, lang: string) =>
    `${n > 0 ? '+' : n < 0 ? '−' : ''}${formatAverage(Math.abs(n), lang)}`;
  const shortDate = (iso: string) =>
    formatDate(iso, i18n.language, { day: 'numeric', month: 'short' });
  const maxPoints = Math.max(...summary.lines.map((l) => l.points), 4);
  const ticks = niceTicks(0, maxPoints, 3);

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <PageHeader
        title={`${player.firstName} ${player.lastName}`}
        subtitle={`#${player.jersey} · ${t('stats.gamesPlayed', { count: summary.games })}`}
        back={back}
      />

      <Card>
        <SectionTitle>{t('stats.averages')}</SectionTitle>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <StatTile
            label={t('stats.points')}
            value={formatAverage(summary.averages.points, i18n.language)}
            detail={t('stats.perGame')}
          />
          <StatTile
            label={t('stats.fouls')}
            value={formatAverage(summary.averages.fouls, i18n.language)}
            detail={t('stats.perGame')}
          />
          <StatTile label={t('stats.fourPlusGames')} value={summary.fourPlusFoulGames} />
          <StatTile label={t('stats.fouledOutGames')} value={summary.fouledOutGames} />
          {summary.averages.minutes !== null ? (
            <>
              <StatTile
                label={t('stats.minutes')}
                value={formatAverage(summary.averages.minutes, i18n.language)}
                detail={t('stats.perGame')}
              />
              <StatTile
                label={t('stats.plusMinus')}
                value={signedAverage(summary.averages.plusMinus ?? 0, i18n.language)}
                detail={t('stats.perGame')}
              />
            </>
          ) : null}
        </div>
      </Card>

      {summary.lines.length >= 2 ? (
        <Card>
          <SectionTitle>{t('stats.pointsEvolution')}</SectionTitle>
          <LineChart
            points={summary.lines.map((line) => ({
              y: line.points,
              label: `${shortDate(line.date)} · ${line.opponent} · ${t('stats.pts', { count: line.points })}`,
            }))}
            yMin={0}
            yMax={ticks.at(-1) ?? maxPoints}
            yTicks={ticks}
            formatTick={String}
            ariaLabel={t('stats.pointsEvolution')}
            height={140}
            dots
          />
        </Card>
      ) : null}

      <div className="bg-bg/95 sticky top-0 z-20 -mx-1 px-1 py-2 backdrop-blur">
        <FilterBar
          values={filter}
          onChange={setFilter}
          matches={[...games].reverse().map((g) => ({
            value: g.match.id,
            label: `${shortDate(g.match.date)} · ${g.match.opponent}`,
          }))}
          periods={periods.map((key) => ({ value: key, label: periodKeyLabel(t, key, true) }))}
        />
      </div>

      <Card className="flex flex-col gap-4">
        <SectionTitle className="mb-0">{t('stats.shooting')}</SectionTitle>
        <ShootingTiles shooting={summarizeShooting(records.shots, records.freeThrows)} />
        <ShotChart shots={records.shots} title={t('stats.shotChart')} />
      </Card>

      <FoulsCard
        fouls={summarizeFouls(records.fouls, filter.periodKey ? [filter.periodKey] : periods)}
      />

      <Card>
        <SectionTitle>{t('stats.gameLog')}</SectionTitle>
        <div className="overflow-x-auto">
          <table className="tabular w-full text-sm">
            <thead>
              <tr className="text-muted text-right">
                <th className="py-2 text-left font-medium">{t('stats.game')}</th>
                <th className="px-2 font-bold">{t('summary.pts')}</th>
                <th className="px-2 font-medium">{t('summary.fg2')}</th>
                <th className="px-2 font-medium">{t('summary.fg3')}</th>
                <th className="px-2 font-medium">{t('summary.ft')}</th>
                <th className="px-2 font-medium">{t('summary.pf')}</th>
              </tr>
            </thead>
            <tbody>
              {[...summary.lines].reverse().map((line) => (
                <tr key={line.matchId} className="border-border border-t text-right">
                  <td className="py-2 text-left">
                    <Link to={`/matches/${line.matchId}`} className="hover:underline">
                      {shortDate(line.date)} · {line.opponent}
                    </Link>
                  </td>
                  <td className="px-2 font-bold">{line.points}</td>
                  <td className="px-2">
                    {pair(line.shooting.fg2.made, line.shooting.fg2.attempted)}
                  </td>
                  <td className="px-2">
                    {pair(line.shooting.fg3.made, line.shooting.fg3.attempted)}
                  </td>
                  <td className="px-2">
                    {pair(line.shooting.ft.made, line.shooting.ft.attempted)}
                  </td>
                  <td className="px-2">
                    {line.fouls}
                    {line.fouledOut ? ' ⊘' : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
