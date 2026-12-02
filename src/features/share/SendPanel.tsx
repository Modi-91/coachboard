import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FileUp, QrCode as QrIcon } from 'lucide-react';
import { Button } from '@/ui/components/Button';
import { deliverFile, type DeliveryOutcome } from './deliver';
import { QrSequence } from './QrSequence';

export interface Payload {
  fileName: string;
  json: string;
}

/** The two ways to send something: a file (preferred) or QR codes shown on screen. */
export function SendPanel({
  payload,
  onSent,
}: {
  payload: Payload;
  onSent?: (outcome: DeliveryOutcome | 'qr') => void;
}) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<'choose' | 'qr'>('choose');
  const [outcome, setOutcome] = useState<DeliveryOutcome | null>(null);
  const kb = Math.max(1, Math.round(new Blob([payload.json]).size / 1024));

  if (mode === 'qr') {
    return (
      <div className="flex flex-col gap-3">
        <QrSequence json={payload.json} />
        <Button variant="secondary" onClick={() => setMode('choose')}>
          {t('share.backToFile')}
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <Button
        size="lg"
        icon={<FileUp className="size-5" aria-hidden />}
        onClick={async () => {
          const result = await deliverFile(payload.fileName, payload.json);
          setOutcome(result);
          if (result !== 'cancelled') onSent?.(result);
        }}
      >
        {t('share.sendFile')}
      </Button>
      <p className="text-muted text-sm">{t('share.sendFileHint', { size: kb })}</p>
      {outcome === 'downloaded' ? (
        <p className="text-made text-sm" role="status">
          {t('share.downloaded', { name: payload.fileName })}
        </p>
      ) : outcome === 'shared' ? (
        <p className="text-made text-sm" role="status">
          {t('share.shared')}
        </p>
      ) : null}
      <Button
        variant="secondary"
        size="lg"
        icon={<QrIcon className="size-5" aria-hidden />}
        onClick={() => {
          setMode('qr');
          onSent?.('qr');
        }}
      >
        {t('share.showQr')}
      </Button>
      <p className="text-muted text-sm">{t('share.showQrHint')}</p>
    </div>
  );
}
