import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FileUp, QrCode as QrIcon } from 'lucide-react';
import { QR_MAX_FRAMES, qrFrameCount } from '@/core/share';
import { Button } from '@/ui/components/Button';
import { deliverFile, type DeliveryOutcome } from './deliver';
import { JSON_TYPE } from './plan';
import { QrSequence } from './QrSequence';

export interface Payload {
  fileName: string;
  /** The file's content: CoachBoard JSON, or CSV when `mimeType` says so. */
  json: string;
  /** Defaults to JSON. Only CoachBoard JSON files can be sent as QR codes. */
  mimeType?: string;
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
  const mimeType = payload.mimeType ?? JSON_TYPE;
  const isJson = mimeType === JSON_TYPE;
  const [frames, setFrames] = useState<number | null>(null);
  const kb = Math.max(1, Math.round(new Blob([payload.json]).size / 1024));

  useEffect(() => {
    if (!isJson) return;
    let alive = true;
    void qrFrameCount(payload.json).then((count) => alive && setFrames(count));
    return () => {
      alive = false;
    };
  }, [payload.json, isJson]);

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
          const result = await deliverFile(payload.fileName, payload.json, mimeType);
          setOutcome(result);
          if (result !== 'cancelled') onSent?.(result);
        }}
      >
        {t('share.sendFile')}
      </Button>
      <p className="text-muted text-sm">
        {t(isJson ? 'share.sendFileHint' : 'share.sendCsvHint', { size: kb })}
      </p>
      {isJson ? <p className="text-muted text-sm">{t('share.receiveHint')}</p> : null}
      {outcome === 'downloaded' ? (
        <p className="text-made text-sm" role="status">
          {t('share.downloaded', { name: payload.fileName })}
        </p>
      ) : outcome === 'shared' ? (
        <p className="text-made text-sm" role="status">
          {t('share.shared')}
        </p>
      ) : null}
      {!isJson || frames === null ? null : frames > QR_MAX_FRAMES ? (
        <p className="text-muted text-sm">{t('share.qrTooBig')}</p>
      ) : (
        <>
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
        </>
      )}
    </div>
  );
}
