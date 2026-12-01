import { COURT, CORNER_THREE_MAX_Y, type CourtPoint } from '../court/geometry';

/**
 * Shot-chart zones. Twos are split by the painted area; threes by where they are
 * taken from: the corners (straight part of the line), the wings and the top (axis).
 */
export const SHOT_ZONES = [
  'paint',
  'midrange',
  'corner3_left',
  'corner3_right',
  'wing3_left',
  'wing3_right',
  'top3',
] as const;
export type ShotZone = (typeof SHOT_ZONES)[number];

/** Half-width of the "top of the key" three-point zone: the lane, extended. */
export const TOP_THREE_HALF_WIDTH = COURT.laneWidth / 2;

/**
 * Zone of a shot. The recorded value decides two vs three (it may have been corrected
 * by the coach), and the position decides where on that side of the line it falls.
 */
export function shotZone({ x, y }: CourtPoint, value: 2 | 3): ShotZone {
  const left = x < 0;
  if (value === 2) {
    const inPaint = Math.abs(x) <= COURT.laneWidth / 2 && y <= COURT.freeThrowLineY;
    return inPaint ? 'paint' : 'midrange';
  }
  if (y <= CORNER_THREE_MAX_Y) return left ? 'corner3_left' : 'corner3_right';
  if (Math.abs(x) <= TOP_THREE_HALF_WIDTH) return 'top3';
  return left ? 'wing3_left' : 'wing3_right';
}

/** Where each zone's figure is displayed on the court (metres, same system as shots). */
export const ZONE_LABEL_POINTS: Record<ShotZone, CourtPoint> = {
  paint: { x: 0, y: 3.4 },
  midrange: { x: 0, y: 7.1 },
  corner3_left: { x: -7.05, y: 1.4 },
  corner3_right: { x: 7.05, y: 1.4 },
  wing3_left: { x: -5.6, y: 9.2 },
  wing3_right: { x: 5.6, y: 9.2 },
  top3: { x: 0, y: 10.6 },
};
