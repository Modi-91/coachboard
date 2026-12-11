import {
  DEFAULT_PERIOD_MINUTES,
  DEFAULT_TIMEOUTS,
  type MatchFormat,
  type MatchRules,
} from '../schemas/match';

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

/**
 * Timeout phase of a period: 1 = first half, 2 = second half, 3 and up = each overtime.
 * With quarters, Q1–Q2 are the first half and Q3–Q4 the second.
 */
export function timeoutPhase(period: number, format: MatchFormat): number {
  const regulation = regulationPeriods(format);
  if (period > regulation) return 2 + (period - regulation);
  return period <= regulation / 2 ? 1 : 2;
}

/** Timeouts each team may take in a phase (see `timeoutPhase`). */
export function timeoutsAllowed(phase: number, rules: Pick<MatchRules, 'timeouts'>): number {
  const quotas = rules.timeouts ?? DEFAULT_TIMEOUTS;
  if (phase === 1) return quotas.firstHalf;
  if (phase === 2) return quotas.secondHalf;
  return quotas.overtime;
}

/** Length of a period in seconds: regulation periods, or overtimes. */
export function periodSeconds(
  period: number,
  format: MatchFormat,
  rules: Pick<MatchRules, 'periodMinutes' | 'overtimeMinutes'>,
): number {
  const minutes = isOvertime(period, format)
    ? rules.overtimeMinutes
    : (rules.periodMinutes ?? DEFAULT_PERIOD_MINUTES[format]);
  return minutes * 60;
}
