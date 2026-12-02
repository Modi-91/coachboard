import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRightLeft, Lock } from 'lucide-react';
import { shareFileName } from '@/core/share';
import type { Match } from '@/core/schemas/match';
import { shareRepository } from '@/db/share';
import { Button } from '@/ui/components/Button';
import { Dialog, DialogBody } from '@/ui/components/Dialog';
import { Skeleton } from '@/ui/components/Skeleton';
import { SendPanel, type Payload } from './SendPanel';

/**
 * Passes live entry to another phone (coach → assistant). This phone keeps recording
 * until the coach confirms the other one received the game; then it becomes read-only,
 * so two phones never record the same game at once.
 */
export function HandoffDialog({ match, onClose }: { match: Match; onClose: () => void }) {
  const { t } = useTranslation();
  const [payload, setPayload] = useState<Payload | null>(null);
  const [sent, setSent] = useState(false);
  useEffect(() => {
    let alive = true;
    void shareRepository.exportMatch(match.id, true).then((file) => {
      if (alive) {
        setPayload({
          fileName: shareFileName('handoff', match.opponent, match.date),
          json: JSON.stringify(file),
        });
      }
    });
    return () => {
      alive = false;
    };
  }, [match.id, match.opponent, match.date]);

  return (
    <Dialog open onClose={onClose} title={t('handoff.title')}>
      <DialogBody>
        <div className="flex flex-col gap-4">
          <ol className="text-muted flex list-decimal flex-col gap-1 pl-5 text-sm">
            <li>{t('handoff.step1')}</li>
            <li>{t('handoff.step2')}</li>
            <li>{t('handoff.step3')}</li>
          </ol>
          {payload ? (
            <SendPanel payload={payload} onSent={() => setSent(true)} />
          ) : (
            <Skeleton className="h-28" />
          )}
          <div className="border-border flex flex-col gap-2 border-t pt-4">
            <Button
              variant={sent ? 'primary' : 'secondary'}
              size="lg"
              icon={<Lock className="size-5" aria-hidden />}
              onClick={async () => {
                await shareRepository.releaseMatch(match.id);
                onClose();
              }}
            >
              {t('handoff.confirm')}
            </Button>
            <p className="text-muted flex gap-2 text-sm">
              <ArrowRightLeft className="mt-0.5 size-4 shrink-0" aria-hidden />
              {t('handoff.confirmHint')}
            </p>
          </div>
        </div>
      </DialogBody>
    </Dialog>
  );
}
