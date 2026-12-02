import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CameraOff, ScanLine } from 'lucide-react';
import { QrCollector } from '@/core/share';

interface DetectedBarcode {
  rawValue: string;
}
interface BarcodeDetectorLike {
  detect(source: CanvasImageSource): Promise<DetectedBarcode[]>;
}
declare global {
  interface Window {
    BarcodeDetector?: new (options: { formats: string[] }) => BarcodeDetectorLike;
  }
}

type Decoder = (video: HTMLVideoElement, canvas: HTMLCanvasElement) => Promise<string[]>;

/** Native detector when the browser has one (Android), jsQR otherwise (iPhone, desktop). */
async function createDecoder(): Promise<Decoder> {
  if (window.BarcodeDetector) {
    try {
      const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
      return async (video) => (await detector.detect(video)).map((code) => code.rawValue);
    } catch {
      // Unsupported format: fall through to jsQR.
    }
  }
  const { default: jsQR } = await import('jsqr');
  return async (video, canvas) => {
    const width = video.videoWidth;
    const height = video.videoHeight;
    if (!width || !height) return [];
    // Downscale big camera frames: faster, and QR codes stay readable.
    const scale = Math.min(1, 800 / Math.max(width, height));
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return [];
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const image = context.getImageData(0, 0, canvas.width, canvas.height);
    const code = jsQR(image.data, image.width, image.height, { inversionAttempts: 'dontInvert' });
    return code ? [code.data] : [];
  };
}

type ScanState =
  | { kind: 'starting' }
  | { kind: 'scanning'; received: number; total: number; missing: number[] }
  | { kind: 'denied' }
  | { kind: 'unavailable' }
  | { kind: 'corrupt' };

/**
 * Reads one QR code or a whole numbered sequence with the camera, in any order, and hands
 * back the reassembled, checksum-verified text.
 */
export function QrScanner({ onComplete }: { onComplete: (json: string) => void }) {
  const { t } = useTranslation();
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<ScanState>({ kind: 'starting' });
  const done = useRef(onComplete);
  useEffect(() => {
    done.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer: number | undefined;
    let stopped = false;
    const collector = new QrCollector();

    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setState({ kind: 'unavailable' });
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
      } catch (error) {
        const denied = error instanceof DOMException && error.name === 'NotAllowedError';
        setState({ kind: denied ? 'denied' : 'unavailable' });
        return;
      }
      if (stopped || !video.current) return;
      video.current.srcObject = stream;
      await video.current.play().catch(() => undefined);
      const decode = await createDecoder();
      setState({ kind: 'scanning', received: 0, total: 0, missing: [] });
      const tick = async () => {
        if (stopped || !video.current || !canvas.current) return;
        try {
          for (const text of await decode(video.current, canvas.current)) {
            const result = await collector.add(text);
            if (result.status === 'complete') {
              stopped = true;
              done.current(result.json);
              return;
            }
            if (result.status === 'corrupt') {
              collector.reset();
              setState({ kind: 'corrupt' });
            } else if (result.status === 'progress' && result.isNew) {
              navigator.vibrate?.(30);
              setState({
                kind: 'scanning',
                received: result.received,
                total: result.total,
                missing: collector.missing(),
              });
            }
          }
        } catch {
          // A frame that cannot be decoded: try the next one.
        }
        timer = window.setTimeout(() => void tick(), 120);
      };
      void tick();
    };
    void start();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  if (state.kind === 'denied' || state.kind === 'unavailable') {
    return (
      <p
        className="border-border bg-surface-2 flex gap-2 rounded-xl border p-3 text-sm"
        role="alert"
      >
        <CameraOff className="text-warning mt-0.5 size-5 shrink-0" aria-hidden />
        {state.kind === 'denied' ? t('share.scan.denied') : t('share.scan.unavailable')}
      </p>
    );
  }

  const progress = state.kind === 'scanning' && state.total > 0 ? state.received / state.total : 0;
  return (
    <div className="flex flex-col gap-3">
      <div className="relative overflow-hidden rounded-2xl bg-black">
        <video ref={video} className="aspect-square w-full object-cover" playsInline muted />
        <div className="pointer-events-none absolute inset-[14%] rounded-2xl border-4 border-white/70" />
        <canvas ref={canvas} className="hidden" />
      </div>
      <div aria-live="polite" className="flex flex-col gap-2">
        {state.kind === 'scanning' && state.total > 1 ? (
          <>
            <div className="bg-surface-2 h-2 overflow-hidden rounded-full">
              <div
                className="bg-accent h-full transition-all"
                style={{ width: `${progress * 100}%` }}
              />
            </div>
            <p className="text-sm font-medium">
              {t('share.scan.progress', { received: state.received, total: state.total })}
            </p>
            {state.missing.length <= 8 ? (
              <p className="text-muted text-sm">
                {t('share.scan.missing', { list: state.missing.join(', ') })}
              </p>
            ) : null}
          </>
        ) : (
          <p className="text-muted flex items-center gap-2 text-sm">
            <ScanLine className="size-4" aria-hidden />
            {state.kind === 'corrupt' ? t('share.scan.corrupt') : t('share.scan.aim')}
          </p>
        )}
      </div>
    </div>
  );
}
