import type { PlayPoint } from './schema';

/**
 * Key spots of the half court (basket at y = 1.575). Used for snapping in the editor,
 * to describe positions in words for the agent, and to place players in draft_play.
 */
export const SPOTS = {
  left_corner: { x: -6.9, y: 0.9 },
  right_corner: { x: 6.9, y: 0.9 },
  left_short_corner: { x: -4.1, y: 1.0 },
  right_short_corner: { x: 4.1, y: 1.0 },
  left_block: { x: -2.7, y: 2.3 },
  right_block: { x: 2.7, y: 2.3 },
  rim: { x: 0, y: 2.0 },
  left_elbow: { x: -2.45, y: 5.8 },
  right_elbow: { x: 2.45, y: 5.8 },
  high_post: { x: 0, y: 5.4 },
  left_wing: { x: -6.0, y: 5.6 },
  right_wing: { x: 6.0, y: 5.6 },
  left_slot: { x: -3.3, y: 8.1 },
  right_slot: { x: 3.3, y: 8.1 },
  top: { x: 0, y: 8.9 },
  half_court: { x: 0, y: 13.2 },
  left_sideline_high: { x: -6.8, y: 11.5 },
  right_sideline_high: { x: 6.8, y: 11.5 },
} as const satisfies Record<string, PlayPoint>;

export type SpotName = keyof typeof SPOTS;
export const SPOT_NAMES = Object.keys(SPOTS) as SpotName[];

/** Distance under which a dropped player sticks to a key spot (magnet). */
export const SNAP_DISTANCE = 0.9;

const dist = (a: PlayPoint, b: PlayPoint) => Math.hypot(a.x - b.x, a.y - b.y);

/** On a full court, spots near the far basket are the mirror of the near ones. */
function spotsFor(court: 'half' | 'full'): PlayPoint[] {
  const near = Object.values(SPOTS) as PlayPoint[];
  return court === 'half' ? near : [...near, ...near.map((p) => ({ x: -p.x, y: 28 - p.y }))];
}

export function snapToSpot(point: PlayPoint, court: 'half' | 'full' = 'half'): PlayPoint {
  let best: PlayPoint | null = null;
  for (const spot of spotsFor(court)) {
    if (dist(point, spot) <= SNAP_DISTANCE && (!best || dist(point, spot) < dist(point, best))) {
      best = spot;
    }
  }
  return best ? { ...best } : point;
}

/** Nearest named spot, in words for the agent ("left_wing"), with "near" when not on it. */
export function describeSpot(point: PlayPoint): string {
  const mirrored = point.y > 14 ? { x: -point.x, y: 28 - point.y } : point;
  let best: SpotName = 'top';
  for (const name of SPOT_NAMES) {
    if (dist(mirrored, SPOTS[name]) < dist(mirrored, SPOTS[best])) best = name;
  }
  const exact = dist(mirrored, SPOTS[best]) <= SNAP_DISTANCE;
  const side = point.y > 14 ? ' (backcourt)' : '';
  return `${exact ? '' : 'near '}${best}${side}`;
}
