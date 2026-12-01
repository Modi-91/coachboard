import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  availablePeriods,
  collectRecords,
  scoreFlow,
  summarizeFouls,
  summarizeShooting,
  type GameRecord,
} from '@/core/stats';
import { Card, SectionTitle } from '@/ui/components/Card';
import { FilterBar } from './FilterBar';
import { NO_FILTER, type FilterValues } from './filters';
import { formatSigned, periodKeyLabel } from './format';
import { FoulsCard } from './FoulsCard';
import { LineChart } from './LineChart';
import { niceTicks } from './ticks';
import { ShootingTiles } from './StatTile';
import { ShotChart } from './ShotChart';
import { playerName, playersOf } from './useTeamGames';

/** Charts of one game, below its summary: score flow, shooting and fouls. */
export function GameStats({ game }: { game: GameRecord }) {
  const { t, i18n } = useTranslation();
  const [filter, setFilter] = useState<FilterValues>(NO_FILTER);
  const games = useMemo(() => [game], [game]);
  const flow = useMemo(() => scoreFlow(game), [game]);
  const periods = useMemo(() => availablePeriods(games), [games]);
  const players = useMemo(() => playersOf(games), [games]);
  const records = useMemo(() => collectRecords(games, filter), [games, filter]);
  const name = (playerId: string) => playerName(players.get(playerId));

  const margins = flow.map((p) => p.margin);
  const ticks = niceTicks(Math.min(0, ...margins), Math.max(0, ...margins), 4);
  const markers = flow
    .map((point, index) => ({ index, key: point.periodKey }))
    .filter((point, i, all) => i > 0 && point.key !== all[i - 1]!.key)
    .map(({ index, key }) => ({ index, label: periodKeyLabel(t, key) }));

  return (
    <>
      {flow.length > 2 ? (
        <Card>
          <SectionTitle>{t('stats.scoreFlow')}</SectionTitle>
          <LineChart
            points={flow.map((point) => ({
              y: point.margin,
              label: `${periodKeyLabel(t, point.periodKey)} · ${point.us}–${point.them} (${formatSigned(point.margin, i18n.language)})`,
            }))}
            yMin={ticks[0] ?? 0}
            yMax={ticks.at(-1) ?? 1}
            yTicks={ticks}
            baseline={0}
            formatTick={(v) => formatSigned(v, i18n.language)}
            markers={[{ index: 0, label: periodKeyLabel(t, flow[0]!.periodKey) }, ...markers]}
            ariaLabel={t('stats.scoreFlowAria', {
              us: game.state.score.us,
              them: game.state.score.them,
            })}
          />
          <p className="text-muted mt-2 text-xs">{t('stats.scoreFlowHint')}</p>
        </Card>
      ) : null}

      <div className="bg-bg/95 sticky top-0 z-20 -mx-1 px-1 py-2 backdrop-blur">
        <FilterBar
          values={filter}
          onChange={setFilter}
          players={[...players.values()].map((p) => ({
            value: p.playerId,
            label: name(p.playerId),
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
        playerName={filter.playerId ? undefined : name}
      />
    </>
  );
}
