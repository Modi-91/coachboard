import { DomainError, isDomainError, type ErrorCode } from '../errors';
import {
  benchTechnicalCommand,
  foulCommand,
  freeThrowCommand,
  opponentFoulCommand,
  opponentScoreCommand,
  shotCommand,
  substitutionCommand,
  timeoutCommand,
  undoLastCommand,
} from '../match/commands';
import type { MatchState } from '../match/replay';
import type { Match, NewMatchEvent } from '../schemas/match';
import { ZONE_LABEL_POINTS } from '../stats/zones';
import type { MatchAction } from './actions';

/**
 * Turns understood actions into the events the coach will confirm, using the same
 * commands as the buttons: every rule (fouled-out player, no timeout left, substitution
 * from the bench) applies, with the same error codes. Nothing is written here.
 */

export type PlannedAction =
  | { action: MatchAction; status: 'ready'; event: NewMatchEvent }
  /** The sentence does not say whether the shot was worth 2 or 3 points. */
  | { action: MatchAction; status: 'incomplete'; missing: 'value' }
  | {
      action: MatchAction;
      status: 'error';
      code: ErrorCode;
      details?: Record<string, unknown> | undefined;
    };

export interface PlanContext {
  match: Pick<Match, 'players' | 'format'>;
  state: MatchState;
}

/** The player of this game wearing that number ("7" and "07" are the same, "0" and "00" are not). */
export function playerIdForJersey(
  match: Pick<Match, 'players'>,
  jersey: string,
): string | undefined {
  const exact = match.players.find((p) => p.jersey === jersey);
  if (exact) return exact.playerId;
  if (jersey === '0' || jersey === '00') return undefined;
  return match.players.find((p) => p.jersey !== '00' && Number(p.jersey) === Number(jersey))
    ?.playerId;
}

function playerId(ctx: PlanContext, jersey: string): string {
  const id = playerIdForJersey(ctx.match, jersey);
  if (!id) throw new DomainError('PLAYER_NOT_IN_MATCH', { jersey });
  return id;
}

function toEvent(ctx: PlanContext, action: MatchAction): NewMatchEvent | 'value' {
  switch (action.type) {
    case 'shot': {
      const id = playerId(ctx, action.jersey);
      if (!action.value) return 'value';
      // A zone said aloud places the shot at the zone's middle, marked approximate;
      // otherwise the shot has no position, as in quick entry.
      return shotCommand(ctx, {
        playerId: id,
        point: action.zone ? ZONE_LABEL_POINTS[action.zone] : undefined,
        made: action.made,
        value: action.value,
        approximate: action.zone !== undefined,
      });
    }
    case 'free_throw':
      return freeThrowCommand(ctx, {
        playerId: playerId(ctx, action.jersey),
        attempted: action.attempted,
        made: action.made,
      });
    case 'foul':
      return foulCommand(ctx, { playerId: playerId(ctx, action.jersey), kind: action.kind });
    case 'bench_technical':
      return benchTechnicalCommand(ctx, action.target);
    case 'opponent_score':
      return opponentScoreCommand(ctx, action.points);
    case 'opponent_foul':
      return opponentFoulCommand(ctx);
    case 'substitution':
      if (action.in.length === 0 || action.in.length !== action.out.length) {
        throw new DomainError('INVALID_SUBSTITUTION');
      }
      return substitutionCommand(ctx, {
        remaining: action.remaining ?? ctx.state.clock,
        inIds: action.in.map((j) => playerId(ctx, j)),
        outIds: action.out.map((j) => playerId(ctx, j)),
      });
    case 'timeout':
      return timeoutCommand(ctx, action.team);
    case 'undo':
      return undoLastCommand(ctx);
  }
}

/**
 * Plans each action against the current state. Actions of one sentence are checked
 * against the same state: the coach confirms them together, then they are recorded in order.
 */
export function planActions(actions: readonly MatchAction[], ctx: PlanContext): PlannedAction[] {
  return actions.map((action) => {
    try {
      const result = toEvent(ctx, action);
      if (result === 'value') return { action, status: 'incomplete', missing: 'value' };
      return { action, status: 'ready', event: result };
    } catch (error) {
      if (isDomainError(error)) {
        return { action, status: 'error', code: error.code, details: error.details };
      }
      throw error;
    }
  });
}
