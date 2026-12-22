import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, CheckCircle2, Flag, Lock, Play, Share2 } from 'lucide-react';
import { shareFileName } from '@/core/share';
import { shareRepository } from '@/db/share';
import { useSettings } from '@/app/settings-context';
import { BackupReminder } from '@/features/backup/BackupReminder';
import { ShareDialog } from '@/features/share/ShareDialog';
import { endMatchCommand, undoLastCommand } from '@/core/match/commands';
import { matchRepository } from '@/db/matches';
import { errorKey } from '@/i18n';
import { formatDate } from '@/i18n/format';
import { Badge, JerseyChip } from '@/ui/components/Badge';
import { Button } from '@/ui/components/Button';
import { Card, SectionTitle } from '@/ui/components/Card';
import { ListSkeleton } from '@/ui/components/Skeleton';
import { cn } from '@/ui/cn';
import { useToast } from '@/ui/toast';
import { GameStats } from '@/features/stats/GameStats';
import { RecapCard } from '@/features/recap/RecapCard';
import { useRecap } from '@/features/recap/useRecap';
import { periodLabel, signed } from './labels';
import { useMatch } from './useMatch';

const pair = (made: number, attempted: number) => `${made}/${attempted}`;
const minutesOf = (seconds: number | null) =>
  seconds === null ? '–' : String(Math.round(seconds / 60));

/** End-of-game summary: final score, score by period, player lines. The coach validates it. */
export function MatchSummaryPage() {
  const { matchId = '' } = useParams();
  const data = useMatch(matchId);
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const { settings } = useSettings();
  const [sharing, setSharing] = useState(false);
  const recapJob = useRecap(data?.match);
  if (data === undefined) return <ListSkeleton rows={4} />;
  if (data === null) return <p className="text-muted">{t('errors.MATCH_NOT_FOUND')}</p>;
  const { match, state, run, readOnly } = data;

  const outcome =
    state.score.us > state.score.them ? 'won' : state.score.us < state.score.them ? 'lost' : 'tied';
  const periods = Array.from({ length: state.period }, (_, i) => i + 1);
  // Playing time and plus-minus exist only when a five was set during the game.
  const tracked = state.players.some((p) => p.seconds !== null);
  const players = [...state.players].sort(
    (a, b) => b.points - a.points || Number(a.jersey) - Number(b.jersey),
  );
  const totals = state.players.reduce(
    (acc, p) => ({
      fg2m: acc.fg2m + p.shooting.fg2m,
      fg2a: acc.fg2a + p.shooting.fg2a,
      fg3m: acc.fg3m + p.shooting.fg3m,
      fg3a: acc.fg3a + p.shooting.fg3a,
      ftm: acc.ftm + p.shooting.ftm,
      fta: acc.fta + p.shooting.fta,
      fouls: acc.fouls + p.fouls.total,
    }),
    { fg2m: 0, fg2a: 0, fg3m: 0, fg3a: 0, ftm: 0, fta: 0, fouls: 0 },
  );
  const safe = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
    } catch (error) {
      toast.show(t(errorKey(error)), { tone: 'error' });
    }
  };

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <Link
        to="/matches"
        className="text-muted hover:text-text inline-flex min-h-10 items-center gap-1 text-sm font-medium"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {t('matches.title')}
      </Link>
      {sharing ? (
        <ShareDialog
          title={t('share.matchTitle')}
          intro={t('share.matchIntro')}
          onClose={() => setSharing(false)}
          load={async () => ({
            fileName: shareFileName('match', match.opponent, match.date),
            json: JSON.stringify(await shareRepository.exportMatch(match.id)),
          })}
        />
      ) : null}

      <Card className="text-center">
        <p className="text-muted text-sm">
          {formatDate(match.date, i18n.language, { dateStyle: 'full' })}
          {match.competition ? ` · ${match.competition}` : ''}
        </p>
        <div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
          <div>
            <p className="truncate font-semibold">{match.teamName}</p>
            <p className="tabular text-6xl font-extrabold">{state.score.us}</p>
          </div>
          <Badge tone={outcome === 'won' ? 'made' : outcome === 'lost' ? 'missed' : 'neutral'}>
            {t(`summary.${outcome}`)}
          </Badge>
          <div>
            <p className="truncate font-semibold">{match.opponent}</p>
            <p className="tabular text-6xl font-extrabold">{state.score.them}</p>
          </div>
        </div>
        <p className="text-muted mt-2 text-sm">
          {state.ended ? t('summary.final') : t('matches.status.live')} ·{' '}
          {t(`matches.status.${match.status}`)}
        </p>
      </Card>

      {state.ended ? <RecapCard match={match} state={state} job={recapJob} /> : null}

      <Card>
        <SectionTitle>{t('summary.byPeriod')}</SectionTitle>
        <div className="overflow-x-auto">
          <table className="tabular w-full text-center text-sm">
            <thead>
              <tr className="text-muted">
                <th className="py-2 text-left font-medium">{t('summary.team')}</th>
                {periods.map((p) => (
                  <th key={p} className="px-1.5 py-2 font-medium sm:px-2">
                    {periodLabel(t, p, match.format)}
                  </th>
                ))}
                <th className="px-1.5 py-2 font-bold sm:px-2">{t('summary.pts')}</th>
              </tr>
            </thead>
            <tbody>
              {(['us', 'them'] as const).map((side) => (
                <tr key={side} className="border-border border-t">
                  <th className="py-2 text-left font-semibold">
                    <span className="block max-w-28 truncate sm:max-w-none">
                      {side === 'us' ? match.teamName : match.opponent}
                    </span>
                  </th>
                  {periods.map((p) => (
                    <td key={p} className="px-1.5 py-2 sm:px-2">
                      {state.scoreByPeriod[side][p - 1] ?? 0}
                    </td>
                  ))}
                  <td className="px-1.5 py-2 font-bold sm:px-2">{state.score[side]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <SectionTitle>{t('summary.boxScore')}</SectionTitle>
        <div className="overflow-x-auto">
          <table className="tabular w-full text-sm">
            <thead>
              <tr className="text-muted text-right">
                <th className="py-2 text-left font-medium">{t('summary.player')}</th>
                <th className="px-1.5 font-bold sm:px-2">{t('summary.pts')}</th>
                <th className="px-1.5 font-medium sm:px-2">{t('summary.fg2')}</th>
                <th className="px-1.5 font-medium sm:px-2">{t('summary.fg3')}</th>
                <th className="px-1.5 font-medium sm:px-2">{t('summary.ft')}</th>
                <th className="px-1.5 font-medium sm:px-2">{t('summary.pf')}</th>
                {tracked ? (
                  <>
                    <th className="px-1.5 font-medium sm:px-2">{t('summary.min')}</th>
                    <th className="px-1.5 font-medium sm:px-2">{t('summary.plusMinus')}</th>
                  </>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {players.map((p) => (
                <tr key={p.playerId} className="border-border border-t text-right">
                  <th className="py-1.5 text-left font-medium">
                    <span className="flex items-center gap-2">
                      <JerseyChip number={p.jersey} className="size-7 shrink-0 text-sm sm:size-8" />
                      <span className="max-w-18 truncate sm:max-w-none">{p.lastName}</span>
                    </span>
                  </th>
                  <td className="px-1.5 font-bold sm:px-2">{p.points}</td>
                  <td className="px-1.5 sm:px-2">{pair(p.shooting.fg2m, p.shooting.fg2a)}</td>
                  <td className="px-1.5 sm:px-2">{pair(p.shooting.fg3m, p.shooting.fg3a)}</td>
                  <td className="px-1.5 sm:px-2">{pair(p.shooting.ftm, p.shooting.fta)}</td>
                  <td
                    className={cn(
                      'px-1.5 sm:px-2',
                      p.status === 'warning' && 'text-warning font-bold',
                      p.status === 'fouled_out' && 'text-missed font-bold',
                    )}
                  >
                    {p.fouls.total}
                    {p.status === 'fouled_out' ? (
                      <span className="hidden sm:inline"> {t('live.fouledOut')}</span>
                    ) : null}
                  </td>
                  {tracked ? (
                    <>
                      <td className="px-1.5 sm:px-2">{minutesOf(p.seconds)}</td>
                      <td className="px-1.5 sm:px-2">{signed(p.plusMinus ?? 0)}</td>
                    </>
                  ) : null}
                </tr>
              ))}
              <tr className="border-border border-t-2 text-right font-bold">
                <th className="py-2 text-left">{t('summary.team')}</th>
                <td className="px-1.5 sm:px-2">{players.reduce((n, p) => n + p.points, 0)}</td>
                <td className="px-1.5 sm:px-2">{pair(totals.fg2m, totals.fg2a)}</td>
                <td className="px-1.5 sm:px-2">{pair(totals.fg3m, totals.fg3a)}</td>
                <td className="px-1.5 sm:px-2">{pair(totals.ftm, totals.fta)}</td>
                <td className="px-1.5 sm:px-2">{totals.fouls}</td>
                {tracked ? (
                  <>
                    <td className="px-1.5 sm:px-2" />
                    <td className="px-1.5 sm:px-2" />
                  </>
                ) : null}
              </tr>
            </tbody>
          </table>
        </div>
        {state.coach.coachTechnicals + state.coach.benchTechnicals > 0 ? (
          <p className="text-muted mt-3 text-sm">
            {t('summary.coachTechs')}: {state.coach.coachTechnicals} · {t('summary.benchTechs')}:{' '}
            {state.coach.benchTechnicals}
            {state.coach.ejected ? ` · ${t('live.coachEjected')}` : ''}
          </p>
        ) : null}
      </Card>

      {state.lineups.length > 0 ? (
        <Card>
          <SectionTitle>{t('summary.lineups')}</SectionTitle>
          <div className="overflow-x-auto">
            <table className="tabular w-full text-sm">
              <thead>
                <tr className="text-muted text-right">
                  <th className="py-2 text-left font-medium">{t('summary.five')}</th>
                  <th className="px-1.5 font-medium sm:px-2">{t('summary.min')}</th>
                  <th className="px-1.5 font-medium sm:px-2">{t('summary.forAgainst')}</th>
                  <th className="px-1.5 font-bold sm:px-2">{t('summary.plusMinus')}</th>
                </tr>
              </thead>
              <tbody>
                {state.lineups.slice(0, 6).map((line) => (
                  <tr key={line.playerIds.join()} className="border-border border-t text-right">
                    <th className="py-1.5 text-left font-medium">
                      {line.playerIds
                        .map((id) => match.players.find((p) => p.playerId === id)?.jersey ?? '?')
                        .sort((a, b) => Number(a) - Number(b))
                        .map((jersey) => `#${jersey}`)
                        .join(' ')}
                    </th>
                    <td className="px-1.5 sm:px-2">{minutesOf(line.seconds)}</td>
                    <td className="px-1.5 sm:px-2">
                      {line.pointsFor}–{line.pointsAgainst}
                    </td>
                    <td
                      className={cn(
                        'px-1.5 font-bold sm:px-2',
                        line.plusMinus > 0 && 'text-made',
                        line.plusMinus < 0 && 'text-missed',
                      )}
                    >
                      {signed(line.plusMinus)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}

      {match.status === 'validated' &&
      (!settings.lastBackupAt || settings.lastBackupAt < match.updatedAt) ? (
        <BackupReminder force />
      ) : null}

      <Button
        variant="secondary"
        size="lg"
        icon={<Share2 className="size-5" aria-hidden />}
        onClick={() => setSharing(true)}
      >
        {t('share.shareMatch')}
      </Button>

      {match.status === 'validated' ? (
        <p className="text-muted flex items-center justify-center gap-2">
          <Lock className="size-4" aria-hidden />
          {t('summary.validated')}
        </p>
      ) : readOnly ? null : !state.ended ? (
        <Card className="flex flex-col gap-3">
          <p className="text-muted text-sm">{t('summary.endHint')}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Link to={`/matches/${match.id}/live`} className="flex">
              <Button
                variant="secondary"
                size="lg"
                block
                tabIndex={-1}
                icon={<Play className="size-5" aria-hidden />}
              >
                {t('summary.backToLive')}
              </Button>
            </Link>
            <Button
              size="lg"
              icon={<Flag className="size-5" aria-hidden />}
              onClick={() => safe(() => run(endMatchCommand))}
            >
              {t('summary.endNow')}
            </Button>
          </div>
        </Card>
      ) : (
        <Card className="flex flex-col gap-3">
          <p className="text-muted text-sm">{t('summary.validateHint')}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Button
              variant="secondary"
              size="lg"
              icon={<Play className="size-5" aria-hidden />}
              onClick={() => safe(() => run(undoLastCommand))}
            >
              {t('summary.resume')}
            </Button>
            <Button
              size="lg"
              icon={<CheckCircle2 className="size-5" aria-hidden />}
              onClick={() =>
                safe(async () => {
                  await matchRepository.validateMatch(match.id);
                  toast.show(t('summary.validated'));
                  // The recap is written in the background: the coach can leave the page.
                  void recapJob.generate({ auto: true });
                })
              }
            >
              {t('summary.validate')}
            </Button>
          </div>
        </Card>
      )}

      <GameStats game={{ match, state }} />
    </div>
  );
}
