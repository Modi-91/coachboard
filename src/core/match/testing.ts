import {
  matchRulesSchema,
  type Match,
  type MatchEvent,
  type MatchFormat,
  type NewMatchEvent,
} from '../schemas/match';
import { replay, type MatchState } from './replay';

/** Test helper: an in-memory match that records events like the real store does. */
export function createTestMatch(format: MatchFormat = 'quarters', playerCount = 6) {
  const deviceId = '00000000-0000-4000-8000-000000000001';
  const players = Array.from({ length: playerCount }, (_, i) => ({
    playerId: `00000000-0000-4000-8000-${String(100 + i).padStart(12, '0')}`,
    jersey: String(i + 4),
    firstName: `First${i}`,
    lastName: `Last${i}`,
  }));
  const match: Pick<Match, 'format' | 'players' | 'rules'> = {
    format,
    players,
    rules: matchRulesSchema.parse({ teamFoulLimit: format === 'quarters' ? 4 : 7 }),
  };
  const events: MatchEvent[] = [];
  let seq = 0;

  const api = {
    match,
    events,
    players,
    state(): MatchState {
      return replay(match, events);
    },
    ctx() {
      return { match, state: api.state() };
    },
    push(event: NewMatchEvent): MatchEvent {
      seq += 1;
      const full = {
        ...event,
        id: `00000000-0000-4000-9000-${String(seq).padStart(12, '0')}`,
        matchId: '00000000-0000-4000-8000-000000000999',
        deviceId,
        seq,
        createdAt: new Date(Date.UTC(2026, 11, 1, 18, 0, seq)).toISOString(),
        author: 'coach',
      } as MatchEvent;
      events.push(full);
      return full;
    },
  };
  return api;
}
