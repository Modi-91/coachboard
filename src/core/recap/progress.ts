import type { PlayerGameLine } from '../stats/season';

/**
 * A player's progression over their last games, computed on the device: one value per
 * game for the curve, and the recent games compared with the earlier ones.
 */

export const PROGRESS_METRICS = ['points', 'shooting', 'fouls', 'plus_minus'] as const;
export type ProgressMetric = (typeof PROGRESS_METRICS)[number];

/** Fewer games than this and a trend means nothing (same rule as the assistant). */
export const MIN_TREND_GAMES = 4;

const round1 = (n: number) => Math.round(n * 10) / 10;

/** The value of one game, or null when there is none (no shot, no lineup recorded). */
export function metricValue(line: PlayerGameLine, metric: ProgressMetric): number | null {
  switch (metric) {
    case 'points':
      return line.points;
    case 'fouls':
      return line.fouls;
    case 'plus_minus':
      return line.plusMinus;
    case 'shooting': {
      const { made, attempted } = line.shooting.fg;
      return attempted === 0 ? null : round1((made / attempted) * 100);
    }
  }
}

/** Value of a group of games: an average, or for shooting the pooled percentage. */
function windowValue(lines: readonly PlayerGameLine[], metric: ProgressMetric): number | null {
  if (metric === 'shooting') {
    const made = lines.reduce((n, l) => n + l.shooting.fg.made, 0);
    const attempted = lines.reduce((n, l) => n + l.shooting.fg.attempted, 0);
    return attempted === 0 ? null : round1((made / attempted) * 100);
  }
  const values = lines.map((l) => metricValue(l, metric)).filter((v): v is number => v !== null);
  return values.length === 0 ? null : round1(values.reduce((a, b) => a + b, 0) / values.length);
}

export interface ProgressTrend {
  /** Games in each half compared (the most recent ones against the ones before). */
  window: number;
  earlier: number;
  recent: number;
  change: number;
}

/** Recent half of the games against the earlier half; null under 4 games or without data. */
export function progressTrend(
  lines: readonly PlayerGameLine[],
  metric: ProgressMetric,
): ProgressTrend | null {
  if (lines.length < MIN_TREND_GAMES) return null;
  const window = Math.floor(lines.length / 2);
  const earlier = windowValue(lines.slice(0, lines.length - window), metric);
  const recent = windowValue(lines.slice(-window), metric);
  if (earlier === null || recent === null) return null;
  return { window, earlier, recent, change: round1(recent - earlier) };
}

/** Whether a higher value is better (fouls are the exception). */
export function higherIsBetter(metric: ProgressMetric): boolean {
  return metric !== 'fouls';
}
