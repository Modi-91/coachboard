import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Sparkles } from 'lucide-react';
import { useAi } from '@/ai/useAi';
import { ProviderError } from '@/core/agent';
import {
  generatePlayerComment,
  higherIsBetter,
  metricValue,
  progressTrend,
  RecapError,
  type PlayerComment,
  type ProgressMetric,
} from '@/core/recap';
import type { PlayerGameLine } from '@/core/stats';
import { formatDate, formatNumber } from '@/i18n/format';
import { providerErrorText } from '@/features/assistant/providerErrors';
import {
  loadAgentContext,
  readyProvider,
  recapLanguage,
  timeoutSignal,
} from '@/features/recap/aiJob';
import { Button } from '@/ui/components/Button';
import { Card, SectionTitle } from '@/ui/components/Card';
import { Segmented } from '@/ui/components/Segmented';
import { cn } from '@/ui/cn';
import { formatAverage, formatSigned } from './format';
import { LineChart } from './LineChart';
import { niceTicks } from './ticks';

type Range = '5' | '10' | 'all';

const COMMENT_TIMEOUT_MS = 90_000;

export interface ProgressCardProps {
  teamId: string;
  playerId: string;
  /** Completed games of the player, oldest first. */
  lines: PlayerGameLine[];
}

/**
 * A player's progression: one curve (points, shooting, fouls or plus-minus) over the last
 * games, the recent games compared with the earlier ones, and an AI comment on demand.
 */
export function ProgressCard({ teamId, playerId, lines }: ProgressCardProps) {
  const { t, i18n } = useTranslation();
  const { state: ai } = useAi();
  const [metric, setMetric] = useState<ProgressMetric>('points');
  const [range, setRange] = useState<Range>('10');
  const [busy, setBusy] = useState(false);
  const [comment, setComment] = useState<PlayerComment | null>(null);
  const [error, setError] = useState<string | null>(null);

  const shown = useMemo(
    () => (range === 'all' ? lines : lines.slice(-Number(range))),
    [lines, range],
  );
  const tracked = lines.some((l) => l.plusMinus !== null);
  const metrics: ProgressMetric[] = tracked
    ? ['points', 'shooting', 'fouls', 'plus_minus']
    : ['points', 'shooting', 'fouls'];
  const current = metrics.includes(metric) ? metric : 'points';
  const values = shown.map((line) => metricValue(line, current));
  const trend = progressTrend(shown, current);
  const lang = i18n.language;

  const unit = (value: number) =>
    current === 'shooting'
      ? formatNumber(value / 100, lang, { style: 'percent', maximumFractionDigits: 1 })
      : current === 'plus_minus'
        ? formatSigned(value, lang)
        : formatAverage(value, lang);
  const known = values.filter((v): v is number => v !== null);
  const low = current === 'plus_minus' ? Math.min(0, ...known) : 0;
  const high =
    current === 'shooting' ? 100 : Math.max(current === 'fouls' ? 5 : 4, ...known, low + 1);
  const ticks = niceTicks(low, high, 3);
  const shortDate = (iso: string) => formatDate(iso, lang, { day: 'numeric', month: 'short' });

  const ask = async () => {
    setError(null);
    const ready = await readyProvider();
    if (!ready) return;
    setBusy(true);
    const { signal, clear } = timeoutSignal(COMMENT_TIMEOUT_MS);
    try {
      const ctx = await loadAgentContext(teamId, ready.settings.anonymize);
      if (!ctx) throw new RecapError('NO_DATA');
      const result = await generatePlayerComment({
        ctx,
        playerId,
        lastN: range === 'all' ? 100 : Number(range),
        provider: ready.provider,
        language: recapLanguage(lang),
        signal,
      });
      setComment(result.comment);
    } catch (cause) {
      const reason =
        cause instanceof RecapError
          ? t('recap.errors.noAnswer')
          : cause instanceof ProviderError && cause.kind === 'aborted'
            ? t('recap.errors.timeout')
            : providerErrorText(t, cause, ready.settings.provider);
      setError(t('progress.failed', { reason }));
    } finally {
      clear();
      setBusy(false);
    }
  };

  const trendTone =
    trend === null || trend.change === 0
      ? 'text-muted'
      : trend.change > 0 === higherIsBetter(current)
        ? 'text-made'
        : 'text-missed';

  return (
    <Card className="flex flex-col gap-4">
      <SectionTitle className="mb-0">{t('progress.title')}</SectionTitle>
      <Segmented
        label={t('progress.metric')}
        value={current}
        onChange={setMetric}
        options={metrics.map((m) => ({ value: m, label: t(`progress.metrics.${m}`) }))}
      />
      <Segmented
        label={t('progress.range')}
        value={range}
        onChange={(value) => {
          setRange(value);
          setComment(null);
        }}
        options={[
          { value: '5', label: t('progress.last', { count: 5 }) },
          { value: '10', label: t('progress.last', { count: 10 }) },
          { value: 'all', label: t('progress.all') },
        ]}
      />

      {shown.length >= 2 ? (
        <LineChart
          points={shown.map((line, i) => ({
            y: values[i] ?? null,
            label: `${shortDate(line.date)} · ${line.opponent} · ${
              values[i] === null || values[i] === undefined ? '—' : unit(values[i]!)
            }`,
          }))}
          yMin={ticks[0] ?? low}
          yMax={ticks.at(-1) ?? high}
          yTicks={ticks}
          formatTick={String}
          baseline={current === 'plus_minus' ? 0 : undefined}
          ariaLabel={t('progress.chartAria', { metric: t(`progress.metrics.${current}`) })}
          height={150}
          dots
        />
      ) : (
        <p className="text-muted text-sm">{t('progress.tooFewForChart')}</p>
      )}

      <p className={cn('text-sm font-medium', trendTone)} data-testid="progress-trend">
        {trend
          ? t('progress.trend', {
              count: trend.window,
              recent: unit(trend.recent),
              earlier: unit(trend.earlier),
              change:
                current === 'shooting'
                  ? `${formatSigned(trend.change, lang)} pts`
                  : formatSigned(trend.change, lang),
            })
          : t('progress.noTrend')}
      </p>

      {comment ? (
        <div className="bg-surface-2 rounded-xl p-3">
          <p className="mb-1 flex items-center gap-1 text-sm font-semibold">
            <Sparkles className="text-accent size-4" aria-hidden />
            {t('progress.commentTitle', { count: comment.games })}
          </p>
          <p data-testid="progress-comment">{comment.text}</p>
          {comment.unsourced.length > 0 ? (
            <p className="text-warning mt-2 text-sm">
              {t('recap.unsourced', {
                count: comment.unsourced.length,
                figures: comment.unsourced.join(', '),
              })}
            </p>
          ) : null}
        </div>
      ) : null}
      {error ? (
        <p className="text-warning text-sm" role="alert">
          {error}
        </p>
      ) : null}
      {ai === undefined ? null : ai.missing === null ? (
        <Button
          variant="secondary"
          disabled={busy}
          icon={<Sparkles className={cn('size-5', busy && 'animate-pulse')} aria-hidden />}
          onClick={() => void ask()}
        >
          {busy
            ? t('progress.commenting')
            : comment
              ? t('progress.recomment')
              : t('progress.comment')}
        </Button>
      ) : (
        <p className="text-muted text-sm">
          {t('progress.noAi')}{' '}
          <Link to="/settings" className="text-accent font-semibold hover:underline">
            {t('recap.openSettings')}
          </Link>
        </p>
      )}
    </Card>
  );
}
