import { useLiveQuery } from 'dexie-react-hooks';
import { replay, type MatchState } from '@/core/match/replay';
import type { Match, MatchPlayer } from '@/core/schemas/match';
import { matchRepository } from '@/db/matches';

export interface TeamGame {
  match: Match;
  state: MatchState;
}

/**
 * Every game of a team, replayed from its events. Live: re-runs when a game or an
 * event changes. Statistics are derived from this, never stored.
 */
export function useTeamGames(teamId: string | null): TeamGame[] | undefined {
  return useLiveQuery(async () => {
    if (!teamId) return [];
    const matches = await matchRepository.listMatches(teamId);
    return Promise.all(
      matches.map(async (match) => ({
        match,
        state: replay(match, await matchRepository.listEvents(match.id)),
      })),
    );
  }, [teamId]);
}

/** Players seen on these game sheets, with their most recent jersey and name. */
export function playersOf(
  games: readonly { match: Pick<Match, 'date' | 'players'> }[],
): Map<string, MatchPlayer> {
  const players = new Map<string, MatchPlayer>();
  const byDate = [...games].sort((a, b) => a.match.date.localeCompare(b.match.date));
  for (const { match } of byDate) {
    for (const player of match.players) players.set(player.playerId, player);
  }
  return players;
}

export function playerName(player: MatchPlayer | undefined): string {
  return player ? `#${player.jersey} ${player.firstName} ${player.lastName}` : '?';
}
