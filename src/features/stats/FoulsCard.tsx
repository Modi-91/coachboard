import { useTranslation } from 'react-i18next';
import { FOUL_KINDS } from '@/core/schemas/match';
import type { FoulSummary } from '@/core/stats';
import { Card, SectionTitle } from '@/ui/components/Card';
import { Bars } from './Bars';
import { periodKeyLabel } from './format';
import { StatTile } from './StatTile';

/** Fouls by kind, by period and by moment in the period, plus team-level extras. */
export function FoulsCard({
  fouls,
  playerName,
  heavyGames,
  technicals,
}: {
  fouls: FoulSummary;
  playerName?: (playerId: string) => string;
  /** Games finished with 4 fouls or more (omitted on a single game). */
  heavyGames?: number;
  technicals?: { coach: number; bench: number };
}) {
  const { t } = useTranslation();
  return (
    <Card className="flex flex-col gap-4">
      <SectionTitle className="mb-0">{t('stats.fouls')}</SectionTitle>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatTile label={t('stats.foulsTotal')} value={fouls.total} />
        {FOUL_KINDS.filter((kind) => kind !== 'personal').map((kind) => (
          <StatTile key={kind} label={t(`fouls.${kind}`)} value={fouls.byKind[kind]} />
        ))}
      </div>

      {fouls.total > 0 ? (
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <h3 className="mb-2 text-sm font-semibold">{t('stats.foulsByPeriod')}</h3>
            <Bars
              label={t('stats.foulsByPeriod')}
              rows={fouls.byPeriod.map((row) => ({
                key: row.periodKey,
                label: periodKeyLabel(t, row.periodKey),
                value: row.count,
              }))}
            />
          </div>
          <div>
            <h3 className="mb-2 text-sm font-semibold">{t('stats.foulsByPhase')}</h3>
            <Bars
              label={t('stats.foulsByPhase')}
              rows={(['early', 'middle', 'late'] as const).map((phase) => ({
                key: phase,
                label: t(`stats.phase.${phase}`),
                value: fouls.byPhase[phase],
              }))}
            />
            <p className="text-muted mt-2 text-xs">{t('stats.phaseHint')}</p>
          </div>
        </div>
      ) : null}

      {playerName && fouls.byPlayer.length > 0 ? (
        <div>
          <h3 className="mb-2 text-sm font-semibold">{t('stats.foulsByPlayer')}</h3>
          <Bars
            label={t('stats.foulsByPlayer')}
            wide
            rows={fouls.byPlayer.slice(0, 8).map((row) => ({
              key: row.playerId,
              label: playerName(row.playerId),
              value: row.total,
            }))}
          />
        </div>
      ) : null}

      {heavyGames !== undefined || technicals ? (
        <ul className="text-muted flex flex-col gap-1 text-sm">
          {heavyGames !== undefined ? (
            <li>{t('stats.heavyFoulGames', { count: heavyGames })}</li>
          ) : null}
          {technicals ? (
            <li>
              {t('summary.coachTechs')}: {technicals.coach} · {t('summary.benchTechs')}:{' '}
              {technicals.bench}
            </li>
          ) : null}
        </ul>
      ) : null}
    </Card>
  );
}
