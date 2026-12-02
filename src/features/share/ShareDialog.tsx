import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog, DialogBody } from '@/ui/components/Dialog';
import { Skeleton } from '@/ui/components/Skeleton';
import { SendPanel, type Payload } from './SendPanel';

/**
 * Shares a game, a team or plays with another phone: by file through the share sheet,
 * or as QR codes. Rendered only while open (the caller mounts it on demand).
 */
export function ShareDialog({
  title,
  intro,
  load,
  onClose,
}: {
  title: string;
  intro: string;
  load: () => Promise<Payload>;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [payload, setPayload] = useState<Payload | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    load().then(
      (value) => alive && setPayload(value),
      () => alive && setFailed(true),
    );
    return () => {
      alive = false;
    };
    // Loaded once when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <Dialog open onClose={onClose} title={title}>
      <DialogBody>
        <div className="flex flex-col gap-4">
          <p className="text-muted">{intro}</p>
          {failed ? (
            <p className="text-missed text-sm" role="alert">
              {t('share.exportError')}
            </p>
          ) : payload ? (
            <SendPanel payload={payload} />
          ) : (
            <Skeleton className="h-28" />
          )}
        </div>
      </DialogBody>
    </Dialog>
  );
}
