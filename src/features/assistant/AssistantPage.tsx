import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import {
  CalendarCheck,
  KeyRound,
  ClipboardList,
  RotateCcw,
  SendHorizontal,
  Sparkles,
  Square,
  TriangleAlert,
  Trophy,
  UserRound,
  Users,
  Workflow,
} from 'lucide-react';
import type { TrainingPlan } from '@/core/schemas/training';
import { db } from '@/db/db';
import { trainingPlanRepository } from '@/db/trainingPlans';
import { playRepository } from '@/db/plays';
import { useAi } from '@/ai/useAi';
import { useOllamaStatus, type OllamaStatus } from '@/ai/useOllamaStatus';
import { providerErrorText } from './providerErrors';
import { useTeamGames } from '@/features/stats/useTeamGames';
import { Button, IconButton } from '@/ui/components/Button';
import { Card, SectionTitle } from '@/ui/components/Card';
import { ConfirmDialog } from '@/ui/components/ConfirmDialog';
import { EmptyState } from '@/ui/components/EmptyState';
import { PageHeader } from '@/ui/components/PageHeader';
import { ListSkeleton } from '@/ui/components/Skeleton';
import { cn } from '@/ui/cn';
import { AgentSteps } from './AgentSteps';
import { stepElementId, stepsElementId } from './stepIds';
import { AnswerText } from './AnswerText';
import { buildAgentContext, rosterOf } from './agentContext';
import { PlayDraftCard } from './PlayDraftCard';
import { SavedPlanCard, TrainingPlanDraftCard } from './TrainingPlanCard';
import { useAssistant, type ChatEntry, type Conversation } from './useAssistant';

function CostLine({ conversation }: { conversation: Conversation }) {
  const { t, i18n } = useTranslation();
  const { usage, cost } = conversation;
  const tokens =
    usage.inputTokens + usage.outputTokens + usage.cacheReadTokens + usage.cacheWriteTokens;
  if (tokens === 0) return null;
  const money =
    cost === null
      ? t('assistant.cost.unknown')
      : new Intl.NumberFormat(i18n.language, {
          style: 'currency',
          currency: 'USD',
          maximumFractionDigits: cost < 0.1 ? 3 : 2,
        }).format(cost);
  return (
    <p
      className="text-muted text-xs tabular-nums"
      title={t('assistant.cost.detail', {
        input: usage.inputTokens + usage.cacheReadTokens + usage.cacheWriteTokens,
        output: usage.outputTokens,
      })}
    >
      {t('assistant.cost.line', { tokens: tokens.toLocaleString(i18n.language), cost: money })}
    </p>
  );
}

function Entry({
  entry,
  teamId,
  names,
}: {
  entry: ChatEntry;
  teamId: string;
  names: ReadonlyMap<string, string> | null;
}) {
  const { t } = useTranslation();
  const unsourced = useMemo(() => new Set(entry.unsourced), [entry.unsourced]);
  const drafts = entry.steps.flatMap((step) => (step.output?.draft ? [step.output.draft] : []));

  const cite = (ref: number) => {
    const steps = document.getElementById(stepsElementId(entry.id));
    if (steps instanceof HTMLDetailsElement) steps.open = true;
    const target = document.getElementById(stepElementId(entry.id, ref));
    target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    target?.classList.add('ring-2', 'ring-accent');
    window.setTimeout(() => target?.classList.remove('ring-2', 'ring-accent'), 1600);
  };

  const notice = entry.stop && entry.stop !== 'answered' ? t(`assistant.stop.${entry.stop}`) : null;

  return (
    <li className="flex flex-col gap-3">
      <div className="bg-accent text-on-accent max-w-[85%] self-end rounded-2xl rounded-br-md px-4 py-2.5">
        {entry.question}
      </div>
      <Card className="flex flex-col gap-3">
        <div className="text-accent flex items-center gap-2 text-sm font-semibold">
          <Sparkles className="size-4" aria-hidden />
          {t('assistant.name')}
          {entry.status === 'running' ? (
            <span className="text-muted animate-pulse font-normal">
              {entry.steps.some((s) => s.status === 'running')
                ? t('assistant.working')
                : t('assistant.thinking')}
            </span>
          ) : null}
        </div>
        {entry.textMode ? <p className="text-muted text-xs">{t('assistant.textMode')}</p> : null}
        <AgentSteps entryId={entry.id} steps={entry.steps} />
        {entry.status === 'running' && entry.live ? (
          <p className="text-muted whitespace-pre-wrap">{entry.live}</p>
        ) : null}
        {entry.answer ? (
          <AnswerText text={entry.answer} unsourced={unsourced} names={names} onCite={cite} />
        ) : null}
        {unsourced.size > 0 ? (
          <p className="text-warning flex items-center gap-1.5 text-xs">
            <TriangleAlert className="size-3.5" aria-hidden />
            {t('assistant.unsourcedNote', { count: unsourced.size })}
          </p>
        ) : null}
        {notice ? <p className="text-warning text-sm">{notice}</p> : null}
        {entry.status === 'stopped' ? (
          <p className="text-muted text-sm">{t('assistant.stopped')}</p>
        ) : null}
        {entry.error ? (
          <p className="text-missed flex gap-2 text-sm" role="alert">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            {entry.error}
          </p>
        ) : null}
        {drafts.map((draft, i) =>
          draft.type === 'training_plan' ? (
            <TrainingPlanDraftCard key={i} teamId={teamId} draft={draft.plan} />
          ) : (
            <PlayDraftCard key={i} draft={draft.play} />
          ),
        )}
      </Card>
    </li>
  );
}

function SavedPlans({ teamId }: { teamId: string }) {
  const { t } = useTranslation();
  const plans = useLiveQuery(() => trainingPlanRepository.list(teamId), [teamId]);
  const [toDelete, setToDelete] = useState<TrainingPlan | null>(null);
  if (!plans?.length) return null;
  return (
    <section className="flex flex-col gap-2">
      <SectionTitle className="mb-1 flex items-center gap-2">
        <ClipboardList className="size-4" aria-hidden />
        {t('assistant.plan.savedTitle')}
      </SectionTitle>
      {plans.map((plan) => (
        <SavedPlanCard key={plan.id} plan={plan} onDelete={() => setToDelete(plan)} />
      ))}
      <ConfirmDialog
        open={toDelete !== null}
        title={t('assistant.plan.deleteTitle')}
        body={t('assistant.plan.deleteBody', { title: toDelete?.title ?? '' })}
        confirmLabel={t('assistant.plan.delete')}
        onCancel={() => setToDelete(null)}
        onConfirm={() => {
          if (toDelete) void trainingPlanRepository.remove(toDelete.id);
          setToDelete(null);
        }}
      />
    </section>
  );
}

/** Ollama is the free default: say plainly when it is not ready, and offer the coach's own key. */
function OllamaBanner({ status }: { status: OllamaStatus }) {
  const { t } = useTranslation();
  if (status.status === 'idle' || status.status === 'checking') return null;
  const problem =
    status.status === 'error'
      ? providerErrorText(t, status.error, 'ollama')
      : status.status === 'model_missing'
        ? t('assistant.ollama.modelMissing', { model: status.model })
        : null;
  return (
    <Card
      role={problem ? 'alert' : undefined}
      className={cn('flex flex-col gap-2 text-sm', problem && 'border-warning/40 bg-warning/10')}
    >
      {problem ? (
        <p className="flex gap-2">
          <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
          <span>{problem}</span>
        </p>
      ) : null}
      <p className="text-muted flex gap-2">
        <KeyRound className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>
          {problem ? t('assistant.ollama.useKey') : t('assistant.ollama.local')}{' '}
          <Link to="/settings" className="text-accent font-semibold hover:underline">
            {t('assistant.ollama.addKey')}
          </Link>
        </span>
      </p>
    </Card>
  );
}

/** The coach's assistant: an agent that answers from the device's statistics. */
export function AssistantPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const teams = useLiveQuery(() => db.teams.orderBy('name').toArray(), []);
  const teamId = params.get('team') ?? teams?.[0]?.id ?? null;
  const team = teams?.find((item) => item.id === teamId);
  const players = useLiveQuery(
    () => (teamId ? db.players.where('teamId').equals(teamId).toArray() : []),
    [teamId],
  );
  const games = useTeamGames(teamId);
  const plays = useLiveQuery(() => playRepository.list(), []);
  const { state: ai } = useAi();
  const ollama = useOllamaStatus(ai?.settings, !ai?.missing);
  const [draft, setDraft] = useState('');
  const [playerPicker, setPlayerPicker] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  const anonymize = ai?.settings.anonymize ?? false;
  const roster = useMemo(() => rosterOf(players ?? [], games ?? []), [players, games]);
  const names = useMemo(
    () =>
      anonymize ? new Map(roster.map((p) => [p.jersey, `${p.firstName} ${p.lastName}`])) : null,
    [anonymize, roster],
  );

  const getContext = useCallback(
    () =>
      team && players && games && plays
        ? buildAgentContext(team, players, games, plays, anonymize)
        : null,
    [team, players, games, plays, anonymize],
  );
  const { conversation, send, stop, reset } = useAssistant(getContext);
  const count = conversation.entries.length;

  // A new team means a new conversation (the history speaks about the other team).
  useEffect(() => reset(), [teamId, reset]);
  useEffect(() => {
    if (count) endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [count]);

  if (teams === undefined || ai === undefined || games === undefined) {
    return <ListSkeleton rows={3} />;
  }

  const header = (
    <PageHeader
      title={t('assistant.title')}
      subtitle={team?.name}
      actions={
        <div className="flex items-center gap-2">
          {teams.length > 1 ? (
            <select
              aria-label={t('stats.team')}
              value={teamId ?? ''}
              onChange={(event) => setParams({ team: event.target.value }, { replace: true })}
              className="bg-surface-2 border-border min-h-11 rounded-xl border px-3 text-sm"
            >
              {teams.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          ) : null}
          {count > 0 ? (
            <IconButton label={t('assistant.newConversation')} onClick={reset}>
              <RotateCcw className="size-5" aria-hidden />
            </IconButton>
          ) : null}
        </div>
      }
    />
  );

  if (!team) {
    return (
      <div className="mx-auto max-w-3xl">
        {header}
        <EmptyState
          icon={<Users className="size-8" aria-hidden />}
          title={t('assistant.noTeamTitle')}
          body={t('assistant.noTeamBody')}
          action={
            <Link to="/" className="text-accent font-semibold hover:underline">
              {t('assistant.goTeams')}
            </Link>
          }
        />
      </div>
    );
  }

  if (ai.missing) {
    return (
      <div className="mx-auto max-w-3xl">
        {header}
        <EmptyState
          icon={<Sparkles className="size-8" aria-hidden />}
          title={t('assistant.setupTitle')}
          body={t(`assistant.setupBody.${ai.missing}`)}
          action={
            <Link
              to="/settings"
              className="bg-accent text-on-accent inline-flex min-h-12 items-center rounded-xl px-4 font-semibold"
            >
              {t('assistant.goSettings')}
            </Link>
          }
        />
      </div>
    );
  }

  const ask = (question: string) => {
    setPlayerPicker(false);
    void send(question);
  };
  const busy = conversation.running;
  const outOfBudget = conversation.budgetLeft <= 0;
  const sortedRoster = [...roster].sort((a, b) => Number(a.jersey) - Number(b.jersey));
  const useCases = [
    { id: 'lastGame', icon: <Trophy className="size-4" aria-hidden /> },
    { id: 'season', icon: <CalendarCheck className="size-4" aria-hidden /> },
    { id: 'player', icon: <UserRound className="size-4" aria-hidden /> },
    { id: 'system', icon: <Workflow className="size-4" aria-hidden /> },
    { id: 'practice', icon: <ClipboardList className="size-4" aria-hidden /> },
  ] as const;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      {header}

      {ollama.status !== 'ok' || count === 0 ? <OllamaBanner status={ollama} /> : null}

      {count === 0 ? (
        <Card className="flex flex-col gap-2">
          <p className="font-medium">{t('assistant.intro')}</p>
          <p className="text-muted text-sm">
            {anonymize ? t('assistant.privacyAnonymized') : t('assistant.privacy')}
          </p>
          {games.every((g) => !g.state.ended) ? (
            <p className="text-warning text-sm">{t('assistant.noGames')}</p>
          ) : null}
        </Card>
      ) : null}

      <ol className="flex flex-col gap-6" aria-live="polite">
        {conversation.entries.map((entry) => (
          <Entry key={entry.id} entry={entry} teamId={team.id} names={names} />
        ))}
      </ol>
      <div ref={endRef} />

      {/* Ready-made questions stay at hand above the composer, which follows the scroll. */}
      <div className="bg-bg/95 sticky bottom-[calc(env(safe-area-inset-bottom)+4.5rem)] z-10 -mx-1 flex flex-col gap-2 px-1 pt-2 pb-2 backdrop-blur lg:bottom-0 lg:pb-4">
        <div
          className={cn(
            'flex gap-2',
            count === 0 ? 'flex-wrap' : '-mx-1 [scrollbar-width:none] overflow-x-auto px-1 pb-0.5',
          )}
        >
          {useCases.map(({ id, icon }) => (
            <button
              key={id}
              type="button"
              disabled={busy || outOfBudget}
              onClick={() =>
                id === 'player'
                  ? setPlayerPicker((open) => !open)
                  : ask(t(`assistant.useCases.${id}.prompt`))
              }
              className={cn(
                'border-border bg-surface hover:border-accent inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-3.5 text-sm font-medium whitespace-nowrap transition-colors disabled:opacity-45',
                id === 'player' && playerPicker && 'border-accent text-accent',
              )}
            >
              {icon}
              {t(`assistant.useCases.${id}.label`)}
            </button>
          ))}
        </div>
        {playerPicker ? (
          <div className="flex flex-wrap gap-2" role="group" aria-label={t('assistant.pickPlayer')}>
            {sortedRoster.map((player) => {
              const label = anonymize
                ? `#${player.jersey}`
                : `#${player.jersey} ${player.firstName} ${player.lastName}`;
              return (
                <button
                  key={player.playerId}
                  type="button"
                  onClick={() => ask(t('assistant.useCases.player.prompt', { player: label }))}
                  className="bg-surface-2 hover:bg-accent/15 min-h-11 rounded-xl px-3 text-sm"
                >
                  #{player.jersey} {player.firstName} {player.lastName}
                </button>
              );
            })}
          </div>
        ) : null}

        <form
          className="bg-surface border-border flex items-end gap-2 rounded-2xl border p-2 shadow-lg"
          onSubmit={(event) => {
            event.preventDefault();
            if (!draft.trim() || busy) return;
            ask(draft.trim());
            setDraft('');
          }}
        >
          <textarea
            value={draft}
            rows={1}
            maxLength={2000}
            disabled={outOfBudget}
            aria-label={t('assistant.inputLabel')}
            placeholder={outOfBudget ? t('assistant.budgetReached') : t('assistant.placeholder')}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
            className="placeholder:text-muted/70 max-h-40 min-h-11 flex-1 resize-none bg-transparent px-2 py-2.5 focus:outline-none"
          />
          {busy ? (
            <Button
              variant="secondary"
              icon={<Square className="size-4" aria-hidden />}
              onClick={stop}
            >
              {t('assistant.stop.button')}
            </Button>
          ) : (
            <Button
              type="submit"
              disabled={!draft.trim() || outOfBudget}
              icon={<SendHorizontal className="size-4" aria-hidden />}
              aria-label={t('assistant.send')}
            />
          )}
        </form>
      </div>
      <div className="flex items-center justify-between gap-3">
        <CostLine conversation={conversation} />
      </div>

      <SavedPlans teamId={team.id} />
    </div>
  );
}
