import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarDays, Check, ClipboardList, Trash2, X } from 'lucide-react';
import type { TrainingPlanDraft } from '@/core/agent';
import type { TrainingPlan } from '@/core/schemas/training';
import { trainingPlanRepository } from '@/db/trainingPlans';
import { formatDate } from '@/i18n/format';
import { Badge } from '@/ui/components/Badge';
import { Button } from '@/ui/components/Button';

interface PlanView {
  date: string;
  title: string;
  durationMinutes: number;
  focus: string[];
  blocks: { title: string; minutes: number; objective: string; details?: string | undefined }[];
  rationale: string;
}

function fromDraft(plan: TrainingPlanDraft): PlanView {
  return {
    date: plan.date,
    title: plan.title,
    durationMinutes: plan.duration_minutes,
    focus: plan.focus,
    blocks: plan.blocks,
    rationale: plan.rationale,
  };
}

function PlanBody({ plan }: { plan: PlanView }) {
  const { t, i18n } = useTranslation();
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(plan.date);
  return (
    <div className="flex flex-col gap-3">
      <div>
        <h3 className="text-lg font-semibold">{plan.title}</h3>
        <p className="text-muted flex items-center gap-1.5 text-sm">
          <CalendarDays className="size-4" aria-hidden />
          {valid ? formatDate(plan.date, i18n.language, { dateStyle: 'full' }) : plan.date} ·{' '}
          {t('assistant.plan.minutes', { count: plan.durationMinutes })}
        </p>
      </div>
      {plan.focus.length ? (
        <div className="flex flex-wrap gap-1.5">
          {plan.focus.map((focus) => (
            <Badge key={focus} tone="accent">
              {focus}
            </Badge>
          ))}
        </div>
      ) : null}
      <ol className="flex flex-col gap-2">
        {plan.blocks.map((block, i) => (
          <li key={i} className="bg-surface-2 flex gap-3 rounded-lg p-2.5 text-sm">
            <span className="text-accent w-14 shrink-0 font-semibold tabular-nums">
              {t('assistant.plan.minutesShort', { count: block.minutes })}
            </span>
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="font-medium">{block.title}</span>
              <span className="text-muted">{block.objective}</span>
              {block.details ? <span>{block.details}</span> : null}
            </div>
          </li>
        ))}
      </ol>
      {plan.rationale ? <p className="text-muted text-sm italic">{plan.rationale}</p> : null}
    </div>
  );
}

/**
 * A plan drafted by the agent. Nothing is written until the coach presses "Save":
 * this is the confirmation step the guardrails require.
 */
export function TrainingPlanDraftCard({
  teamId,
  draft,
}: {
  teamId: string;
  draft: TrainingPlanDraft;
}) {
  const { t } = useTranslation();
  const [state, setState] = useState<'draft' | 'saved' | 'dismissed' | 'error'>('draft');
  if (state === 'dismissed') return null;
  const plan = fromDraft(draft);

  const save = async () => {
    try {
      await trainingPlanRepository.add({ ...plan, teamId, source: 'assistant' });
      setState('saved');
    } catch {
      setState('error');
    }
  };

  return (
    <div className="border-accent/50 flex flex-col gap-4 rounded-xl border-2 border-dashed p-3.5">
      <div className="flex items-center gap-2">
        <ClipboardList className="text-accent size-5" aria-hidden />
        <span className="font-semibold">{t('assistant.plan.draftTitle')}</span>
        <Badge tone={state === 'saved' ? 'made' : 'warning'}>
          {state === 'saved' ? t('assistant.plan.saved') : t('assistant.plan.notSaved')}
        </Badge>
      </div>
      <PlanBody plan={plan} />
      {state === 'error' ? (
        <p className="text-missed text-sm">{t('assistant.plan.saveError')}</p>
      ) : null}
      {state !== 'saved' ? (
        <div className="flex flex-wrap gap-2">
          <Button icon={<Check className="size-4" aria-hidden />} onClick={() => void save()}>
            {t('assistant.plan.save')}
          </Button>
          <Button
            variant="ghost"
            icon={<X className="size-4" aria-hidden />}
            onClick={() => setState('dismissed')}
          >
            {t('assistant.plan.dismiss')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export function SavedPlanCard({ plan, onDelete }: { plan: TrainingPlan; onDelete: () => void }) {
  const { t } = useTranslation();
  return (
    <details className="border-border bg-surface rounded-xl border">
      <summary className="flex min-h-12 cursor-pointer items-center justify-between gap-3 px-3 text-sm">
        <span className="font-medium">{plan.title}</span>
        <span className="text-muted tabular-nums">{plan.date}</span>
      </summary>
      <div className="flex flex-col gap-3 px-3 pb-3">
        <PlanBody plan={plan} />
        <Button
          variant="secondary"
          className="self-start"
          icon={<Trash2 className="size-4" aria-hidden />}
          onClick={onDelete}
        >
          {t('assistant.plan.delete')}
        </Button>
      </div>
    </details>
  );
}
