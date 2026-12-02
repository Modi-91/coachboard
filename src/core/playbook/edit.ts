import { applyArrows, defendersFor, shortId } from './ops';
import {
  isOffense,
  type ArrowKind,
  type Play,
  type PlayPoint,
  type PlayStep,
  type TokenId,
} from './schema';
import { snapToSpot } from './spots';

/**
 * Editor operations: pure functions from a play to the next play. The editor keeps them in
 * its undo history; none of them mutates its input.
 */

const dist = (a: PlayPoint, b: PlayPoint) => Math.hypot(a.x - b.x, a.y - b.y);

/** Keeps a point inside the area the schema accepts (court plus a little run-off). */
export function clampPoint(point: PlayPoint, court: Play['court']): PlayPoint {
  const round = (v: number) => Math.round(v * 100) / 100;
  return {
    x: round(Math.min(8.5, Math.max(-8.5, point.x))),
    y: round(Math.min(court === 'full' ? 29 : 15, Math.max(-1, point.y))),
  };
}

function withStep(play: Play, index: number, update: (step: PlayStep) => PlayStep): Play {
  return { ...play, steps: play.steps.map((step, i) => (i === index ? update(step) : step)) };
}

export function placePoint(point: PlayPoint, play: Play, snap: boolean): PlayPoint {
  const clamped = clampPoint(point, play.court);
  return snap ? snapToSpot(clamped, play.court) : clamped;
}

export function moveToken(
  play: Play,
  index: number,
  id: TokenId,
  point: PlayPoint,
  snap: boolean,
): Play {
  const to = placePoint(point, play, snap);
  return withStep(play, index, (step) => ({
    ...step,
    players: step.players.map((p) => (p.id === id ? { ...p, ...to } : p)),
    ball: step.ball && step.ball.holder === id ? { ...step.ball, x: to.x, y: to.y } : step.ball,
  }));
}

/** Dropping the ball on (or near) an attacker gives it to them; elsewhere it is loose. */
export function moveBall(play: Play, index: number, point: PlayPoint): Play {
  const to = clampPoint(point, play.court);
  return withStep(play, index, (step) => {
    const holder = step.players
      .filter((p) => isOffense(p.id))
      .sort((a, b) => dist(a, to) - dist(b, to))[0];
    return {
      ...step,
      ball:
        holder && dist(holder, to) <= 1
          ? { x: holder.x, y: holder.y, holder: holder.id }
          : { ...to, holder: null },
    };
  });
}

/**
 * Adds an arrow. A player has at most one displacement (cut, dribble or screen) and one
 * pass per step: drawing a new one replaces the previous one.
 */
export function addArrow(
  play: Play,
  index: number,
  from: TokenId,
  kind: ArrowKind,
  point: PlayPoint,
  snap: boolean,
): Play {
  const to = placePoint(point, play, snap);
  return withStep(play, index, (step) => ({
    ...step,
    arrows: [
      ...step.arrows.filter((a) => a.from !== from || (kind === 'pass') !== (a.kind === 'pass')),
      { id: shortId('a'), kind, from, to },
    ],
  }));
}

export function removeArrow(play: Play, index: number, arrowId: string): Play {
  return withStep(play, index, (step) => ({
    ...step,
    arrows: step.arrows.filter((a) => a.id !== arrowId),
  }));
}

export function hasDefense(step: PlayStep): boolean {
  return step.players.some((p) => !isOffense(p.id));
}

/** Adds defenders between each attacker and the basket, or removes them (and their arrows). */
export function toggleDefense(play: Play, index: number): Play {
  return withStep(play, index, (step) =>
    hasDefense(step)
      ? {
          ...step,
          players: step.players.filter((p) => isOffense(p.id)),
          arrows: step.arrows.filter((a) => isOffense(a.from)),
        }
      : { ...step, players: [...step.players, ...defendersFor(step.players)] },
  );
}

/** Inserts, after `index`, the step that results from playing its arrows. */
export function insertNextStep(play: Play, index: number): Play {
  const base = play.steps[index]!;
  const next = applyArrows(base, shortId('s'));
  return {
    ...play,
    steps: [...play.steps.slice(0, index + 1), next, ...play.steps.slice(index + 1)],
  };
}

export function removeStep(play: Play, index: number): Play {
  if (play.steps.length <= 1) return play;
  return { ...play, steps: play.steps.filter((_, i) => i !== index) };
}

export function setStepNote(play: Play, index: number, note: string): Play {
  return withStep(play, index, (step) => ({ ...step, note }));
}
