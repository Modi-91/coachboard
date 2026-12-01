import type { FreeThrowPayload, ShotPayload } from '../schemas/match';
import { gameRecords, periodKey, type GameRecord, type PeriodKey } from './records';
import { summarizeShooting, type ShootingSummary } from './shooting';

export interface ScorePoint {
  /** 0 for the start of the game, then one point per scoring change. */
  step: number;
  period: number;
  periodKey: PeriodKey;
  us: number;
  them: number;
  /** us − them. */
  margin: number;
}

/**
 * Score after each scoring action, from the effective events (voids and corrections
 * applied, "−1" included, never below 0). Used for the score-flow chart.
 */
export function scoreFlow({ match, state }: GameRecord): ScorePoint[] {
  const us = { value: 0 };
  const them = { value: 0 };
  const points: ScorePoint[] = [
    { step: 0, period: 1, periodKey: periodKey(1, match.format), us: 0, them: 0, margin: 0 },
  ];
  const add = (side: { value: number }, delta: number) => {
    side.value = Math.max(0, side.value + delta);
  };
  for (let i = state.history.length - 1; i >= 0; i -= 1) {
    const { event, voided, payload } = state.history[i]!;
    if (voided) continue;
    const before = us.value * 1000 + them.value;
    switch (event.type) {
      case 'shot': {
        const p = payload as ShotPayload;
        if (p.made) add(us, p.value);
        break;
      }
      case 'free_throw': {
        const p = payload as FreeThrowPayload;
        add(us, Math.min(p.made, p.attempted));
        break;
      }
      case 'opponent_score':
        add(them, event.payload.points);
        break;
      case 'score_adjustment':
        add(event.payload.team === 'us' ? us : them, event.payload.delta);
        break;
      default:
        continue;
    }
    if (us.value * 1000 + them.value === before) continue;
    points.push({
      step: points.length,
      period: event.period,
      periodKey: periodKey(event.period, match.format),
      us: us.value,
      them: them.value,
      margin: us.value - them.value,
    });
  }
  return points;
}

export type Outcome = 'won' | 'lost' | 'tied';

export interface GameResult {
  matchId: string;
  date: string;
  opponent: string;
  us: number;
  them: number;
  margin: number;
  outcome: Outcome;
  shooting: ShootingSummary;
}

export function gameResult(game: GameRecord): GameResult {
  const { us, them } = game.state.score;
  const records = gameRecords(game);
  return {
    matchId: game.match.id,
    date: game.match.date,
    opponent: game.match.opponent,
    us,
    them,
    margin: us - them,
    outcome: us > them ? 'won' : us < them ? 'lost' : 'tied',
    shooting: summarizeShooting(records.shots, records.freeThrows),
  };
}
