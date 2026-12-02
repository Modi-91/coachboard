import {
  isOffense,
  PLAY_SCHEMA_VERSION,
  type Arrow,
  type ArrowKind,
  type Ball,
  type Play,
  type PlayPoint,
  type PlayStep,
  type PlayerToken,
  type TokenId,
} from './schema';

const dist = (a: PlayPoint, b: PlayPoint) => Math.hypot(a.x - b.x, a.y - b.y);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Where the ball is drawn: next to its holder, or on the floor. */
export const BALL_OFFSET = { x: 0.42, y: -0.42 };

export function ballPosition(ball: Ball, players: readonly PlayerToken[]): PlayPoint {
  const holder = ball.holder ? players.find((p) => p.id === ball.holder) : undefined;
  return holder
    ? { x: holder.x + BALL_OFFSET.x, y: holder.y + BALL_OFFSET.y }
    : { x: ball.x, y: ball.y };
}

/** A pass reaches the offensive player nearest to where the arrow ends (within 2.5 m). */
const PASS_REACH = 2.5;

/**
 * The next step of a play: every move, dribble and screen arrow is applied (the player
 * ends where the arrow ends), then passes give the ball to the nearest receiver.
 * This is what the editor's "Next step" button and the animation build on.
 */
export function applyArrows(step: PlayStep, nextId: string): PlayStep {
  const players = step.players.map((token) => {
    const moves = step.arrows.filter((a) => a.from === token.id && a.kind !== 'pass');
    const last = moves.at(-1);
    return last ? { ...token, x: last.to.x, y: last.to.y } : { ...token };
  });
  let ball = step.ball ? { ...step.ball } : null;
  if (ball) {
    const pass = step.arrows.filter((a) => a.kind === 'pass' && a.from === ball!.holder).at(-1);
    if (pass) {
      const receiver = players
        .filter((p) => isOffense(p.id) && p.id !== pass.from)
        .sort((a, b) => dist(a, pass.to) - dist(b, pass.to))[0];
      ball =
        receiver && dist(receiver, pass.to) <= PASS_REACH
          ? { x: receiver.x, y: receiver.y, holder: receiver.id }
          : { x: pass.to.x, y: pass.to.y, holder: null };
    } else if (ball.holder) {
      const holder = players.find((p) => p.id === ball!.holder);
      if (holder) ball = { ...ball, x: holder.x, y: holder.y };
    }
  }
  return { id: nextId, note: '', players, ball, arrows: [] };
}

export interface Frame {
  players: PlayerToken[];
  ball: PlayPoint | null;
  /** Arrows being played (those of the step the animation leaves). */
  arrows: Arrow[];
  /** 0..1: how far the arrows have been played. */
  progress: number;
}

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

/**
 * Animation frame at `position` (0 = first step, 1.5 = halfway between steps 2 and 3).
 * Players glide from one step to the next; the ball travels from its holder to the new one.
 */
export function frameAt(steps: readonly PlayStep[], position: number): Frame {
  const last = steps.length - 1;
  const clamped = Math.min(Math.max(position, 0), last);
  const index = Math.min(Math.floor(clamped), Math.max(last - 1, 0));
  const from = steps[index]!;
  const to = steps[Math.min(index + 1, last)]!;
  const t = last === 0 ? 0 : ease(clamped - index);
  const players = from.players.map((token) => {
    const target = to.players.find((p) => p.id === token.id) ?? token;
    return { id: token.id, x: lerp(token.x, target.x, t), y: lerp(token.y, target.y, t) };
  });
  for (const token of to.players) {
    if (!players.some((p) => p.id === token.id) && t > 0.5) players.push({ ...token });
  }
  let ball: PlayPoint | null = null;
  if (from.ball && to.ball) {
    const a = ballPosition(from.ball, from.players);
    const b = ballPosition(to.ball, to.players);
    ball = { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) };
  } else if (from.ball) {
    ball = ballPosition(from.ball, from.players);
  }
  return { players, ball, arrows: from === to ? [] : from.arrows, progress: t };
}

// ---------------------------------------------------------------- arrow drawing (pure geometry)

export interface ArrowGeometry {
  /** Polyline, flattened [x1, y1, x2, y2, ...]. */
  points: number[];
  dashed: boolean;
  head: 'arrow' | 'bar';
  /** For "bar" heads: the T bar segment. */
  bar?: number[];
}

/** Arrows start a little away from the player's centre so they do not hide the number. */
const START_GAP = 0.45;

export function arrowGeometry(kind: ArrowKind, start: PlayPoint, end: PlayPoint): ArrowGeometry {
  const length = dist(start, end);
  if (length < 0.01)
    return { points: [start.x, start.y, end.x, end.y], dashed: false, head: 'arrow' };
  const ux = (end.x - start.x) / length;
  const uy = (end.y - start.y) / length;
  const gap = Math.min(START_GAP, length / 3);
  const sx = start.x + ux * gap;
  const sy = start.y + uy * gap;
  if (kind === 'dribble') {
    // Zigzag along the line, straight for the last part so the head is readable.
    const usable = length - gap - 0.6;
    const waves = Math.max(2, Math.round(usable / 0.45));
    const points = [sx, sy];
    for (let i = 1; i <= waves; i += 1) {
      const along = gap + (usable * i) / waves;
      const side = (i % 2 === 0 ? -1 : 1) * 0.22;
      points.push(start.x + ux * along - uy * side, start.y + uy * along + ux * side);
    }
    points.push(end.x, end.y);
    return { points, dashed: false, head: 'arrow' };
  }
  if (kind === 'screen') {
    const half = 0.45;
    return {
      points: [sx, sy, end.x, end.y],
      dashed: false,
      head: 'bar',
      bar: [end.x - uy * half, end.y + ux * half, end.x + uy * half, end.y - ux * half],
    };
  }
  return { points: [sx, sy, end.x, end.y], dashed: kind === 'pass', head: 'arrow' };
}

// ---------------------------------------------------------------- whole plays

/** Five-out spacing: a neutral start for a new play. */
export const FIVE_OUT: Record<'o1' | 'o2' | 'o3' | 'o4' | 'o5', PlayPoint> = {
  o1: { x: 0, y: 8.9 },
  o2: { x: 6.0, y: 5.6 },
  o3: { x: -6.0, y: 5.6 },
  o4: { x: 6.9, y: 0.9 },
  o5: { x: -6.9, y: 0.9 },
};

export function emptyStep(id: string): PlayStep {
  return {
    id,
    note: '',
    players: (Object.keys(FIVE_OUT) as (keyof typeof FIVE_OUT)[]).map((key) => ({
      id: key,
      ...FIVE_OUT[key],
    })),
    ball: { ...FIVE_OUT.o1, holder: 'o1' },
    arrows: [],
  };
}

export function newPlay(input: {
  id: string;
  name: string;
  now: string;
  steps?: PlayStep[];
  category?: Play['category'];
  source?: Play['source'];
}): Play {
  return {
    schema_version: PLAY_SCHEMA_VERSION,
    id: input.id,
    name: input.name,
    category: input.category ?? 'half_court_offense',
    tags: [],
    description: '',
    instructions: '',
    court: 'half',
    steps: input.steps ?? [emptyStep('s1')],
    source: input.source ?? 'coach',
    created_at: input.now,
    updated_at: input.now,
  };
}

export function duplicatePlay(play: Play, id: string, name: string, now: string): Play {
  return {
    ...structuredClone(play),
    id,
    name,
    source: 'coach',
    created_at: now,
    updated_at: now,
  };
}

/** Defenders placed between each attacker and the basket (toggle "defense" in the editor). */
export function defendersFor(players: readonly PlayerToken[]): PlayerToken[] {
  return players
    .filter((p) => isOffense(p.id))
    .map((p) => {
      const basket = { x: 0, y: 1.575 };
      const d = dist(p, basket) || 1;
      const k = Math.min(1.1, d * 0.3) / d;
      return {
        id: `d${p.id.slice(1)}` as TokenId,
        x: p.x + (basket.x - p.x) * k,
        y: p.y + (basket.y - p.y) * k,
      };
    });
}

let counter = 0;
/** Short ids for steps and arrows (unique within a play, not globally). */
export function shortId(prefix: string): string {
  counter = (counter + 1) % 1_000_000;
  return `${prefix}${Date.now().toString(36)}${counter.toString(36)}`;
}
