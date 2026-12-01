import type { MatchFormat } from '../schemas/match';

export function regulationPeriods(format: MatchFormat): number {
  return format === 'quarters' ? 4 : 2;
}

export function isOvertime(period: number, format: MatchFormat): boolean {
  return period > regulationPeriods(format);
}

/**
 * Period whose team-foul count applies. FIBA: fouls in any overtime are added to
 * the last regulation period (4th quarter, or 2nd half).
 */
export function teamFoulPeriod(period: number, format: MatchFormat): number {
  return Math.min(period, regulationPeriods(format));
}

/** Short label key and number, e.g. { kind: 'Q', n: 3 } or { kind: 'OT', n: 1 }. */
export function periodInfo(
  period: number,
  format: MatchFormat,
): { kind: 'Q' | 'H' | 'OT'; n: number } {
  const regulation = regulationPeriods(format);
  if (period > regulation) return { kind: 'OT', n: period - regulation };
  return { kind: format === 'quarters' ? 'Q' : 'H', n: period };
}
