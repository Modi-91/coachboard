import type { FreeThrowRecord, ShotRecord } from './records';
import { SHOT_ZONES, type ShotZone } from './zones';

export interface Split {
  made: number;
  attempted: number;
}

/** Success rate in percent, or null when nothing was attempted (never a misleading 0 %). */
export function pct({ made, attempted }: Split): number | null {
  return attempted === 0 ? null : (made / attempted) * 100;
}

export interface ShootingSummary {
  points: number;
  /** Field goals (twos and threes, free throws excluded). */
  fg: Split;
  fg2: Split;
  fg3: Split;
  ft: Split;
  zones: Record<ShotZone, Split>;
  /** Field goals recorded without a position: counted above, not in the zones. */
  unplaced: Split;
}

const empty = (): Split => ({ made: 0, attempted: 0 });

export function summarizeShooting(
  shots: readonly ShotRecord[],
  freeThrows: readonly FreeThrowRecord[],
): ShootingSummary {
  const summary: ShootingSummary = {
    points: 0,
    fg: empty(),
    fg2: empty(),
    fg3: empty(),
    ft: empty(),
    unplaced: empty(),
    zones: Object.fromEntries(SHOT_ZONES.map((zone) => [zone, empty()])) as Record<ShotZone, Split>,
  };
  for (const shot of shots) {
    const made = shot.made ? 1 : 0;
    for (const split of [
      summary.fg,
      shot.value === 3 ? summary.fg3 : summary.fg2,
      shot.zone === null ? summary.unplaced : summary.zones[shot.zone],
    ]) {
      split.attempted += 1;
      split.made += made;
    }
    summary.points += made * shot.value;
  }
  for (const ft of freeThrows) {
    summary.ft.attempted += ft.attempted;
    summary.ft.made += ft.made;
    summary.points += ft.made;
  }
  return summary;
}
