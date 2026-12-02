import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BookOpen, Check, Pencil, X } from 'lucide-react';
import { newId } from '@/core/ids';
import type { Play } from '@/core/playbook';
import { playRepository } from '@/db/plays';
import { Badge } from '@/ui/components/Badge';
import { Button } from '@/ui/components/Button';
import { PlayAnimator } from '@/features/playbook/PlayAnimator';

/**
 * A play drafted by the agent, animated. Nothing is written until the coach adds it to
 * the playbook (or opens it in the editor, which also stores it): the confirmation step.
 */
export function PlayDraftCard({ draft }: { draft: Play }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [state, setState] = useState<'draft' | 'dismissed' | 'error' | { saved: string }>('draft');
  if (state === 'dismissed') return null;

  const store = async () => {
    const now = new Date().toISOString();
    const play = await playRepository.save(
      { ...draft, id: newId(), source: 'assistant', created_at: now, updated_at: now },
      now,
    );
    setState({ saved: play.id });
    return play;
  };
  const add = () => void store().catch(() => setState('error'));
  const edit = () =>
    void store()
      .then((play) => navigate(`/playbook/${play.id}/edit`))
      .catch(() => setState('error'));

  const saved = typeof state === 'object' ? state.saved : null;
  return (
    <section
      aria-label={t('assistant.playDraft.title')}
      className="border-accent/40 bg-surface-2 flex flex-col gap-3 rounded-xl border p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-accent flex items-center gap-1.5 text-sm font-semibold">
          <BookOpen className="size-4" aria-hidden />
          {t('assistant.playDraft.title')}
        </span>
        <Badge tone={saved ? 'made' : 'neutral'}>
          {saved ? t('assistant.playDraft.saved') : t('assistant.plan.notSaved')}
        </Badge>
      </div>
      <div>
        <h3 className="text-lg font-semibold">{draft.name}</h3>
        <p className="text-muted text-sm">
          {t(`playbook.categories.${draft.category}`)} ·{' '}
          {t('playbook.steps', { count: draft.steps.length })}
        </p>
      </div>
      <PlayAnimator play={draft} maxWidth={420} />
      {draft.description ? <p className="text-sm">{draft.description}</p> : null}
      {draft.instructions ? (
        <p className="text-muted text-sm whitespace-pre-wrap">{draft.instructions}</p>
      ) : null}
      {state === 'error' ? (
        <p className="text-missed text-sm" role="alert">
          {t('assistant.playDraft.saveError')}
        </p>
      ) : null}
      {saved ? (
        <Link to={`/playbook/${saved}`} className="text-accent text-sm font-medium underline">
          {t('assistant.playDraft.open')}
        </Link>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button icon={<Check className="size-5" aria-hidden />} onClick={add}>
            {t('assistant.playDraft.save')}
          </Button>
          <Button
            variant="secondary"
            icon={<Pencil className="size-5" aria-hidden />}
            onClick={edit}
          >
            {t('assistant.playDraft.edit')}
          </Button>
          <Button
            variant="ghost"
            icon={<X className="size-5" aria-hidden />}
            onClick={() => setState('dismissed')}
          >
            {t('assistant.playDraft.dismiss')}
          </Button>
        </div>
      )}
    </section>
  );
}
