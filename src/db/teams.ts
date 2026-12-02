import { DomainError } from '@/core/errors';
import { newId } from '@/core/ids';
import {
  playerInputSchema,
  teamInputSchema,
  type Player,
  type PlayerInput,
  type Team,
  type TeamInput,
} from '@/core/schemas/team';
import { db as defaultDb, type CoachBoardDB } from './db';

function parseOrThrow<T>(
  result: { success: true; data: T } | { success: false; error: unknown },
): T {
  if (!result.success) throw new DomainError('VALIDATION_FAILED', { issues: result.error });
  return result.data;
}

const now = () => new Date().toISOString();

export function createTeamRepository(db: CoachBoardDB = defaultDb) {
  return {
    async createTeam(input: TeamInput): Promise<Team> {
      const data = parseOrThrow(teamInputSchema.safeParse(input));
      const timestamp = now();
      const team: Team = { id: newId(), ...data, createdAt: timestamp, updatedAt: timestamp };
      await db.teams.add(team);
      return team;
    },

    async updateTeam(id: string, input: TeamInput): Promise<Team> {
      const data = parseOrThrow(teamInputSchema.safeParse(input));
      const existing = await db.teams.get(id);
      if (!existing) throw new DomainError('TEAM_NOT_FOUND', { id });
      const team: Team = { ...existing, ...data, updatedAt: now() };
      await db.teams.put(team);
      return team;
    },

    /** Deletes a team, its roster, its games and their events in one transaction. */
    async deleteTeam(id: string): Promise<void> {
      await db.transaction('rw', [db.teams, db.players, db.matches, db.events], async () => {
        const matchIds = await db.matches.where('teamId').equals(id).primaryKeys();
        await db.events.where('matchId').anyOf(matchIds).delete();
        await db.matches.where('teamId').equals(id).delete();
        await db.players.where('teamId').equals(id).delete();
        await db.teams.delete(id);
      });
    },

    async listTeams(): Promise<Team[]> {
      const teams = await db.teams.toArray();
      return teams.sort((a, b) => a.name.localeCompare(b.name));
    },

    async getTeam(id: string): Promise<Team | undefined> {
      return db.teams.get(id);
    },

    async addPlayer(teamId: string, input: PlayerInput): Promise<Player> {
      const data = parseOrThrow(playerInputSchema.safeParse(input));
      if (!(await db.teams.get(teamId))) throw new DomainError('TEAM_NOT_FOUND', { id: teamId });
      const timestamp = now();
      const player: Player = {
        id: newId(),
        teamId,
        ...data,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      await db.players.add(player);
      return player;
    },

    async updatePlayer(id: string, input: PlayerInput): Promise<Player> {
      const data = parseOrThrow(playerInputSchema.safeParse(input));
      const existing = await db.players.get(id);
      if (!existing) throw new DomainError('PLAYER_NOT_FOUND', { id });
      const player: Player = { ...existing, ...data, updatedAt: now() };
      await db.players.put(player);
      return player;
    },

    /**
     * Removes a player from the roster. Their past games keep their numbers, so team
     * scores and stats stay right. With `erase` (GDPR right to erasure), their name is
     * also replaced on every game sheet of this device by `erase` (e.g. "Former player").
     */
    async deletePlayer(id: string, erase?: { firstName: string; lastName: string }): Promise<void> {
      await db.transaction('rw', [db.players, db.matches], async () => {
        const player = await db.players.get(id);
        await db.players.delete(id);
        if (!erase || !player) return;
        const matches = await db.matches.where('teamId').equals(player.teamId).toArray();
        const stamp = now();
        for (const match of matches) {
          if (!match.players.some((p) => p.playerId === id)) continue;
          await db.matches.put({
            ...match,
            players: match.players.map((p) => (p.playerId === id ? { ...p, ...erase } : p)),
            updatedAt: stamp,
          });
        }
      });
    },

    async listPlayers(teamId: string): Promise<Player[]> {
      return db.players.where('teamId').equals(teamId).toArray();
    },
  };
}

export type TeamRepository = ReturnType<typeof createTeamRepository>;
export const teamRepository = createTeamRepository();
