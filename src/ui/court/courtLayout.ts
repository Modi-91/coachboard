import { COURT, type CourtPoint } from '@/core/court/geometry';

/** Metres of floor drawn around the lines of the half court. */
export const COURT_PADDING = 0.35;

/** Pixel position of a court point inside a HalfCourt of this width (for HTML overlays). */
export function courtToPixels({ x, y }: CourtPoint, width: number): { left: number; top: number } {
  const scale = width / (COURT.width + COURT_PADDING * 2);
  return {
    left: (x + COURT.width / 2 + COURT_PADDING) * scale,
    top: (y + COURT_PADDING) * scale,
  };
}
