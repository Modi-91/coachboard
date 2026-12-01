import Dexie, { type EntityTable } from 'dexie';
import type { Match, MatchEvent } from '@/core/schemas/match';
import type { Player, Team } from '@/core/schemas/team';

/** Key-value records for device settings (one row per key). */
export interface SettingRow {
  key: string;
  value: unknown;
}

export class CoachBoardDB extends Dexie {
  teams!: EntityTable<Team, 'id'>;
  players!: EntityTable<Player, 'id'>;
  settings!: EntityTable<SettingRow, 'key'>;
  matches!: EntityTable<Match, 'id'>;
  events!: EntityTable<MatchEvent, 'id'>;

  constructor(name = 'coachboard') {
    super(name);
    // Schema versions are append-only: add a new .version(n) block for each change.
    this.version(1).stores({
      teams: 'id, name, updatedAt',
      players: 'id, teamId, [teamId+lastName]',
      settings: 'key',
    });
    this.version(2).stores({
      matches: 'id, teamId, date, status',
      events: 'id, matchId, [matchId+seq]',
    });
  }
}

export const db = new CoachBoardDB();
