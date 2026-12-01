import { describe, expect, it } from 'vitest';
import {
  CORNER_THREE_MAX_Y,
  COURT,
  clampToHalfCourt,
  distanceToBasket,
  isThreePointShot,
  shotValueAt,
} from './geometry';

describe('FIBA three-point line', () => {
  it('meets the arc at about 2.99 m from the baseline', () => {
    expect(CORNER_THREE_MAX_Y).toBeCloseTo(2.99, 2);
  });

  it('values shots under the basket and at the free-throw line as 2 points', () => {
    expect(shotValueAt({ x: 0, y: 1.575 })).toBe(2);
    expect(shotValueAt({ x: 0, y: COURT.freeThrowLineY })).toBe(2);
  });

  it('uses 6.75 m at the top of the arc', () => {
    expect(shotValueAt({ x: 0, y: 1.575 + 6.74 })).toBe(2);
    expect(shotValueAt({ x: 0, y: 1.575 + 6.75 })).toBe(2); // on the line: 2 points
    expect(shotValueAt({ x: 0, y: 1.575 + 6.76 })).toBe(3);
  });

  it('uses 6.75 m on the wings', () => {
    const angle = Math.PI / 4;
    const at = (r: number) => ({ x: r * Math.cos(angle), y: COURT.basketY + r * Math.sin(angle) });
    expect(distanceToBasket(at(6.7))).toBeCloseTo(6.7);
    expect(shotValueAt(at(6.7))).toBe(2);
    expect(shotValueAt(at(6.8))).toBe(3);
  });

  it('uses 6.60 m in the corners (straight portion), on both sides', () => {
    for (const side of [-1, 1]) {
      expect(shotValueAt({ x: side * 6.55, y: 0.5 })).toBe(2);
      expect(shotValueAt({ x: side * 6.6, y: 0.5 })).toBe(2); // on the line
      expect(shotValueAt({ x: side * 6.65, y: 0.5 })).toBe(3);
      // 6.65 m from the axis is a corner three but is closer than 6.75 m to the basket
      expect(distanceToBasket({ x: side * 6.65, y: 1.575 })).toBeLessThan(6.75);
      expect(isThreePointShot({ x: side * 6.65, y: 1.575 })).toBe(true);
      expect(shotValueAt({ x: side * 7.4, y: 0.1 })).toBe(3);
    }
  });

  it('switches from the straight line to the arc where they meet', () => {
    expect(shotValueAt({ x: 6.62, y: CORNER_THREE_MAX_Y - 0.01 })).toBe(3);
    // Just above the junction, 6.62 m from the axis is inside the arc
    expect(shotValueAt({ x: 6.5, y: CORNER_THREE_MAX_Y + 0.05 })).toBe(2);
  });

  it('clamps taps outside the half court', () => {
    expect(clampToHalfCourt({ x: 9, y: -1 })).toEqual({ x: 7.5, y: 0 });
    expect(clampToHalfCourt({ x: -9, y: 20 })).toEqual({ x: -7.5, y: 14 });
  });
});
