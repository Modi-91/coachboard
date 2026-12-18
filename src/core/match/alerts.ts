import { z } from 'zod';
import type { Match } from '../schemas/match';
import type { MatchState } from './replay';

/**
 * Live alerts: situations the coach should not miss while watching the game, computed on
 * the device from the event log (no AI, works offline). An alert fires once, when the
 * situation appears after a new action, never again for the same state.
 */

export const liveAlertSettingsSchema = z.object({
  enabled: z.boolean().default(true),
  /** Missed field goals in a row by one player. */
  missedStreak: z.number().int().min(2).max(10).default(3),
  /** Unanswered opponent points. */
  opponentRun: z.number().int().min(4).max(30).default(8),
});
export type LiveAlertSettings = z.infer<typeof liveAlertSettingsSchema>;
export const DEFAULT_LIVE_ALERTS: LiveAlertSettings = liveAlertSettingsSchema.parse({});

export type LiveAlert =
  | { kind: 'foul_trouble'; playerId: string; fouls: number }
  | { kind: 'fouled_out'; playerId: string }
  | { kind: 'team_penalty'; team: 'us' | 'them' }
  | { kind: 'missed_streak'; playerId: string; count: number }
  | { kind: 'opponent_run'; points: number }
  | { kind: 'last_timeout'; team: 'us' };

interface ShotLike {
  playerId: string;
  made: boolean;
}

/** Effective field goals, newest first. */
function shotsNewestFirst(state: MatchState): ShotLike[] {
  return state.history
    .filter((item) => item.event.type === 'shot' && !item.voided)
    .map((item) => item.payload as ShotLike);
}

/** Missed field goals in a row by this player, counting from their most recent shot. */
export function missedStreak(state: MatchState, playerId: string): number {
  let count = 0;
  for (const shot of shotsNewestFirst(state)) {
    if (shot.playerId !== playerId) continue;
    if (shot.made) break;
    count += 1;
  }
  return count;
}

/** Points the opponent scored since our last points (a run such as 8-0). */
export function opponentRun(state: MatchState): number {
  let points = 0;
  for (const item of state.history) {
    if (item.voided) continue;
    const { event, payload } = item;
    if (event.type === 'opponent_score') {
      points += (payload as { points: number }).points;
    } else if (event.type === 'shot' && (payload as { made: boolean }).made) {
      break;
    } else if (event.type === 'free_throw' && (payload as { made: number }).made > 0) {
      break;
    } else if (event.type === 'score_adjustment') {
      const p = payload as { team: 'us' | 'them'; delta: number };
      if (p.team === 'them') points = Math.max(0, points + p.delta);
    }
  }
  return points;
}

/**
 * Alerts that appear between two states of the same game (before and after one or more
 * new actions). Undoing an action never raises an alert.
 */
export function newAlerts(
  before: MatchState,
  after: MatchState,
  match: Pick<Match, 'rules'>,
  settings: LiveAlertSettings = DEFAULT_LIVE_ALERTS,
): LiveAlert[] {
  if (!settings.enabled || after.ended || after.lastSeq <= before.lastSeq) return [];
  const newest = after.history[0];
  if (!newest || newest.event.type === 'void') return [];
  const alerts: LiveAlert[] = [];

  for (const line of after.players) {
    const previous = before.players.find((p) => p.playerId === line.playerId);
    if (line.status === 'fouled_out' && previous?.status !== 'fouled_out') {
      alerts.push({ kind: 'fouled_out', playerId: line.playerId });
    } else if (
      line.status === 'warning' &&
      line.fouls.total >= match.rules.warnAt &&
      (previous?.fouls.total ?? 0) < match.rules.warnAt
    ) {
      alerts.push({ kind: 'foul_trouble', playerId: line.playerId, fouls: line.fouls.total });
    }
  }

  for (const team of ['us', 'them'] as const) {
    if (after.inPenalty[team] && !before.inPenalty[team] && after.period === before.period) {
      alerts.push({ kind: 'team_penalty', team });
    }
  }

  if (newest.event.type === 'shot') {
    const shot = newest.payload as ShotLike;
    const count = missedStreak(after, shot.playerId);
    if (!shot.made && count === settings.missedStreak) {
      alerts.push({ kind: 'missed_streak', playerId: shot.playerId, count });
    }
  }

  const run = opponentRun(after);
  if (run >= settings.opponentRun && opponentRun(before) < settings.opponentRun) {
    alerts.push({ kind: 'opponent_run', points: run });
  }

  if (after.timeouts.us.last && !before.timeouts.us.last && newest.event.type === 'timeout') {
    alerts.push({ kind: 'last_timeout', team: 'us' });
  }
  return alerts;
}
