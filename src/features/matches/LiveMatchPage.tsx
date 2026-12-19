import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import {
  ArrowDownUp,
  ArrowRightLeft,
  ArrowLeft,
  Check,
  ChevronRight,
  Flag,
  Gavel,
  History,
  Lock,
  Minus,
  Timer,
  Undo2,
  Users,
  Whistle,
  X,
} from 'lucide-react';
import { shotValueAt, type CourtPoint } from '@/core/court/geometry';
import {
  advancePeriodCommand,
  benchTechnicalCommand,
  endMatchCommand,
  foulCommand,
  freeThrowCommand,
  lineupCommand,
  lineupSize,
  minusOneOpponentFoulCommand,
  minusOnePlayerFoulCommand,
  minusOnePointCommand,
  opponentFoulCommand,
  opponentScoreCommand,
  playersWithFouls,
  shotCommand,
  substitutionCommand,
  timeoutCommand,
  undoLastCommand,
} from '@/core/match/commands';
import { newAlerts, type LiveAlert } from '@/core/match/alerts';
import type { MatchState } from '@/core/match/replay';
import {
  FOUL_KINDS,
  type FoulKind,
  type Match,
  type MatchEvent,
  type NewMatchEvent,
} from '@/core/schemas/match';
import { useSettings } from '@/app/settings-context';
import { errorKey } from '@/i18n';
import { Button } from '@/ui/components/Button';
import { Dialog, DialogBody } from '@/ui/components/Dialog';
import { ListSkeleton } from '@/ui/components/Skeleton';
import { HalfCourt } from '@/ui/court/HalfCourt';
import { useElementWidth } from '@/ui/court/useElementWidth';
import { cn } from '@/ui/cn';
import { tapFeedback } from '@/ui/haptics';
import { useToast } from '@/ui/toast';
import { HistorySheet } from './HistorySheet';
import { formatClock, jerseyOf, periodLabel } from './labels';
import { PlayerGrid } from './PlayerGrid';
import { Scoreboard } from './Scoreboard';
import { useMatch } from './useMatch';
import { HandoffDialog } from '@/features/share/HandoffDialog';
import { VoiceEntry } from './VoiceEntry';

type Flow =
  /** A shot: tapped on the court, or from the quick buttons (no position). */
  | { kind: 'shot'; point?: CourtPoint; playerId?: string; value: 2 | 3 }
  | { kind: 'ft'; playerId?: string }
  | { kind: 'foul'; playerId?: string }
  | { kind: 'bench' }
  | { kind: 'timeout' }
  | { kind: 'lineup' }
  | { kind: 'sub' }
  | { kind: 'minus'; what?: 'point' | 'foul'; team?: 'us' | 'them' }
  | { kind: 'history' }
  | null;

export function LiveMatchPage() {
  const { matchId = '' } = useParams();
  const data = useMatch(matchId);
  const { t } = useTranslation();
  if (data === undefined) return <ListSkeleton rows={4} />;
  if (data === null) {
    return (
      <p className="text-muted">
        {t('errors.MATCH_NOT_FOUND')}{' '}
        <Link to="/matches" className="text-accent font-semibold">
          {t('matches.title')}
        </Link>
      </p>
    );
  }
  return <LiveEntry {...data} />;
}

function LiveEntry({ match, state, readOnly, run }: NonNullable<ReturnType<typeof useMatch>>) {
  const { t } = useTranslation();
  const toast = useToast();
  const navigate = useNavigate();
  const { settings } = useSettings();
  // A new game opens on the starting five; skipping it keeps the usual entry.
  const [flow, setFlow] = useState<Flow>(() =>
    !readOnly && !state.ended && state.onCourt === null && state.history.length === 0
      ? { kind: 'lineup' }
      : null,
  );
  const [handingOff, setHandingOff] = useState(false);
  const [courtRef, courtWidth] = useElementWidth<HTMLDivElement>();
  const locked = readOnly || state.ended;
  const ctx = { match, state };
  const quickShots = !settings.placeShotsOnCourt;

  // Live alerts: compare each new state with the previous one (works offline, no AI).
  const previous = useRef<MatchState | null>(null);
  useEffect(() => {
    const before = previous.current;
    previous.current = state;
    if (!before || locked) return;
    const alerts = newAlerts(before, state, match, settings.liveAlerts);
    if (alerts.length === 0) return;
    tapFeedback([80, 60, 80]);
    for (const alert of alerts) {
      toast.show(alertText(t, match, alert), { tone: 'warning', durationMs: 7000 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  /** Runs a command, closes the flow and confirms with a toast offering "Undo". */
  const act = async (
    build: (c: typeof ctx) => NewMatchEvent,
    message?: (event: MatchEvent, after: MatchState) => string,
  ) => {
    try {
      const event = await run(build);
      setFlow(null);
      tapFeedback(15);
      if (message) {
        toast.show(message(event, state), {
          tone: 'success',
          durationMs: 4000,
          action: {
            label: t('live.undoToast'),
            onClick: () =>
              void run((c) => ({
                type: 'void',
                period: c.state.period,
                payload: { targetId: event.id },
              })),
          },
        });
      }
    } catch (error) {
      toast.show(t(errorKey(error)), { tone: 'error' });
    }
  };

  const jersey = (playerId: string) => jerseyOf(match, playerId);
  const hasShots = state.history.some((item) => item.event.type === 'shot');
  const line = (playerId: string) => state.players.find((p) => p.playerId === playerId);

  const foulMessage = (playerId: string, kind: FoulKind) => {
    const before = line(playerId);
    const total = (before?.fouls.total ?? 0) + 1;
    if (kind === 'disqualifying' || total >= match.rules.personalFoulLimit) {
      return t('live.recorded.fouledOut', {
        jersey: jersey(playerId),
        reason:
          kind === 'disqualifying'
            ? t('fouls.reasons.disqualifying')
            : t('fouls.reasons.personal_limit', { count: total }),
      });
    }
    if (total >= match.rules.warnAt)
      return t('live.recorded.warning', { jersey: jersey(playerId), count: total });
    return t('live.recorded.foul', { jersey: jersey(playerId), kind: t(`fouls.${kind}`) });
  };

  const nextPeriodLabel =
    state.nextPeriod === 'overtime'
      ? t('live.overtime', { minutes: match.rules.overtimeMinutes })
      : t('live.nextPeriod');

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <Link
          to="/matches"
          className="text-muted hover:text-text inline-flex min-h-11 items-center gap-1 text-sm font-medium"
        >
          <ArrowLeft className="size-4" aria-hidden />
          {t('matches.title')}
        </Link>
        <div className="flex gap-1">
          {!locked ? (
            <ToolbarButton
              onClick={() => setFlow({ kind: 'lineup' })}
              icon={<Users className="size-5" aria-hidden />}
              warning={state.mustSubOut.length > 0}
            >
              {t('live.lineupButton')}
            </ToolbarButton>
          ) : null}
          {!readOnly && !state.ended ? (
            <ToolbarButton
              onClick={() => setHandingOff(true)}
              icon={<ArrowRightLeft className="size-5" aria-hidden />}
            >
              {t('handoff.button')}
            </ToolbarButton>
          ) : null}
          <ToolbarButton
            onClick={() => setFlow({ kind: 'history' })}
            icon={<History className="size-5" aria-hidden />}
          >
            {t('live.history')}
          </ToolbarButton>
          <ToolbarButton
            onClick={() => navigate(`/matches/${match.id}`)}
            icon={<Flag className="size-5" aria-hidden />}
          >
            {state.ended ? t('summary.title') : t('live.endGame')}
          </ToolbarButton>
        </div>
      </div>

      <div className="bg-bg/90 sticky top-0 z-20 -mx-1 px-1 pt-1 pb-1 backdrop-blur">
        <Scoreboard match={match} state={state} />
      </div>

      {readOnly ? (
        <p className="border-border bg-surface-2 flex items-center gap-2 rounded-xl border p-3 text-sm">
          <Lock className="text-muted size-4 shrink-0" aria-hidden />
          {match.status === 'validated' ? t('summary.validated') : t('handoff.readOnly')}
        </p>
      ) : null}
      {handingOff ? <HandoffDialog match={match} onClose={() => setHandingOff(false)} /> : null}

      {!locked ? <VoiceEntry match={match} state={state} run={run} /> : null}

      {quickShots ? null : (
        <div
          ref={courtRef}
          className="rounded-card relative mx-auto w-full overflow-hidden"
          style={{ maxWidth: COURT_MAX_WIDTH }}
        >
          <HalfCourt
            width={courtWidth}
            themeKey={settings.theme}
            ariaLabel={t('live.courtLabel')}
            pending={flow?.kind === 'shot' ? (flow.point ?? null) : null}
            markers={state.history
              .filter((item) => item.event.type === 'shot' && !item.voided)
              .flatMap((item) => {
                const p = item.payload as { x?: number; y?: number; made: boolean };
                if (p.x === undefined || p.y === undefined) return [];
                return [
                  {
                    id: item.event.id,
                    x: p.x,
                    y: p.y,
                    made: p.made,
                    highlighted: item.event.period === state.period,
                  },
                ];
              })}
            onTap={
              locked
                ? undefined
                : (point) => setFlow({ kind: 'shot', point, value: shotValueAt(point) })
            }
          />
          {!locked && !hasShots ? (
            <p className="bg-bg/75 text-text pointer-events-none absolute inset-x-3 bottom-3 rounded-xl px-3 py-2 text-center text-sm font-medium">
              {t('live.tapCourt')}
            </p>
          ) : null}
        </div>
      )}

      <div
        className={cn('grid grid-cols-12 gap-2', locked && 'pointer-events-none opacity-40')}
        aria-disabled={locked}
      >
        {quickShots
          ? ([2, 3] as const).map((value) => (
              <ActionButton
                span={6}
                key={value}
                tone="accent"
                large
                onClick={() => setFlow({ kind: 'shot', value })}
              >
                {t('live.quickShot', { value })}
              </ActionButton>
            ))
          : null}
        <ActionButton span={3} tone="accent" onClick={() => setFlow({ kind: 'ft' })}>
          {t('live.freeThrow')}
        </ActionButton>
        <ActionButton
          span={3}
          tone="warning"
          icon={<Whistle className="size-5" aria-hidden />}
          onClick={() => setFlow({ kind: 'foul' })}
        >
          {t('live.foul')}
        </ActionButton>
        <ActionButton
          span={3}
          icon={<ArrowDownUp className="size-5" aria-hidden />}
          tone={state.mustSubOut.length > 0 ? 'warning' : undefined}
          onClick={() => setFlow(state.onCourt ? { kind: 'sub' } : { kind: 'lineup' })}
        >
          {t('live.substitution')}
        </ActionButton>
        <ActionButton
          span={3}
          icon={<Gavel className="size-5" aria-hidden />}
          onClick={() => setFlow({ kind: 'bench' })}
        >
          {t('live.benchTechnical')}
        </ActionButton>
        {([1, 2, 3] as const).map((points) => (
          <ActionButton
            span={4}
            key={points}
            label={t('live.opponentScore', { points })}
            onClick={() =>
              act(
                (c) => opponentScoreCommand(c, points),
                () => t('live.recorded.opponentScore', { points }),
              )
            }
          >
            <span className="text-muted text-xs font-medium">{t('live.them')}</span>
            <span className="tabular text-xl font-extrabold">+{points}</span>
          </ActionButton>
        ))}
        <ActionButton
          span={3}
          onClick={() => act(opponentFoulCommand, () => t('live.recorded.opponentFoul'))}
        >
          {t('live.opponentFoul')}
        </ActionButton>
        <ActionButton
          span={3}
          icon={<Timer className="size-5" aria-hidden />}
          tone={state.timeouts.us.last || state.timeouts.them.last ? 'warning' : undefined}
          onClick={() => setFlow({ kind: 'timeout' })}
        >
          {t('live.timeout')}
        </ActionButton>
        <ActionButton
          span={3}
          icon={<Minus className="size-5" aria-hidden />}
          onClick={() => setFlow({ kind: 'minus' })}
        >
          {t('live.minusOne')}
        </ActionButton>
        <ActionButton
          span={3}
          icon={<Undo2 className="size-5" aria-hidden />}
          disabled={!state.lastUndoableId}
          onClick={() => act(undoLastCommand, () => t('live.recorded.undone'))}
        >
          {t('live.undo')}
        </ActionButton>
      </div>

      {!locked && state.nextPeriod ? (
        <Button
          variant="secondary"
          size="lg"
          block
          icon={<ChevronRight className="size-5" aria-hidden />}
          onClick={() =>
            act(advancePeriodCommand, () =>
              t('live.recorded.period', {
                period: periodLabel(t, state.period + 1, match.format, true),
              }),
            )
          }
        >
          {nextPeriodLabel}
        </Button>
      ) : null}
      {!locked && state.period >= state.regulation && !state.nextPeriod ? (
        <Button
          size="lg"
          block
          icon={<Flag className="size-5" aria-hidden />}
          onClick={() => act(endMatchCommand).then(() => navigate(`/matches/${match.id}`))}
        >
          {t('live.endGame')}
        </Button>
      ) : null}

      {state.coach.coachTechnicals + state.coach.benchTechnicals > 0 ? (
        <p
          className={cn(
            'text-center text-sm',
            state.coach.ejected ? 'text-missed font-bold' : 'text-muted',
          )}
        >
          {state.coach.ejected ? `${t('live.coachEjected')} · ` : ''}
          {t('live.coachTechs', {
            coach: state.coach.coachTechnicals,
            bench: state.coach.benchTechnicals,
          })}
        </p>
      ) : null}

      {/* --- Flows ---------------------------------------------------------------- */}

      <Dialog
        open={flow?.kind === 'shot'}
        onClose={() => setFlow(null)}
        title={
          flow?.kind === 'shot'
            ? flow.playerId
              ? `#${jersey(flow.playerId)} · ${t('live.shotTitle', { value: flow.value })}`
              : t('live.choosePlayer')
            : ''
        }
      >
        {flow?.kind === 'shot' ? (
          <DialogBody>
            {!flow.playerId ? (
              <PlayerGrid
                players={state.players}
                onCourt={state.onCourt}
                onPick={(playerId) => setFlow({ ...flow, playerId })}
              />
            ) : (
              <div className="flex flex-col gap-4">
                <div
                  className="border-border bg-surface-2 grid grid-cols-2 gap-1 rounded-xl border p-1"
                  role="radiogroup"
                  aria-label={t('live.valueToggle')}
                >
                  {([2, 3] as const).map((value) => (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={flow.value === value}
                      onClick={() => setFlow({ ...flow, value })}
                      className={cn(
                        'min-h-12 rounded-lg font-bold',
                        flow.value === value ? 'bg-accent text-on-accent' : 'text-muted',
                      )}
                    >
                      {value === 2 ? t('live.twoPoints') : t('live.threePoints')}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <ResultButton
                    made
                    onClick={() =>
                      act(
                        (c) =>
                          shotCommand(c, {
                            playerId: flow.playerId!,
                            point: flow.point,
                            made: true,
                            value: flow.value,
                          }),
                        () =>
                          t('live.recorded.shotMade', {
                            jersey: jersey(flow.playerId!),
                            value: flow.value,
                          }),
                      )
                    }
                  >
                    {t('live.made')}
                  </ResultButton>
                  <ResultButton
                    onClick={() =>
                      act(
                        (c) =>
                          shotCommand(c, {
                            playerId: flow.playerId!,
                            point: flow.point,
                            made: false,
                            value: flow.value,
                          }),
                        () =>
                          t('live.recorded.shotMissed', {
                            jersey: jersey(flow.playerId!),
                            value: flow.value,
                          }),
                      )
                    }
                  >
                    {t('live.missed')}
                  </ResultButton>
                </div>
              </div>
            )}
          </DialogBody>
        ) : null}
      </Dialog>

      <Dialog
        open={flow?.kind === 'ft'}
        onClose={() => setFlow(null)}
        title={
          flow?.kind === 'ft' && flow.playerId
            ? `#${jersey(flow.playerId)} · ${t('live.ftTitle')}`
            : t('live.choosePlayer')
        }
      >
        {flow?.kind === 'ft' ? (
          <DialogBody>
            {!flow.playerId ? (
              <PlayerGrid
                players={state.players}
                onCourt={state.onCourt}
                onPick={(playerId) => setFlow({ ...flow, playerId })}
              />
            ) : (
              <FreeThrowPicker
                onPick={(attempted, made) =>
                  act(
                    (c) => freeThrowCommand(c, { playerId: flow.playerId!, attempted, made }),
                    () =>
                      t('live.recorded.ft', { jersey: jersey(flow.playerId!), made, attempted }),
                  )
                }
              />
            )}
          </DialogBody>
        ) : null}
      </Dialog>

      <Dialog
        open={flow?.kind === 'foul'}
        onClose={() => setFlow(null)}
        title={
          flow?.kind === 'foul' && flow.playerId
            ? `#${jersey(flow.playerId)} · ${t('live.foulTitle')}`
            : t('live.choosePlayer')
        }
      >
        {flow?.kind === 'foul' ? (
          <DialogBody>
            {!flow.playerId ? (
              <PlayerGrid
                players={state.players}
                onCourt={state.onCourt}
                onPick={(playerId) => setFlow({ ...flow, playerId })}
              />
            ) : (
              <div className="grid grid-cols-2 gap-3">
                {FOUL_KINDS.map((kind) => (
                  <Button
                    key={kind}
                    size="xl"
                    variant={kind === 'personal' ? 'primary' : 'secondary'}
                    className={cn(kind === 'personal' && 'col-span-2')}
                    onClick={() =>
                      act(
                        (c) => foulCommand(c, { playerId: flow.playerId!, kind }),
                        () => foulMessage(flow.playerId!, kind),
                      )
                    }
                  >
                    {t(`fouls.${kind}`)}
                  </Button>
                ))}
              </div>
            )}
          </DialogBody>
        ) : null}
      </Dialog>

      <Dialog
        open={flow?.kind === 'bench'}
        onClose={() => setFlow(null)}
        title={t('live.benchTitle')}
      >
        <DialogBody>
          <p className="text-muted mb-4 text-sm">{t('live.benchHint')}</p>
          <div className="grid grid-cols-2 gap-3">
            {(['coach', 'bench'] as const).map((target) => (
              <Button
                key={target}
                size="xl"
                variant="secondary"
                onClick={() =>
                  act(
                    (c) => benchTechnicalCommand(c, target),
                    () => t('live.recorded.bench', { target: t(`live.${target}`) }),
                  )
                }
              >
                {t(`live.${target}`)}
              </Button>
            ))}
          </div>
        </DialogBody>
      </Dialog>

      <Dialog
        open={flow?.kind === 'timeout'}
        onClose={() => setFlow(null)}
        title={t('live.timeoutTitle')}
      >
        <DialogBody>
          <div className="grid grid-cols-2 gap-3">
            {(['us', 'them'] as const).map((team) => {
              const left = state.timeouts[team];
              const name = team === 'us' ? match.teamName : match.opponent;
              return (
                <Button
                  key={team}
                  size="xl"
                  variant="secondary"
                  disabled={left.remaining === 0}
                  className="flex-col gap-1"
                  onClick={() =>
                    act(
                      (c) => timeoutCommand(c, team),
                      () =>
                        t('live.recorded.timeout', {
                          team: name,
                          count: Math.max(0, left.remaining - 1),
                        }),
                    )
                  }
                >
                  <span className="max-w-full truncate">{name}</span>
                  <span
                    className={cn('text-xs font-medium', left.last ? 'text-warning' : 'text-muted')}
                  >
                    {t('live.timeoutsLeft', { count: left.remaining })}
                  </span>
                </Button>
              );
            })}
          </div>
        </DialogBody>
      </Dialog>

      <Dialog
        open={flow?.kind === 'lineup'}
        onClose={() => setFlow(null)}
        title={state.onCourt ? t('live.lineupTitle') : t('live.startingFiveTitle')}
      >
        {flow?.kind === 'lineup' ? (
          <DialogBody>
            <LineupPicker
              state={state}
              size={lineupSize(match)}
              onSkip={state.onCourt ? undefined : () => setFlow(null)}
              onSave={(playerIds) =>
                act(
                  (c) => lineupCommand(c, playerIds),
                  () =>
                    t('live.recorded.lineup', {
                      jerseys: playerIds.map((id) => `#${jersey(id)}`).join(' '),
                    }),
                )
              }
            />
          </DialogBody>
        ) : null}
      </Dialog>

      <Dialog
        open={flow?.kind === 'sub'}
        onClose={() => setFlow(null)}
        title={t('live.substitutionTitle')}
      >
        {flow?.kind === 'sub' ? (
          <DialogBody>
            <SubstitutionFlow
              state={state}
              onSave={(input) =>
                act(
                  (c) => substitutionCommand(c, input),
                  () =>
                    t('live.recorded.substitution', {
                      in: input.inIds.map((id) => `#${jersey(id)}`).join(' '),
                      out: input.outIds.map((id) => `#${jersey(id)}`).join(' '),
                    }),
                )
              }
            />
          </DialogBody>
        ) : null}
      </Dialog>

      <MinusOneDialog flow={flow} setFlow={setFlow} match={match} state={state} act={act} />

      <HistorySheet
        open={flow?.kind === 'history'}
        onClose={() => setFlow(null)}
        match={match}
        state={state}
        run={run}
        readOnly={readOnly}
      />
    </div>
  );
}

function MinusOneDialog({
  flow,
  setFlow,
  match,
  state,
  act,
}: {
  flow: Flow;
  setFlow: (flow: Flow) => void;
  match: Match;
  state: MatchState;
  act: (
    build: (c: { match: Match; state: MatchState }) => NewMatchEvent,
    message?: () => string,
  ) => Promise<void>;
}) {
  const { t } = useTranslation();
  const open = flow?.kind === 'minus';
  const minus = open ? flow : null;
  const done = () => t('live.recorded.minus');
  const title = !minus?.what
    ? t('live.minusWhat')
    : !minus.team
      ? t('live.minusTeam')
      : minus.what === 'foul'
        ? t('live.minusPlayer')
        : t('live.minusTitle');

  return (
    <Dialog open={open} onClose={() => setFlow(null)} title={title}>
      {minus ? (
        <DialogBody>
          {!minus.what ? (
            <div className="grid grid-cols-2 gap-3">
              <Button
                size="xl"
                variant="secondary"
                onClick={() => setFlow({ ...minus, what: 'point' })}
              >
                {t('live.minusPoint')}
              </Button>
              <Button
                size="xl"
                variant="secondary"
                onClick={() => setFlow({ ...minus, what: 'foul' })}
              >
                {t('live.minusFoul')}
              </Button>
            </div>
          ) : !minus.team ? (
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-3">
                <Button
                  size="xl"
                  variant="secondary"
                  onClick={() =>
                    minus.what === 'point'
                      ? act((c) => minusOnePointCommand(c, 'us'), done)
                      : setFlow({ ...minus, team: 'us' })
                  }
                >
                  {match.teamName}
                </Button>
                <Button
                  size="xl"
                  variant="secondary"
                  onClick={() =>
                    act(
                      (c) =>
                        minus.what === 'point'
                          ? minusOnePointCommand(c, 'them')
                          : minusOneOpponentFoulCommand(c),
                      done,
                    )
                  }
                >
                  {match.opponent}
                </Button>
              </div>
              {minus.what === 'point' ? (
                <p className="text-muted text-sm">{t('live.minusUsHint')}</p>
              ) : null}
            </div>
          ) : playersWithFouls(state).length === 0 ? (
            <p className="text-muted">{t('live.minusNoFouls')}</p>
          ) : (
            <PlayerGrid
              players={playersWithFouls(state)}
              allowFouledOut
              onPick={(playerId) => act((c) => minusOnePlayerFoulCommand(c, playerId), done)}
            />
          )}
        </DialogBody>
      ) : null}
    </Dialog>
  );
}

/**
 * Picks the players on court: tap to select or unselect, then validate once the five is
 * complete. Fouled-out players cannot be picked.
 */
function LineupPicker({
  state,
  size,
  onSave,
  onSkip,
}: {
  state: MatchState;
  size: number;
  onSave: (playerIds: string[]) => void;
  onSkip?: () => void;
}) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState<string[]>(() =>
    (state.onCourt ?? []).filter((id) => !state.mustSubOut.includes(id)),
  );
  const toggle = (id: string) =>
    setSelected((current) =>
      current.includes(id)
        ? current.filter((x) => x !== id)
        : current.length < size
          ? [...current, id]
          : current,
    );
  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted text-sm" aria-live="polite">
        {t('live.lineupHint', { count: selected.length, size })}
      </p>
      <PlayerGrid players={state.players} selectedIds={selected} onPick={toggle} />
      <div className={cn('grid gap-3', onSkip ? 'grid-cols-2' : 'grid-cols-1')}>
        {onSkip ? (
          <Button size="lg" variant="secondary" onClick={onSkip}>
            {t('live.lineupSkip')}
          </Button>
        ) : null}
        <Button size="lg" disabled={selected.length !== size} onClick={() => onSave(selected)}>
          {t('live.lineupSave')}
        </Button>
      </div>
    </div>
  );
}

/**
 * A substitution in three steps: the time remaining (prefilled with the last one known),
 * the players coming in, then as many going out. A fouled-out player on court is
 * preselected to go out.
 */
function SubstitutionFlow({
  state,
  onSave,
}: {
  state: MatchState;
  onSave: (input: { remaining: number; inIds: string[]; outIds: string[] }) => void;
}) {
  const { t } = useTranslation();
  const [remaining, setRemaining] = useState<number | null>(null);
  const [inIds, setInIds] = useState<string[]>([]);
  const [step, setStep] = useState<'time' | 'in' | 'out'>('time');
  const [outIds, setOutIds] = useState<string[]>(() => [...state.mustSubOut]);
  const court = state.onCourt ?? [];
  const bench = state.players.filter(
    (p) => !court.includes(p.playerId) && p.status !== 'fouled_out',
  );
  const onCourt = state.players.filter((p) => court.includes(p.playerId));
  const toggle = (list: string[], id: string, max = Infinity) =>
    list.includes(id) ? list.filter((x) => x !== id) : list.length < max ? [...list, id] : list;

  if (step === 'time') {
    return (
      <ClockPad
        initial={state.clock}
        max={state.clock}
        onConfirm={(value) => {
          setRemaining(value);
          setStep('in');
        }}
      />
    );
  }
  if (step === 'in') {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-muted text-sm">
          {formatClock(remaining ?? 0)} · {t('live.subIn')}
        </p>
        {bench.length === 0 ? (
          <p className="text-muted">{t('live.subNoBench')}</p>
        ) : (
          <PlayerGrid
            players={bench}
            selectedIds={inIds}
            onPick={(id) => setInIds((list) => toggle(list, id, court.length))}
          />
        )}
        <Button size="lg" disabled={inIds.length === 0} onClick={() => setStep('out')}>
          {t('live.subNext', { count: inIds.length })}
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted text-sm" aria-live="polite">
        {formatClock(remaining ?? 0)} ·{' '}
        {t('live.subOut', { count: outIds.length, size: inIds.length })}
      </p>
      <PlayerGrid
        players={onCourt}
        allowFouledOut
        selectedIds={outIds}
        onPick={(id) => setOutIds((list) => toggle(list, id, inIds.length))}
      />
      <Button
        size="lg"
        disabled={outIds.length !== inIds.length}
        onClick={() => onSave({ remaining: remaining ?? 0, inIds, outIds })}
      >
        {t('live.subSave')}
      </Button>
    </div>
  );
}

/**
 * Time remaining in the period on a numeric keypad: digits fill mm:ss from the right,
 * as on a scoreboard controller. Starts on the last time known; never above it.
 */
function ClockPad({
  initial,
  max,
  onConfirm,
}: {
  initial: number;
  max: number;
  onConfirm: (seconds: number) => void;
}) {
  const { t } = useTranslation();
  const [digits, setDigits] = useState('');
  const typed = digits.padStart(4, '0');
  const minutes = Number(typed.slice(0, 2));
  const secs = Number(typed.slice(2));
  const value = digits ? minutes * 60 + secs : initial;
  const valid = (!digits || secs < 60) && value <= max;
  const display = digits ? `${minutes}:${typed.slice(2)}` : formatClock(initial);
  const key = 'border-border bg-surface-2 min-h-12 rounded-xl border text-xl font-bold';
  return (
    <div className="flex flex-col gap-3">
      <p className="text-muted text-sm">{t('live.subTime')}</p>
      <output
        aria-label={t('live.subTimeLabel')}
        className={cn(
          'tabular text-center text-4xl font-extrabold',
          valid ? 'text-text' : 'text-missed',
        )}
      >
        {display}
      </output>
      {!valid ? (
        <p className="text-missed text-center text-sm">
          {t('live.subTimeTooLate', { time: formatClock(max) })}
        </p>
      ) : null}
      <div className="grid grid-cols-3 gap-2">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button
            key={d}
            type="button"
            className={key}
            onClick={() => setDigits((v) => (v + d).replace(/^0+/, '').slice(-4))}
          >
            {d}
          </button>
        ))}
        <button
          type="button"
          className={cn(key, 'text-base')}
          onClick={() => setDigits('')}
          aria-label={t('live.subTimeReset')}
        >
          {formatClock(initial)}
        </button>
        <button
          type="button"
          className={key}
          onClick={() => setDigits((v) => (v ? (v + '0').slice(-4) : v))}
        >
          0
        </button>
        <button
          type="button"
          className={key}
          aria-label={t('live.subTimeErase')}
          onClick={() => setDigits((v) => v.slice(0, -1))}
        >
          ⌫
        </button>
      </div>
      <Button size="lg" disabled={!valid} onClick={() => onConfirm(value)}>
        {t('live.subTimeConfirm')}
      </Button>
    </div>
  );
}

/**
 * Two taps: how many free throws (1, 2 or 3), then how many went in.
 * The count is asked first because it is known before the shots are taken.
 */
function FreeThrowPicker({ onPick }: { onPick: (attempted: number, made: number) => void }) {
  const { t } = useTranslation();
  const [attempted, setAttempted] = useState<1 | 2 | 3 | null>(null);

  if (attempted === null) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-muted text-sm font-semibold">{t('live.ftHowMany')}</p>
        <div className="grid grid-cols-3 gap-3">
          {([1, 2, 3] as const).map((count) => (
            <button
              key={count}
              type="button"
              onClick={() => setAttempted(count)}
              className="border-border bg-surface-2 flex min-h-20 flex-col items-center justify-center gap-1 rounded-2xl border px-1 text-sm font-bold transition-transform active:scale-95"
            >
              <span className="tabular text-3xl leading-none">{count}</span>
              {t('live.ftCount', { count })}
            </button>
          ))}
        </div>
      </div>
    );
  }

  // From "all made" to "all missed": green first, red last.
  const outcomes = Array.from({ length: attempted + 1 }, (_, i) => attempted - i);

  return (
    <div className="flex flex-col gap-3">
      <p className="text-muted text-sm font-semibold">{t('live.ftCount', { count: attempted })}</p>
      {attempted === 1 ? (
        <div className="grid grid-cols-2 gap-3">
          <ResultButton made onClick={() => onPick(1, 1)}>
            {t('live.ftScored')}
          </ResultButton>
          <ResultButton onClick={() => onPick(1, 0)}>{t('live.ftMissed')}</ResultButton>
        </div>
      ) : (
        <div className={cn('grid gap-3', attempted === 2 ? 'grid-cols-3' : 'grid-cols-2')}>
          {outcomes.map((made) => {
            const label = t('live.ftMadeOf', { made, attempted });
            if (made === attempted)
              return (
                <ResultButton key={made} made onClick={() => onPick(attempted, made)}>
                  {label}
                </ResultButton>
              );
            if (made === 0)
              return (
                <ResultButton key={made} onClick={() => onPick(attempted, made)}>
                  {label}
                </ResultButton>
              );
            return (
              <button
                key={made}
                type="button"
                onClick={() => onPick(attempted, made)}
                className="border-border bg-surface-2 flex min-h-20 flex-col items-center justify-center rounded-2xl border text-lg font-bold transition-transform active:scale-95"
              >
                {label}
              </button>
            );
          })}
        </div>
      )}
      <button
        type="button"
        onClick={() => setAttempted(null)}
        className="text-muted hover:text-text min-h-11 self-start text-sm font-medium underline-offset-4 hover:underline"
      >
        {t('live.ftChangeCount')}
      </button>
    </div>
  );
}

function ResultButton({
  made = false,
  onClick,
  children,
}: {
  made?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'text-on-status flex min-h-20 flex-col items-center justify-center gap-1 rounded-2xl text-lg font-bold transition-transform active:scale-95',
        made ? 'bg-made' : 'bg-missed',
      )}
    >
      {made ? <Check className="size-7" aria-hidden /> : <X className="size-7" aria-hidden />}
      {children}
    </button>
  );
}

/** The banner text of a live alert. */
function alertText(t: TFunction, match: Match, alert: LiveAlert): string {
  const jersey = (playerId: string) => jerseyOf(match, playerId);
  switch (alert.kind) {
    case 'foul_trouble':
      return t('alerts.foul_trouble', { jersey: jersey(alert.playerId), count: alert.fouls });
    case 'fouled_out':
      return t('alerts.fouled_out', { jersey: jersey(alert.playerId) });
    case 'team_penalty':
      return alert.team === 'us' ? t('alerts.penalty_us') : t('alerts.penalty_them');
    case 'missed_streak':
      return t('alerts.missed_streak', { jersey: jersey(alert.playerId), count: alert.count });
    case 'opponent_run':
      return t('alerts.opponent_run', { points: alert.points });
    case 'last_timeout':
      return t('alerts.last_timeout');
  }
}

const SPAN = { 3: 'col-span-3', 4: 'col-span-4', 6: 'col-span-6' } as const;

/**
 * The live screen must fit a phone without scrolling: the court takes what the other
 * blocks leave (toolbar, scoreboard, voice bar, 3 rows of actions, period button,
 * paddings: about 570 px), down to 260 px wide. The half court is 0.94 times as high
 * as it is wide. In quick entry (the V2 default) there is no court at all.
 */
const COURT_MAX_WIDTH = 'max(260px, calc((100dvh - 570px) / 0.94))';

function ActionButton({
  children,
  onClick,
  icon,
  tone,
  disabled,
  label,
  span,
  large = false,
}: {
  children: ReactNode;
  onClick: () => void;
  icon?: ReactNode;
  tone?: 'accent' | 'warning';
  disabled?: boolean;
  label?: string;
  span: keyof typeof SPAN;
  /** The quick shot buttons: the most used action, so the biggest target. */
  large?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-label={label}
      onClick={() => {
        tapFeedback();
        onClick();
      }}
      className={cn(
        SPAN[span],
        large ? 'min-h-20 text-lg font-bold' : 'min-h-14 text-sm font-semibold',
        'flex flex-col items-center justify-center gap-0.5 rounded-2xl border px-1 leading-tight transition-transform active:scale-95 disabled:opacity-40',
        tone === 'accent'
          ? 'border-accent/50 bg-accent/12 text-text'
          : tone === 'warning'
            ? 'border-warning/50 bg-warning/10 text-text'
            : 'border-border bg-surface text-text',
      )}
    >
      {icon}
      {children}
    </button>
  );
}

function ToolbarButton({
  children,
  onClick,
  icon,
  warning = false,
}: {
  children: string;
  onClick: () => void;
  icon: ReactNode;
  warning?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={children}
      onClick={onClick}
      className={cn(
        'hover:bg-surface-2 hover:text-text inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold',
        warning ? 'text-warning animate-pulse' : 'text-muted',
      )}
    >
      {icon}
      <span className="hidden sm:inline">{children}</span>
    </button>
  );
}
