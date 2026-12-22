import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Image, MessageSquareText, RefreshCw, Sparkles } from 'lucide-react';
import { useAi } from '@/ai/useAi';
import type { MatchState } from '@/core/match/replay';
import type { Match } from '@/core/schemas/match';
import { shareFileName } from '@/core/share';
import { formatDate } from '@/i18n/format';
import { Badge } from '@/ui/components/Badge';
import { Button } from '@/ui/components/Button';
import { Card, SectionTitle } from '@/ui/components/Card';
import { useToast } from '@/ui/toast';
import { recapContent, recapShareText } from './recapText';
import { recapImage, shareImage, shareText, type ShareOutcome } from './shareRecap';
import type { useRecap } from './useRecap';

export interface RecapCardProps {
  match: Match;
  state: MatchState;
  job: ReturnType<typeof useRecap>;
}

/**
 * The recap at the top of a finished game: the AI recap when there is one (verdict, key
 * points, training priorities), the key facts computed on the phone otherwise. Shared in
 * one tap as text or as an image.
 */
export function RecapCard({ match, state, job }: RecapCardProps) {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const { state: ai } = useAi();
  const [sharing, setSharing] = useState(false);
  const content = recapContent(t, i18n.language, match, state);
  const recap = match.recap;
  const aiReady = ai !== undefined && ai.missing === null;

  const done = (outcome: ShareOutcome) => {
    if (outcome === 'copied') toast.show(t('recap.copied'));
    if (outcome === 'downloaded') toast.show(t('recap.imageSaved'));
  };
  const share = async (kind: 'text' | 'image') => {
    setSharing(true);
    try {
      if (kind === 'text') {
        done(await shareText(content.headline, recapShareText(t, content)));
      } else {
        const file = await recapImage(
          content,
          {
            keyPoints: t('recap.keyPoints'),
            priorities: t('recap.priorities'),
            signature: t('recap.signature'),
          },
          shareFileName('recap', match.opponent, match.date, 'png'),
        );
        done(await shareImage(file, content.headline));
      }
    } catch {
      toast.show(t('recap.shareFailed'), { tone: 'error' });
    } finally {
      setSharing(false);
    }
  };

  return (
    <Card className="flex flex-col gap-3" aria-busy={job.busy}>
      <div className="flex items-center justify-between gap-2">
        <SectionTitle className="mb-0">{t('recap.title')}</SectionTitle>
        <Badge tone={recap ? 'accent' : 'neutral'}>
          {recap ? t('recap.aiBadge') : t('recap.localBadge')}
        </Badge>
      </div>

      {content.verdict ? <p className="text-lg font-semibold">{content.verdict}</p> : null}

      {content.points.length ? (
        <div>
          {recap ? <h3 className="mb-1 text-sm font-semibold">{t('recap.keyPoints')}</h3> : null}
          <ul className="flex list-disc flex-col gap-1 pl-5" data-testid="recap-points">
            {content.points.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {content.priorities.length ? (
        <div>
          <h3 className="mb-1 text-sm font-semibold">{t('recap.priorities')}</h3>
          <ul className="flex list-disc flex-col gap-1 pl-5">
            {content.priorities.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {recap && recap.unsourced.length > 0 ? (
        <p className="text-warning text-sm">
          {t('recap.unsourced', {
            count: recap.unsourced.length,
            figures: recap.unsourced.join(', '),
          })}
        </p>
      ) : null}

      {recap ? (
        <p className="text-muted text-xs">
          {t('recap.writtenAt', {
            date: formatDate(recap.generatedAt, i18n.language, {
              dateStyle: 'medium',
              timeStyle: 'short',
            }),
          })}
        </p>
      ) : null}

      {job.busy ? (
        <p className="text-muted flex items-center gap-2 text-sm" role="status">
          <Sparkles className="size-4 animate-pulse" aria-hidden />
          {t('recap.writing')}
        </p>
      ) : null}
      {job.error ? (
        <p className="text-warning text-sm" role="alert">
          {job.error}
        </p>
      ) : null}

      {!recap && !job.busy && ai !== undefined ? (
        aiReady ? (
          <Button
            variant="secondary"
            icon={<Sparkles className="size-5" aria-hidden />}
            onClick={() => void job.generate()}
          >
            {t('recap.generate')}
          </Button>
        ) : (
          <p className="text-muted text-sm">
            {t('recap.noAi')}{' '}
            <Link to="/settings" className="text-accent font-semibold hover:underline">
              {t('recap.openSettings')}
            </Link>
          </p>
        )
      ) : null}

      <div className="grid grid-cols-2 gap-2">
        <Button
          variant="secondary"
          disabled={sharing}
          icon={<MessageSquareText className="size-5" aria-hidden />}
          onClick={() => void share('text')}
        >
          {t('recap.shareText')}
        </Button>
        <Button
          variant="secondary"
          disabled={sharing}
          icon={<Image className="size-5" aria-hidden />}
          onClick={() => void share('image')}
        >
          {t('recap.shareImage')}
        </Button>
      </div>
      {recap && aiReady && !job.busy ? (
        <Button
          variant="ghost"
          icon={<RefreshCw className="size-4" aria-hidden />}
          onClick={() => void job.generate()}
        >
          {t('recap.regenerate')}
        </Button>
      ) : null}
    </Card>
  );
}
