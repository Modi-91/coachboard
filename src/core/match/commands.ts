import { DomainError } from '../errors';
import { clampToHalfCourt, shotValueAt, type CourtPoint } from '../court/geometry';
import {
  ON_COURT,
  type FoulKind,
  type Match,
  type MatchEvent,
  type NewMatchEvent,
} from '../schemas/match';
import { AMENDABLE, type MatchState, type PlayerLine } from './replay';

/**
 * Commands turn a coach's action into a new event, after checking it against the
 * current state. They never mutate anything: the caller appends the returned event.
 */

type Ctx = { match: Pick<Match, 'players' | 'format'>; state: MatchState };

function assertLive({ state }: Ctx): void {
  if (state.ended) throw new DomainError('MATCH_ENDED');
}

function activePlayer({ state }: Ctx, playerId: string): PlayerLine {
  const line = state.players.find((player) => player.playerId === playerId);
  if (!line) throw new DomainError('PLAYER_NOT_IN_MATCH', { playerId });
  if (line.status === 'fouled_out') throw new DomainError('PLAYER_FOULED_OUT', { playerId });
  return line;
}

/**
 * A field goal. With a point, the value is deduced from it (and may be corrected); without
 * one (quick entry), the value must be given and the shot stays off the shot chart.
 */
export function shotCommand(
  ctx: Ctx,
  input: {
    playerId: string;
    point?: CourtPoint | undefined;
    made: boolean;
    value?: 2 | 3;
    approximate?: boolean;
  },
): NewMatchEvent {
  assertLive(ctx);
  activePlayer(ctx, input.playerId);
  if (!input.point) {
    if (!input.value) throw new DomainError('VALIDATION_FAILED', { field: 'value' });
    return {
      type: 'shot',
      period: ctx.state.period,
      payload: {
        playerId: input.playerId,
        made: input.made,
        value: input.value,
        valueOverridden: false,
      },
    };
  }
  const { x, y } = clampToHalfCourt(input.point);
  const deduced = shotValueAt({ x, y });
  const value = input.value ?? deduced;
  return {
    type: 'shot',
    period: ctx.state.period,
    payload: {
      playerId: input.playerId,
      x,
      y,
      ...(input.approximate ? { approximate: true } : {}),
      made: input.made,
      value,
      valueOverridden: value !== deduced,
    },
  };
}

export function freeThrowCommand(
  ctx: Ctx,
  input: { playerId: string; attempted: number; made: number },
): NewMatchEvent {
  assertLive(ctx);
  activePlayer(ctx, input.playerId);
  const attempted = Math.max(1, Math.min(3, Math.trunc(input.attempted)));
  const made = Math.max(0, Math.min(attempted, Math.trunc(input.made)));
  return {
    type: 'free_throw',
    period: ctx.state.period,
    payload: { playerId: input.playerId, attempted, made },
  };
}

export function foulCommand(ctx: Ctx, input: { playerId: string; kind: FoulKind }): NewMatchEvent {
  assertLive(ctx);
  activePlayer(ctx, input.playerId);
  return { type: 'foul', period: ctx.state.period, payload: input };
}

export function benchTechnicalCommand(ctx: Ctx, target: 'coach' | 'bench'): NewMatchEvent {
  assertLive(ctx);
  return { type: 'bench_technical', period: ctx.state.period, payload: { target } };
}

export function opponentScoreCommand(ctx: Ctx, points: 1 | 2 | 3): NewMatchEvent {
  assertLive(ctx);
  return { type: 'opponent_score', period: ctx.state.period, payload: { points } };
}

export function opponentFoulCommand(ctx: Ctx): NewMatchEvent {
  assertLive(ctx);
  return { type: 'opponent_foul', period: ctx.state.period, payload: {} };
}

/** A timeout for either team, refused once the half's (or overtime's) quota is used. */
export function timeoutCommand(ctx: Ctx, team: 'us' | 'them'): NewMatchEvent {
  assertLive(ctx);
  if (ctx.state.timeouts[team].remaining <= 0) throw new DomainError('NO_TIMEOUTS_LEFT', { team });
  return { type: 'timeout', period: ctx.state.period, payload: { team } };
}

/** Players needed on court: 5, or the whole roster of the game when it has fewer. */
export function lineupSize(match: Pick<Match, 'players'>): number {
  return Math.min(ON_COURT, match.players.length);
}

/**
 * Sets the players on court (the starting five, or a new five at a period break).
 * Needs exactly `lineupSize` different players of this game, none of them fouled out.
 */
export function lineupCommand(ctx: Ctx, playerIds: readonly string[]): NewMatchEvent {
  assertLive(ctx);
  const ids = [...new Set(playerIds)];
  if (ids.length !== playerIds.length || ids.length !== lineupSize(ctx.match)) {
    throw new DomainError('INVALID_LINEUP', { count: ids.length });
  }
  ids.forEach((id) => activePlayer(ctx, id));
  return { type: 'lineup', period: ctx.state.period, payload: { playerIds: ids } };
}

/**
 * A substitution: the time remaining (typed by the coach), the players coming in, then
 * those going out. Needs a five on court, as many in as out, players going out who are
 * on court, players coming in who are on the bench and not fouled out, and a time no
 * later than the last one known in the period (the clock only runs down).
 */
export function substitutionCommand(
  ctx: Ctx,
  input: { remaining: number; inIds: readonly string[]; outIds: readonly string[] },
): NewMatchEvent {
  assertLive(ctx);
  const court = ctx.state.onCourt;
  if (!court) throw new DomainError('INVALID_LINEUP', { count: 0 });
  const inIds = [...new Set(input.inIds)];
  const outIds = [...new Set(input.outIds)];
  if (
    inIds.length === 0 ||
    inIds.length !== outIds.length ||
    inIds.length !== input.inIds.length ||
    outIds.length !== input.outIds.length ||
    outIds.some((id) => !court.includes(id)) ||
    inIds.some((id) => court.includes(id))
  ) {
    throw new DomainError('INVALID_SUBSTITUTION');
  }
  inIds.forEach((id) => activePlayer(ctx, id));
  const remaining = Math.trunc(input.remaining);
  if (!Number.isFinite(remaining) || remaining < 0 || remaining > ctx.state.clock) {
    throw new DomainError('INVALID_REMAINING_TIME', { max: ctx.state.clock });
  }
  return {
    type: 'substitution',
    period: ctx.state.period,
    payload: { remaining, inIds, outIds },
  };
}

/** "−1" on a score. Refused when the score is already 0. */
export function minusOnePointCommand(ctx: Ctx, team: 'us' | 'them'): NewMatchEvent {
  assertLive(ctx);
  if (ctx.state.score[team] <= 0) throw new DomainError('NOTHING_TO_CORRECT');
  return { type: 'score_adjustment', period: ctx.state.period, payload: { team, delta: -1 } };
}

/** "−1" on the opponent's team fouls of the current period. */
export function minusOneOpponentFoulCommand(ctx: Ctx): NewMatchEvent {
  assertLive(ctx);
  if (ctx.state.teamFouls.them <= 0) throw new DomainError('NOTHING_TO_CORRECT');
  return { type: 'foul_adjustment', period: ctx.state.period, payload: { team: 'them' } };
}

/** Players who can be picked for a "−1 foul": only those with at least one foul. */
export function playersWithFouls(state: MatchState): PlayerLine[] {
  return state.players.filter((player) => player.foulIds.length > 0);
}

/** "−1" on one of our players: removes their most recent foul. */
export function minusOnePlayerFoulCommand(ctx: Ctx, playerId: string): NewMatchEvent {
  assertLive(ctx);
  const line = ctx.state.players.find((player) => player.playerId === playerId);
  if (!line) throw new DomainError('PLAYER_NOT_IN_MATCH', { playerId });
  const targetId = line.foulIds.at(-1);
  if (!targetId) throw new DomainError('NOTHING_TO_CORRECT');
  return {
    type: 'foul_adjustment',
    period: ctx.state.period,
    payload: { team: 'us', playerId, targetId },
  };
}

export function advancePeriodCommand(ctx: Ctx): NewMatchEvent {
  assertLive(ctx);
  if (!ctx.state.nextPeriod) throw new DomainError('CANNOT_ADVANCE_PERIOD');
  return {
    type: 'period_advance',
    period: ctx.state.period,
    payload: { to: ctx.state.period + 1 },
  };
}

export function endMatchCommand(ctx: Ctx): NewMatchEvent {
  assertLive(ctx);
  return { type: 'match_end', period: ctx.state.period, payload: {} };
}

/** "Undo last action": cancels the most recent effective event. */
export function undoLastCommand(ctx: Ctx): NewMatchEvent {
  const targetId = ctx.state.lastUndoableId;
  if (!targetId) throw new DomainError('NOTHING_TO_UNDO');
  return { type: 'void', period: ctx.state.period, payload: { targetId } };
}

/**
 * Cancels any event from the history, or restores a cancelled one by cancelling the
 * void that hid it. Nothing is ever deleted.
 */
export function toggleVoidCommand(ctx: Ctx, targetId: string): NewMatchEvent {
  const item = ctx.state.history.find((entry) => entry.event.id === targetId);
  if (!item) throw new DomainError('EVENT_NOT_FOUND', { targetId });
  if (!item.voided) return { type: 'void', period: ctx.state.period, payload: { targetId } };
  // Restore: cancel the effective correction that hides it.
  const hider = ctx.state.history.find(
    (entry) =>
      !entry.voided &&
      ((entry.event.type === 'void' && entry.event.payload.targetId === targetId) ||
        (entry.event.type === 'foul_adjustment' &&
          entry.event.payload.team === 'us' &&
          entry.event.payload.targetId === targetId)),
  );
  if (!hider) throw new DomainError('NOTHING_TO_CORRECT');
  return { type: 'void', period: ctx.state.period, payload: { targetId: hider.event.id } };
}

type AmendPatch = Extract<MatchEvent, { type: 'amend' }>['payload']['patch'];

/** Corrects a shot, free throw, foul or timeout from the history. */
export function amendCommand(ctx: Ctx, targetId: string, patch: AmendPatch): NewMatchEvent {
  const item = ctx.state.history.find((entry) => entry.event.id === targetId);
  if (!item || !AMENDABLE.includes(item.event.type)) {
    throw new DomainError('EVENT_NOT_FOUND', { targetId });
  }
  if (patch.playerId && !ctx.state.players.some((player) => player.playerId === patch.playerId)) {
    throw new DomainError('PLAYER_NOT_IN_MATCH', { playerId: patch.playerId });
  }
  const next = { ...patch };
  if (item.event.type === 'shot' && (next.x !== undefined || next.y !== undefined)) {
    const current = item.payload as {
      x?: number;
      y?: number;
      approximate?: boolean;
      valueOverridden: boolean;
    };
    const x = next.x ?? current.x;
    const y = next.y ?? current.y;
    if (x === undefined || y === undefined) {
      throw new DomainError('VALIDATION_FAILED', { field: 'position' });
    }
    next.x = x;
    next.y = y;
    // A shot placed later (it had no position, or only an approximate one) keeps its value:
    // the coach said it, the tap only says where.
    const placedLater = current.x === undefined || current.approximate === true;
    if (current.approximate) next.approximate = false;
    if (next.value === undefined && !current.valueOverridden && !placedLater) {
      next.value = shotValueAt({ x, y });
    }
  }
  return { type: 'amend', period: ctx.state.period, payload: { targetId, patch: next } };
}
