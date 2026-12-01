import type { MatchEvent } from '../schemas/match';

/**
 * Total order of events: by sequence number, then device id as a tie-breaker.
 * Only one device records at a time; after a hand-off the receiving device continues
 * from the highest sequence number it received, so seq stays monotonic per match.
 */
export function compareEvents(
  a: Pick<MatchEvent, 'seq' | 'deviceId'>,
  b: Pick<MatchEvent, 'seq' | 'deviceId'>,
): number {
  return a.seq - b.seq || (a.deviceId < b.deviceId ? -1 : a.deviceId > b.deviceId ? 1 : 0);
}

export function sortEvents<T extends Pick<MatchEvent, 'seq' | 'deviceId'>>(
  events: readonly T[],
): T[] {
  return [...events].sort(compareEvents);
}

/**
 * Merges imported events into existing ones. Idempotent: events are identified by id,
 * so importing the same file twice (or overlapping files) never creates duplicates.
 */
export function mergeEvents(
  existing: readonly MatchEvent[],
  incoming: readonly MatchEvent[],
): {
  events: MatchEvent[];
  added: MatchEvent[];
} {
  const known = new Set(existing.map((event) => event.id));
  const added: MatchEvent[] = [];
  for (const event of incoming) {
    if (!known.has(event.id)) {
      known.add(event.id);
      added.push(event);
    }
  }
  return { events: sortEvents([...existing, ...added]), added: sortEvents(added) };
}

export function maxSeq(events: readonly Pick<MatchEvent, 'seq'>[]): number {
  return events.reduce((max, event) => Math.max(max, event.seq), 0);
}
