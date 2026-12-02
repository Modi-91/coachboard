import { useEffect, useRef, useState, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import type Konva from 'konva';
import { ChevronLeft, ChevronRight, Pause, Play as PlayIcon, RotateCcw } from 'lucide-react';
import { frameAt, type Play } from '@/core/playbook';
import { useSettings } from '@/app/settings-context';
import { IconButton } from '@/ui/components/Button';
import { useElementWidth } from '@/ui/court/useElementWidth';
import { PlayCourt } from './PlayCourt';

/** Seconds to play one step (players moving, ball travelling). */
const STEP_SECONDS = 1.6;

/**
 * Animated playback of a play: smooth on phones (requestAnimationFrame, nothing stored),
 * with step-by-step controls.
 */
export function PlayAnimator({
  play,
  maxWidth = 560,
  autoPlay = false,
  stageRef,
}: {
  play: Play;
  maxWidth?: number;
  autoPlay?: boolean;
  stageRef?: Ref<Konva.Stage>;
}) {
  const { t } = useTranslation();
  const { settings } = useSettings();
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const [position, setPosition] = useState(0);
  const [playing, setPlaying] = useState(autoPlay && play.steps.length > 1);
  const last = play.steps.length - 1;
  const raf = useRef<number | null>(null);

  useEffect(() => {
    if (!playing) return;
    let previous = performance.now();
    const tick = (now: number) => {
      const delta = (now - previous) / 1000 / STEP_SECONDS;
      previous = now;
      setPosition((p) => {
        const next = Math.min(p + delta, last);
        if (next >= last) setPlaying(false);
        return next;
      });
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => {
      if (raf.current !== null) cancelAnimationFrame(raf.current);
    };
  }, [playing, last]);

  const frame = frameAt(play.steps, position);
  const stepIndex = Math.min(Math.round(position), last);
  const atEnd = position >= last;
  const note = play.steps[Math.min(Math.floor(position + 0.001), last)]?.note;

  return (
    <div className="flex flex-col gap-3">
      <div ref={ref} className="mx-auto w-full" style={{ maxWidth }}>
        <PlayCourt
          width={width}
          view={play.court}
          ariaLabel={t('playbook.courtLabel', { name: play.name })}
          themeKey={settings.theme}
          players={frame.players}
          ball={frame.ball}
          arrows={frame.arrows}
          arrowFade={frame.progress}
          stageRef={stageRef}
        />
      </div>
      {last > 0 ? (
        <div className="flex items-center justify-center gap-1">
          <IconButton
            label={t('playbook.previousStep')}
            disabled={position <= 0}
            onClick={() => {
              setPlaying(false);
              setPosition(Math.max(0, Math.ceil(position) - 1));
            }}
          >
            <ChevronLeft className="size-6" aria-hidden />
          </IconButton>
          <IconButton
            label={
              playing ? t('playbook.pause') : atEnd ? t('playbook.replay') : t('playbook.play')
            }
            className="bg-accent text-on-accent hover:bg-accent-hover hover:text-on-accent"
            onClick={() => {
              if (playing) return setPlaying(false);
              if (atEnd) setPosition(0);
              setPlaying(true);
            }}
          >
            {playing ? (
              <Pause className="size-6" aria-hidden />
            ) : atEnd ? (
              <RotateCcw className="size-6" aria-hidden />
            ) : (
              <PlayIcon className="size-6" aria-hidden />
            )}
          </IconButton>
          <IconButton
            label={t('playbook.nextStep')}
            disabled={atEnd}
            onClick={() => {
              setPlaying(false);
              setPosition(Math.min(last, Math.floor(position) + 1));
            }}
          >
            <ChevronRight className="size-6" aria-hidden />
          </IconButton>
          <span className="text-muted ml-2 text-sm tabular-nums" aria-live="polite">
            {t('playbook.stepOf', { step: stepIndex + 1, total: last + 1 })}
          </span>
        </div>
      ) : null}
      {note ? <p className="text-center text-sm">{note}</p> : null}
    </div>
  );
}
