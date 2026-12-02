import Dexie, { type EntityTable } from 'dexie';
import type { Match, MatchEvent } from '@/core/schemas/match';
import type { Player, Team } from '@/core/schemas/team';
import type { TrainingPlan } from '@/core/schemas/training';
import type { Play } from '@/core/playbook/schema';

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
  /**
   * Device secrets (AI keys). Kept apart from everything else on purpose: backups and
   * exports never read this table.
   */
  secrets!: EntityTable<SettingRow, 'key'>;
  trainingPlans!: EntityTable<TrainingPlan, 'id'>;
  plays!: EntityTable<Play, 'id'>;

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
    this.version(3).stores({
      secrets: 'key',
      trainingPlans: 'id, teamId, date',
    });
    this.version(4).stores({
      plays: 'id, name, category, updated_at',
    });
  }
}

export const db = new CoachBoardDB();
