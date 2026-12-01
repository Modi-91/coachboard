import Dexie, { type EntityTable } from 'dexie';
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

  constructor(name = 'coachboard') {
    super(name);
    // Schema versions are append-only: add a new .version(n) block for each change.
    this.version(1).stores({
      teams: 'id, name, updatedAt',
      players: 'id, teamId, [teamId+lastName]',
      settings: 'key',
    });
  }
}

export const db = new CoachBoardDB();
