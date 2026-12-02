import { newId } from '@/core/ids';
import { mergeEvents } from '@/core/events/order';
import type { Match, MatchEvent } from '@/core/schemas/match';
import type { Player, Team } from '@/core/schemas/team';
import type { TrainingPlan } from '@/core/schemas/training';
import type { Play } from '@/core/playbook';
import {
  BACKUP_FORMAT,
  MATCH_FILE_FORMAT,
  parseSharedFile,
  SHARE_SCHEMA_VERSION,
  TEAM_FILE_FORMAT,
  type Backup,
  type MatchFile,
  type TeamFile,
} from '@/core/share';
import { DomainError } from '@/core/errors';
import { db as defaultDb, type CoachBoardDB } from './db';
import { createPlayRepository } from './plays';
import { createSettingsRepository } from './settings';

export type ImportResult =
  | {
      kind: 'match';
      matchId: string;
      opponent: string;
      addedEvents: number;
      handoff: boolean;
      /** True when this device may now record the game. */
      editable: boolean;
      createdTeam: boolean;
    }
  | { kind: 'team'; teamId: string; name: string; players: number }
  | { kind: 'plays'; count: number; firstId: string | null }
  | {
      kind: 'backup';
      teams: number;
      matches: number;
      events: number;
      plays: number;
    };

const STATUS_RANK: Record<Match['status'], number> = { live: 0, finished: 1, validated: 2 };

/** The most recent of two versions of the same record (ties keep the local one). */
function newer<T>(local: T | undefined, incoming: T, stamp: (item: T) => string): T {
  if (!local) return incoming;
  return stamp(incoming) > stamp(local) ? incoming : local;
}

export function createShareRepository(db: CoachBoardDB = defaultDb) {
  const settings = createSettingsRepository(db);
  const plays = createPlayRepository(db);
  const now = () => new Date().toISOString();

  /** Creates the team and roster of an imported game when this device has never seen them. */
  async function ensureTeamFor(match: Match): Promise<boolean> {
    if (await db.teams.get(match.teamId)) return false;
    const stamp = now();
    await db.teams.add({
      id: match.teamId,
      name: match.teamName,
      season: '',
      createdAt: stamp,
      updatedAt: stamp,
    });
    for (const p of match.players) {
      if (await db.players.get(p.playerId)) continue;
      await db.players.add({
        id: p.playerId,
        teamId: match.teamId,
        firstName: p.firstName,
        lastName: p.lastName,
        usualJersey: p.jersey,
        createdAt: stamp,
        updatedAt: stamp,
      });
    }
    return true;
  }

  /**
   * Merges a game: events are identified by id (no duplicate, however often a file is
   * imported). Only a hand-off file changes which device may record the game.
   */
  async function mergeMatch(
    incoming: Match,
    events: MatchEvent[],
    editorDeviceId: (existing: Match | undefined) => string,
  ) {
    const existing = await db.matches.get(incoming.id);
    const local = existing ? await db.events.where('matchId').equals(incoming.id).toArray() : [];
    const { added } = mergeEvents(local, events);
    const base = newer(existing, incoming, (m) => m.updatedAt);
    const status =
      existing && STATUS_RANK[existing.status] > STATUS_RANK[incoming.status]
        ? existing.status
        : incoming.status;
    const match: Match = { ...base, status, editorDeviceId: editorDeviceId(existing) };
    await db.matches.put(match);
    if (added.length) await db.events.bulkAdd(added);
    return { match, added: added.length };
  }

  async function importMatch(file: MatchFile): Promise<ImportResult> {
    const { deviceId } = await settings.load();
    return db.transaction('rw', [db.matches, db.events, db.teams, db.players], async () => {
      const createdTeam = await ensureTeamFor(file.match);
      const { match, added } = await mergeMatch(file.match, file.events, (existing) =>
        file.handoff ? deviceId : (existing?.editorDeviceId ?? file.match.editorDeviceId),
      );
      return {
        kind: 'match' as const,
        matchId: match.id,
        opponent: match.opponent,
        addedEvents: added,
        handoff: file.handoff,
        editable: match.editorDeviceId === deviceId && match.status !== 'validated',
        createdTeam,
      };
    });
  }

  async function importTeam(file: TeamFile): Promise<ImportResult> {
    return db.transaction('rw', [db.teams, db.players], async () => {
      await db.teams.put(newer(await db.teams.get(file.team.id), file.team, (t) => t.updatedAt));
      for (const player of file.players) {
        await db.players.put(newer(await db.players.get(player.id), player, (p) => p.updatedAt));
      }
      return {
        kind: 'team' as const,
        teamId: file.team.id,
        name: file.team.name,
        players: file.players.length,
      };
    });
  }

  async function restore(backup: Backup): Promise<ImportResult> {
    const { deviceId } = await settings.load();
    const tables = [db.teams, db.players, db.matches, db.events, db.plays, db.trainingPlans];
    return db.transaction('rw', tables, async () => {
      for (const team of backup.teams) {
        await db.teams.put(newer(await db.teams.get(team.id), team, (t) => t.updatedAt));
      }
      for (const player of backup.players) {
        await db.players.put(newer(await db.players.get(player.id), player, (p) => p.updatedAt));
      }
      let events = 0;
      for (const match of backup.matches) {
        const own = backup.events.filter((e) => e.matchId === match.id);
        const result = await mergeMatch(match, own, (existing) =>
          // Games recorded on the phone that made the backup belong to this device now
          // (restoring after a lost or new phone).
          existing
            ? existing.editorDeviceId
            : match.editorDeviceId === backup.device_id
              ? deviceId
              : match.editorDeviceId,
        );
        events += result.added;
      }
      for (const play of backup.plays) {
        await db.plays.put(newer(await db.plays.get(play.id), play, (p) => p.updated_at));
      }
      for (const plan of backup.training_plans) {
        if (!(await db.trainingPlans.get(plan.id))) await db.trainingPlans.add(plan);
      }
      return {
        kind: 'backup' as const,
        teams: backup.teams.length,
        matches: backup.matches.length,
        events,
        plays: backup.plays.length,
      };
    });
  }

  return {
    async exportMatch(matchId: string, handoff = false): Promise<MatchFile> {
      const match = await db.matches.get(matchId);
      if (!match) throw new DomainError('MATCH_NOT_FOUND', { id: matchId });
      if (handoff) {
        const { deviceId } = await settings.load();
        if (match.editorDeviceId !== deviceId) throw new DomainError('MATCH_READ_ONLY');
      }
      const events = await db.events.where('matchId').equals(matchId).toArray();
      return {
        format: MATCH_FILE_FORMAT,
        schema_version: SHARE_SCHEMA_VERSION,
        exported_at: now(),
        handoff,
        match,
        events,
      };
    },

    /**
     * Called once the coach confirms the other phone received the game: this device stops
     * recording it. It can record again only if the game is handed back.
     */
    async releaseMatch(matchId: string): Promise<void> {
      const { deviceId } = await settings.load();
      const match = await db.matches.get(matchId);
      if (!match || match.editorDeviceId !== deviceId) return;
      // Any id but ours: nobody on this device may record until a hand-off comes back.
      await db.matches.update(matchId, { editorDeviceId: newId(), updatedAt: now() });
    },

    async exportTeam(teamId: string): Promise<TeamFile> {
      const team = await db.teams.get(teamId);
      if (!team) throw new DomainError('TEAM_NOT_FOUND', { id: teamId });
      return {
        format: TEAM_FILE_FORMAT,
        schema_version: SHARE_SCHEMA_VERSION,
        exported_at: now(),
        team,
        players: await db.players.where('teamId').equals(teamId).toArray(),
      };
    },

    /** Full backup: every team, game, event, play and practice plan. Never the AI key. */
    async createBackup(): Promise<Backup> {
      const { deviceId } = await settings.load();
      const [teams, players, matches, events, playList, plans] = await Promise.all([
        db.teams.toArray() as Promise<Team[]>,
        db.players.toArray() as Promise<Player[]>,
        db.matches.toArray() as Promise<Match[]>,
        db.events.toArray() as Promise<MatchEvent[]>,
        db.plays.toArray() as Promise<Play[]>,
        db.trainingPlans.toArray() as Promise<TrainingPlan[]>,
      ]);
      return {
        format: BACKUP_FORMAT,
        schema_version: SHARE_SCHEMA_VERSION,
        exported_at: now(),
        device_id: deviceId,
        teams,
        players,
        matches,
        events,
        plays: playList,
        training_plans: plans,
      };
    },

    async markBackedUp(at = now()): Promise<void> {
      await settings.update({ lastBackupAt: at, backupReminderSnoozedUntil: null });
    },

    /** Oldest piece of data on the device (null when there is nothing to lose). */
    async firstDataAt(): Promise<string | null> {
      const [team, play] = await Promise.all([
        db.teams.orderBy('updatedAt').first(),
        db.plays.orderBy('updated_at').first(),
      ]);
      const dates = [team?.createdAt, play?.created_at].filter((d): d is string => Boolean(d));
      return dates.length ? dates.sort()[0]! : null;
    },

    /** Reads any CoachBoard file (or reassembled QR sequence) and merges it. */
    async importText(text: string): Promise<ImportResult> {
      const shared = parseSharedFile(text);
      switch (shared.format) {
        case 'coachboard-match':
          return importMatch(shared.file);
        case 'coachboard-team':
          return importTeam(shared.file);
        case 'coachboard-backup':
          return restore(shared.file);
        case 'coachboard-play': {
          const imported = await plays.importFile(text);
          return { kind: 'plays', count: imported.length, firstId: imported[0]?.id ?? null };
        }
      }
    },
  };
}

export type ShareRepository = ReturnType<typeof createShareRepository>;
export const shareRepository = createShareRepository();

/** Erases everything stored by CoachBoard on this device (GDPR), AI key included. */
export async function wipeDevice(db: CoachBoardDB = defaultDb): Promise<void> {
  db.close();
  await db.delete();
}
