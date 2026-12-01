import { useCallback, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { replay, type MatchState } from '@/core/match/replay';
import type { Match, MatchEvent, NewMatchEvent } from '@/core/schemas/match';
import { matchRepository } from '@/db/matches';
import { useSettings } from '@/app/settings-context';

export interface MatchContext {
  match: Match;
  events: MatchEvent[];
  state: MatchState;
  readOnly: boolean;
  /** Runs a command against the current state and persists the resulting event. */
  run: (build: (ctx: { match: Match; state: MatchState }) => NewMatchEvent) => Promise<MatchEvent>;
}

/** Live view of one game: re-renders whenever its events change in IndexedDB. */
export function useMatch(matchId: string): MatchContext | null | undefined {
  const { settings } = useSettings();
  const data = useLiveQuery(async () => {
    const match = await matchRepository.getMatch(matchId);
    if (!match) return null;
    return { match, events: await matchRepository.listEvents(matchId) };
  }, [matchId]);

  const state = useMemo(() => (data ? replay(data.match, data.events) : null), [data]);

  const run = useCallback<MatchContext['run']>(
    async (build) => {
      if (!data || !state) throw new Error('Match not loaded');
      return matchRepository.appendEvent(data.match.id, build({ match: data.match, state }));
    },
    [data, state],
  );

  if (data === undefined) return undefined;
  if (data === null || !state) return null;
  return {
    match: data.match,
    events: data.events,
    state,
    readOnly: data.match.editorDeviceId !== settings.deviceId || data.match.status === 'validated',
    run,
  };
}
