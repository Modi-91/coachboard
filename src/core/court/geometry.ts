/**
 * FIBA court geometry, in metres.
 *
 * Half-court coordinate system shared by shots, shot charts and the playbook:
 * - origin at the middle of the baseline,
 * - x from -7.5 (left sideline) to +7.5 (right sideline), seen from the bench facing the basket,
 * - y from 0 (baseline) to 14 (half-court line).
 */
export const COURT = {
  length: 28,
  width: 15,
  halfLength: 14,
  basketY: 1.575, // centre of the ring from the inner edge of the baseline
  ringRadius: 0.225,
  backboardY: 1.2,
  backboardWidth: 1.8,
  laneWidth: 4.9,
  freeThrowLineY: 5.8,
  freeThrowCircleRadius: 1.8,
  restrictedAreaRadius: 1.25,
  threePointRadius: 6.75,
  threePointCornerX: 6.6, // straight lines 0.90 m inside the sidelines
  centreCircleRadius: 1.8,
} as const;

/** y at which the straight corner lines meet the 6.75 m arc (≈ 2.99 m). */
export const CORNER_THREE_MAX_Y =
  COURT.basketY + Math.sqrt(COURT.threePointRadius ** 2 - COURT.threePointCornerX ** 2);

export interface CourtPoint {
  x: number;
  y: number;
}

export function distanceToBasket({ x, y }: CourtPoint): number {
  return Math.hypot(x, y - COURT.basketY);
}

export function isOnHalfCourt({ x, y }: CourtPoint): boolean {
  return Math.abs(x) <= COURT.width / 2 && y >= 0 && y <= COURT.halfLength;
}

/**
 * True when a shot taken from this point is worth 3 points.
 * The line itself belongs to the 2-point area (FIBA rule), hence the strict comparisons.
 * - Corners (y up to where the straight line meets the arc): beyond 6.60 m from the axis.
 * - Elsewhere: beyond 6.75 m from the centre of the basket.
 */
export function isThreePointShot(point: CourtPoint): boolean {
  if (point.y <= CORNER_THREE_MAX_Y) return Math.abs(point.x) > COURT.threePointCornerX;
  return distanceToBasket(point) > COURT.threePointRadius;
}

export function shotValueAt(point: CourtPoint): 2 | 3 {
  return isThreePointShot(point) ? 3 : 2;
}

/** Clamps a point to the half court (taps slightly outside the lines still count). */
export function clampToHalfCourt({ x, y }: CourtPoint): CourtPoint {
  const half = COURT.width / 2;
  return { x: Math.min(half, Math.max(-half, x)), y: Math.min(COURT.halfLength, Math.max(0, y)) };
}
