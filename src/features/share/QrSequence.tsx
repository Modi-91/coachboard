import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { encodeQrFrames } from '@/core/share';
import { IconButton } from '@/ui/components/Button';
import { Skeleton } from '@/ui/components/Skeleton';
import { QrCode } from './QrCode';

/** Time each code stays on screen while the sequence loops. */
const FRAME_MS = 1100;

/**
 * Shows content as numbered QR codes, looping automatically: the other phone reads them
 * in any order and says which ones are still missing.
 */
export function QrSequence({ json }: { json: string }) {
  const { t } = useTranslation();
  const [frames, setFrames] = useState<string[] | null>(null);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(true);

  useEffect(() => {
    let alive = true;
    void encodeQrFrames(json).then((list) => {
      if (alive) setFrames(list);
    });
    return () => {
      alive = false;
    };
  }, [json]);

  const total = frames?.length ?? 0;
  useEffect(() => {
    if (!playing || total < 2) return;
    const timer = window.setInterval(() => setIndex((i) => (i + 1) % total), FRAME_MS);
    return () => window.clearInterval(timer);
  }, [playing, total]);

  if (!frames) return <Skeleton className="mx-auto aspect-square w-full max-w-96" />;
  const current = Math.min(index, total - 1);
  return (
    <div className="flex flex-col items-center gap-3">
      <div className="w-full max-w-96 rounded-2xl bg-white p-1.5">
        <QrCode
          text={frames[current]!}
          label={t('share.qr.codeLabel', { n: current + 1, total })}
          className="block w-full"
        />
      </div>
      {total > 1 ? (
        <div className="flex items-center gap-1">
          <IconButton
            label={t('share.qr.previous')}
            onClick={() => {
              setPlaying(false);
              setIndex((current - 1 + total) % total);
            }}
          >
            <ChevronLeft className="size-6" aria-hidden />
          </IconButton>
          <IconButton
            label={playing ? t('share.qr.pause') : t('share.qr.play')}
            onClick={() => setPlaying((p) => !p)}
          >
            {playing ? (
              <Pause className="size-6" aria-hidden />
            ) : (
              <Play className="size-6" aria-hidden />
            )}
          </IconButton>
          <IconButton
            label={t('share.qr.next')}
            onClick={() => {
              setPlaying(false);
              setIndex((current + 1) % total);
            }}
          >
            <ChevronRight className="size-6" aria-hidden />
          </IconButton>
          <span className="ml-2 text-lg font-semibold tabular-nums" aria-live="polite">
            {current + 1} / {total}
          </span>
        </div>
      ) : null}
      <p className="text-muted text-center text-sm">
        {total > 1 ? t('share.qr.sequenceHint', { count: total }) : t('share.qr.singleHint')}
      </p>
    </div>
  );
}
