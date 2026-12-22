import { describe, expect, it } from 'vitest';
import type { PlayerGameLine } from '../stats/season';
import { metricValue, progressTrend } from './progress';

const split = (made: number, attempted: number) => ({
  made,
  attempted,
});

function line(points: number, fg: [number, number], fouls = 1, plusMinus: number | null = null) {
  return {
    matchId: `m${points}`,
    date: '2026-11-01',
    opponent: 'X',
    jersey: '4',
    points,
    fouls,
    fouledOut: false,
    shooting: { fg: split(...fg) },
    plusMinus,
    seconds: plusMinus === null ? null : 600,
  } as unknown as PlayerGameLine;
}

describe('player progression', () => {
  it('gives one value per game, null when there is nothing to measure', () => {
    expect(metricValue(line(12, [5, 10]), 'points')).toBe(12);
    expect(metricValue(line(12, [5, 10]), 'shooting')).toBe(50);
    expect(metricValue(line(0, [0, 0]), 'shooting')).toBe(null);
    expect(metricValue(line(0, [0, 0]), 'plus_minus')).toBe(null);
  });

  it('compares the recent half with the earlier one, from 4 games', () => {
    const lines = [line(4, [2, 8]), line(6, [3, 8]), line(10, [5, 10]), line(12, [6, 10])];
    expect(progressTrend(lines.slice(0, 3), 'points')).toBe(null);
    expect(progressTrend(lines, 'points')).toEqual({
      window: 2,
      earlier: 5,
      recent: 11,
      change: 6,
    });
    // Shooting is pooled: 5/16 then 11/20.
    expect(progressTrend(lines, 'shooting')).toEqual({
      window: 2,
      earlier: 31.3,
      recent: 55,
      change: 23.7,
    });
  });

  it('has no trend without values in one of the halves', () => {
    const lines = [
      line(4, [2, 8]),
      line(6, [3, 8]),
      line(10, [5, 10], 1, 3),
      line(12, [6, 10], 1, 5),
    ];
    expect(progressTrend(lines, 'plus_minus')).toBe(null);
  });
});
