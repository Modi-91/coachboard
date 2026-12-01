import type { Player } from './schemas/team';
import { JERSEY_PATTERN } from './schemas/team';

export function isValidJersey(value: string): boolean {
  return JERSEY_PATTERN.test(value.trim());
}

/**
 * Sort order used everywhere a roster is listed: by jersey number ("0" before "00"
 * before "1"), then by last name.
 */
export function compareJerseys(a: string, b: string): number {
  const na = Number(a);
  const nb = Number(b);
  if (na !== nb) return na - nb;
  return a.length - b.length;
}

export function sortRoster<T extends Pick<Player, 'usualJersey' | 'lastName'>>(players: T[]): T[] {
  return [...players].sort(
    (a, b) => compareJerseys(a.usualJersey, b.usualJersey) || a.lastName.localeCompare(b.lastName),
  );
}

/** Jerseys used by more than one player (allowed in a roster, forbidden within a match). */
export function duplicateJerseys(players: Pick<Player, 'usualJersey'>[]): Set<string> {
  const seen = new Set<string>();
  const dupes = new Set<string>();
  for (const { usualJersey } of players) {
    if (seen.has(usualJersey)) dupes.add(usualJersey);
    seen.add(usualJersey);
  }
  return dupes;
}

export function displayName(player: Pick<Player, 'firstName' | 'lastName'>): string {
  return `${player.firstName} ${player.lastName}`;
}
