import type { AgentContext } from '@/core/agent';
import type { Play } from '@/core/playbook';
import type { MatchPlayer } from '@/core/schemas/match';
import type { Player, Team } from '@/core/schemas/team';
import { playersOf, type TeamGame } from '@/features/stats/useTeamGames';

/** Current roster first (latest jersey and name), plus anyone only seen on a game sheet. */
export function rosterOf(players: readonly Player[], games: readonly TeamGame[]): MatchPlayer[] {
  const byId = playersOf(games);
  for (const player of players) {
    byId.set(player.id, {
      playerId: player.id,
      jersey: player.usualJersey,
      firstName: player.firstName,
      lastName: player.lastName,
    });
  }
  return [...byId.values()];
}

export function buildAgentContext(
  team: Team,
  players: readonly Player[],
  games: readonly TeamGame[],
  plays: readonly Play[],
  anonymize: boolean,
  now = new Date(),
): AgentContext {
  return {
    team: { name: team.name, season: team.season },
    games: [...games],
    roster: rosterOf(players, games),
    plays: [...plays],
    anonymize,
    now,
  };
}
