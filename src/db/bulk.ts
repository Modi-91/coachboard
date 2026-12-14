import { DomainError } from '@/core/errors';
import type { Match, MatchEvent } from '@/core/schemas/match';
import type { Player, Team } from '@/core/schemas/team';
import type { TrainingPlan } from '@/core/schemas/training';
import type { Play } from '@/core/playbook';
import { db as defaultDb, type CoachBoardDB } from './db';

/**
 * Exactly what a bulk deletion removed, kept in memory only so the coach can undo it for
 * a few seconds. If the app closes in the meantime, the deletion is final.
 */
export interface DeletionSnapshot {
  teams: Team[];
  players: Player[];
  matches: Match[];
  events: MatchEvent[];
  plays: Play[];
  trainingPlans: TrainingPlan[];
}

/** What deleting teams also deletes, counted before anything is removed. */
export interface TeamDeletionPreview {
  teams: number;
  players: number;
  matches: number;
  /** Games still being recorded among `matches`. */
  liveMatches: number;
  plans: number;
}

const emptySnapshot = (): DeletionSnapshot => ({
  teams: [],
  players: [],
  matches: [],
  events: [],
  plays: [],
  trainingPlans: [],
});

export function createBulkRepository(db: CoachBoardDB = defaultDb) {
  const cascade = [db.teams, db.players, db.matches, db.events, db.trainingPlans];

  return {
    async previewTeamDeletion(ids: readonly string[]): Promise<TeamDeletionPreview> {
      return db.transaction('r', cascade, async () => {
        const teams = (await db.teams.bulkGet([...ids])).filter(Boolean).length;
        const matches = await db.matches.where('teamId').anyOf(ids).toArray();
        return {
          teams,
          players: await db.players.where('teamId').anyOf(ids).count(),
          matches: matches.length,
          liveMatches: matches.filter((m) => m.status === 'live').length,
          plans: await db.trainingPlans.where('teamId').anyOf(ids).count(),
        };
      });
    },

    /** Deletes teams with their roster, games, events and practice plans, in one transaction. */
    async deleteTeams(ids: readonly string[]): Promise<DeletionSnapshot> {
      return db.transaction('rw', cascade, async () => {
        const snapshot = emptySnapshot();
        snapshot.teams = (await db.teams.bulkGet([...ids])).filter((t): t is Team => !!t);
        snapshot.players = await db.players.where('teamId').anyOf(ids).toArray();
        snapshot.matches = await db.matches.where('teamId').anyOf(ids).toArray();
        const matchIds = snapshot.matches.map((m) => m.id);
        snapshot.events = await db.events.where('matchId').anyOf(matchIds).toArray();
        snapshot.trainingPlans = await db.trainingPlans.where('teamId').anyOf(ids).toArray();

        await db.events.bulkDelete(snapshot.events.map((e) => e.id));
        await db.matches.bulkDelete(matchIds);
        await db.players.bulkDelete(snapshot.players.map((p) => p.id));
        await db.trainingPlans.bulkDelete(snapshot.trainingPlans.map((p) => p.id));
        await db.teams.bulkDelete(snapshot.teams.map((t) => t.id));
        return snapshot;
      });
    },

    /** Deletes ended games and their events. A game still being recorded is refused. */
    async deleteMatches(ids: readonly string[]): Promise<DeletionSnapshot> {
      return db.transaction('rw', [db.matches, db.events], async () => {
        const snapshot = emptySnapshot();
        snapshot.matches = (await db.matches.bulkGet([...ids])).filter((m): m is Match => !!m);
        const live = snapshot.matches.find((m) => m.status === 'live');
        if (live) throw new DomainError('MATCH_LIVE', { id: live.id });
        const matchIds = snapshot.matches.map((m) => m.id);
        snapshot.events = await db.events.where('matchId').anyOf(matchIds).toArray();
        await db.events.bulkDelete(snapshot.events.map((e) => e.id));
        await db.matches.bulkDelete(matchIds);
        return snapshot;
      });
    },

    async deletePlays(ids: readonly string[]): Promise<DeletionSnapshot> {
      return db.transaction('rw', db.plays, async () => {
        const snapshot = emptySnapshot();
        snapshot.plays = (await db.plays.bulkGet([...ids])).filter((p): p is Play => !!p);
        await db.plays.bulkDelete(snapshot.plays.map((p) => p.id));
        return snapshot;
      });
    },

    /** Puts back exactly what was deleted (same ids, seq, editors and dates). */
    async restoreSnapshot(snapshot: DeletionSnapshot): Promise<void> {
      await db.transaction('rw', [...cascade, db.plays], async () => {
        await db.teams.bulkPut(snapshot.teams);
        await db.players.bulkPut(snapshot.players);
        await db.matches.bulkPut(snapshot.matches);
        await db.events.bulkPut(snapshot.events);
        await db.trainingPlans.bulkPut(snapshot.trainingPlans);
        await db.plays.bulkPut(snapshot.plays);
      });
    },
  };
}

export type BulkRepository = ReturnType<typeof createBulkRepository>;
export const bulkRepository = createBulkRepository();
