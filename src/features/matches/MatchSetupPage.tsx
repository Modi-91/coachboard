import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Check, Play } from 'lucide-react';
import { isValidJersey, sortRoster } from '@/core/roster';
import {
  DEFAULT_PERIOD_MINUTES,
  DEFAULT_TEAM_FOUL_LIMIT,
  type MatchFormat,
} from '@/core/schemas/match';
import { matchRepository } from '@/db/matches';
import { teamRepository } from '@/db/teams';
import { errorKey } from '@/i18n';
import { Button } from '@/ui/components/Button';
import { Card, SectionTitle } from '@/ui/components/Card';
import { TextField } from '@/ui/components/Field';
import { PageHeader } from '@/ui/components/PageHeader';
import { Segmented } from '@/ui/components/Segmented';
import { ListSkeleton } from '@/ui/components/Skeleton';
import { cn } from '@/ui/cn';
import { useToast } from '@/ui/toast';

function today(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export function MatchSetupPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const toast = useToast();
  const [params] = useSearchParams();
  const teams = useLiveQuery(() => teamRepository.listTeams());
  const [chosenTeamId, setTeamId] = useState<string | null>(params.get('team'));
  const teamId = chosenTeamId ?? teams?.[0]?.id ?? null;
  const roster = useLiveQuery(
    async () => (teamId ? sortRoster(await teamRepository.listPlayers(teamId)) : []),
    [teamId],
  );

  const [date, setDate] = useState(today);
  const [opponent, setOpponent] = useState('');
  const [competition, setCompetition] = useState('');
  const [venue, setVenue] = useState<'home' | 'away'>('home');
  const [format, setFormat] = useState<MatchFormat>('quarters');
  const [halfLimit, setHalfLimit] = useState(String(DEFAULT_TEAM_FOUL_LIMIT.halves));
  /** Empty means the default for the format (10 or 20 minutes). */
  const [periodMinutes, setPeriodMinutes] = useState('');
  // playerId -> jersey for this game (present when selected)
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<{ opponent?: string; players?: string }>({});
  const [busy, setBusy] = useState(false);

  const duplicates = useMemo(() => {
    const counts = new Map<string, number>();
    for (const jersey of Object.values(selected)) counts.set(jersey, (counts.get(jersey) ?? 0) + 1);
    return new Set([...counts].filter(([, n]) => n > 1).map(([jersey]) => jersey));
  }, [selected]);

  if (teams === undefined || roster === undefined) return <ListSkeleton rows={4} />;

  const toggle = (playerId: string, jersey: string) =>
    setSelected((current) => {
      const next = { ...current };
      if (playerId in next) delete next[playerId];
      else next[playerId] = jersey;
      return next;
    });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found: typeof errors = {};
    if (!opponent.trim()) found.opponent = t('errors.required');
    const count = Object.keys(selected).length;
    if (count === 0) found.players = t('errors.NO_PLAYERS_SELECTED');
    else if (duplicates.size > 0) found.players = t('errors.DUPLICATE_JERSEY_NUMBER');
    else if (Object.values(selected).some((jersey) => !isValidJersey(jersey)))
      found.players = t('errors.INVALID_JERSEY_NUMBER');
    setErrors(found);
    if (Object.keys(found).length > 0 || !teamId) return;

    setBusy(true);
    try {
      const players = roster
        .filter((player) => player.id in selected)
        .map((player) => ({
          playerId: player.id,
          jersey: selected[player.id]!,
          firstName: player.firstName,
          lastName: player.lastName,
        }));
      const match = await matchRepository.createMatch({
        teamId,
        date,
        opponent,
        competition,
        venue,
        format,
        players,
        teamFoulLimit:
          format === 'halves' ? Number(halfLimit) || DEFAULT_TEAM_FOUL_LIMIT.halves : undefined,
        periodMinutes: Number(periodMinutes) || DEFAULT_PERIOD_MINUTES[format],
      });
      navigate(`/matches/${match.id}/live`, { replace: true });
    } catch (error) {
      toast.show(t(errorKey(error)), { tone: 'error' });
      setBusy(false);
    }
  };

  const selectedCount = Object.keys(selected).length;

  return (
    <form onSubmit={submit} noValidate className="pb-24">
      <PageHeader
        back={
          <Link
            to="/matches"
            className="text-muted hover:text-text mb-2 inline-flex min-h-10 items-center gap-1 text-sm font-medium"
          >
            <ArrowLeft className="size-4" aria-hidden />
            {t('matches.title')}
          </Link>
        }
        title={t('setup.title')}
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="flex flex-col gap-4">
          {teams.length > 1 ? (
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              {t('setup.team')}
              <select
                className="border-border bg-surface-2 min-h-12 rounded-xl border px-3 text-base"
                value={teamId ?? ''}
                onChange={(e) => {
                  setTeamId(e.target.value);
                  setSelected({});
                }}
              >
                {teams.map((team) => (
                  <option key={team.id} value={team.id}>
                    {team.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <TextField
            label={t('setup.opponent')}
            placeholder={t('setup.opponentPlaceholder')}
            value={opponent}
            onChange={(e) => setOpponent(e.target.value)}
            error={errors.opponent}
            maxLength={60}
          />
          <div className="grid grid-cols-2 gap-3">
            <TextField
              label={t('setup.date')}
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
            <TextField
              label={`${t('setup.competition')} (${t('common.optional')})`}
              placeholder={t('setup.competitionPlaceholder')}
              value={competition}
              onChange={(e) => setCompetition(e.target.value)}
              maxLength={60}
            />
          </div>
          <Segmented
            label={t('setup.venue')}
            value={venue}
            options={[
              { value: 'home', label: t('matches.home') },
              { value: 'away', label: t('matches.away') },
            ]}
            onChange={setVenue}
          />
          <Segmented
            label={t('setup.format')}
            value={format}
            options={[
              { value: 'quarters', label: t('setup.quarters') },
              { value: 'halves', label: t('setup.halves') },
            ]}
            onChange={setFormat}
          />
          {format === 'halves' ? (
            <TextField
              label={t('setup.teamFoulLimit')}
              hint={t('setup.teamFoulLimitHint')}
              type="number"
              inputMode="numeric"
              min={1}
              max={20}
              value={halfLimit}
              onChange={(e) => setHalfLimit(e.target.value)}
            />
          ) : null}
          <TextField
            label={t('setup.periodMinutes')}
            hint={t('setup.periodMinutesHint')}
            type="number"
            inputMode="numeric"
            min={1}
            max={30}
            placeholder={String(DEFAULT_PERIOD_MINUTES[format])}
            value={periodMinutes}
            onChange={(e) => setPeriodMinutes(e.target.value)}
          />
        </Card>

        <Card>
          <div className="mb-1 flex items-center justify-between gap-2">
            <SectionTitle className="mb-0">{t('setup.players')}</SectionTitle>
            {roster.length > 0 ? (
              <button
                type="button"
                className="text-accent min-h-10 rounded-lg px-2 text-sm font-semibold"
                onClick={() =>
                  setSelected(Object.fromEntries(roster.map((p) => [p.id, p.usualJersey])))
                }
              >
                {t('setup.selectAll')}
              </button>
            ) : null}
          </div>
          <p className="text-muted mb-3 text-sm">{t('setup.playersHint')}</p>
          {roster.length === 0 ? (
            <p className="text-muted">
              {t('setup.noPlayers')}{' '}
              {teamId ? (
                <Link className="text-accent font-semibold" to={`/teams/${teamId}`}>
                  {t('setup.addPlayers')}
                </Link>
              ) : null}
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {roster.map((player) => {
                const isSelected = player.id in selected;
                const jersey = selected[player.id] ?? player.usualJersey;
                const dup = isSelected && duplicates.has(jersey);
                return (
                  <li
                    key={player.id}
                    className={cn(
                      'flex items-center gap-3 rounded-xl border-2 p-2 transition-colors',
                      isSelected ? 'border-accent/70 bg-accent/10' : 'border-border',
                      dup && 'border-missed',
                    )}
                  >
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={isSelected}
                      onClick={() => toggle(player.id, player.usualJersey)}
                      className="flex min-h-12 flex-1 items-center gap-3 text-left"
                    >
                      <span
                        className={cn(
                          'flex size-7 shrink-0 items-center justify-center rounded-lg border-2',
                          isSelected ? 'border-accent bg-accent text-on-accent' : 'border-border',
                        )}
                      >
                        {isSelected ? <Check className="size-4" aria-hidden /> : null}
                      </span>
                      <span className="truncate font-medium">
                        {player.firstName} <span className="font-bold">{player.lastName}</span>
                      </span>
                    </button>
                    <input
                      aria-label={`${t('roster.jersey')} ${player.firstName} ${player.lastName}`}
                      inputMode="numeric"
                      disabled={!isSelected}
                      value={jersey}
                      onChange={(e) =>
                        setSelected((current) => ({
                          ...current,
                          [player.id]: e.target.value.replace(/[^0-9]/g, '').slice(0, 2),
                        }))
                      }
                      className={cn(
                        'tabular bg-surface-2 h-12 w-16 rounded-xl border text-center text-lg font-bold disabled:opacity-40',
                        dup ? 'border-missed text-missed' : 'border-border',
                      )}
                    />
                  </li>
                );
              })}
            </ul>
          )}
          {[...duplicates].map((jersey) => (
            <p key={jersey} role="alert" className="text-missed mt-2 text-sm">
              {t('setup.duplicate', { jersey })}
            </p>
          ))}
          {errors.players ? (
            <p role="alert" className="text-missed mt-2 text-sm">
              {errors.players}
            </p>
          ) : null}
        </Card>
      </div>

      <div className="safe-bottom border-border bg-bg/95 fixed inset-x-0 bottom-16 z-30 border-t px-4 py-3 backdrop-blur lg:static lg:mt-6 lg:border-0 lg:bg-transparent lg:p-0">
        <div className="mx-auto flex max-w-5xl items-center gap-3">
          <p className="text-muted flex-1 text-sm">
            {t('setup.selectedCount', { count: selectedCount })}
          </p>
          <Button
            type="submit"
            size="lg"
            disabled={busy}
            icon={<Play className="size-5" aria-hidden />}
          >
            {t('setup.start')}
          </Button>
        </div>
      </div>
    </form>
  );
}
