import { DomainError } from '@/core/errors';
import { newId } from '@/core/ids';
import { sortEvents } from '@/core/events/order';
import {
  DEFAULT_PERIOD_MINUTES,
  DEFAULT_TEAM_FOUL_LIMIT,
  matchEventSchema,
  matchRulesSchema,
  matchSchema,
  type Match,
  type MatchEvent,
  type MatchFormat,
  type MatchPlayer,
  type NewMatchEvent,
} from '@/core/schemas/match';
import { matchRecapSchema, type MatchRecap } from '@/core/schemas/recap';
import { db as defaultDb, type CoachBoardDB } from './db';
import { createSettingsRepository } from './settings';

const SEQ_KEY = 'deviceSeq';

export interface NewMatchInput {
  teamId: string;
  date: string;
  opponent: string;
  competition: string;
  venue: 'home' | 'away';
  format: MatchFormat;
  players: MatchPlayer[];
  teamFoulLimit?: number;
  periodMinutes?: number;
}

export function createMatchRepository(db: CoachBoardDB = defaultDb) {
  const settings = createSettingsRepository(db);

  return {
    async createMatch(input: NewMatchInput): Promise<Match> {
      const team = await db.teams.get(input.teamId);
      if (!team) throw new DomainError('TEAM_NOT_FOUND', { id: input.teamId });
      if (input.players.length === 0) throw new DomainError('NO_PLAYERS_SELECTED');
      const { deviceId } = await settings.load();
      const timestamp = new Date().toISOString();
      const parsed = matchSchema.safeParse({
        schemaVersion: 1,
        id: newId(),
        teamId: team.id,
        teamName: team.name,
        date: input.date,
        opponent: input.opponent,
        competition: input.competition,
        venue: input.venue,
        format: input.format,
        players: input.players,
        rules: matchRulesSchema.parse({
          teamFoulLimit: input.teamFoulLimit ?? DEFAULT_TEAM_FOUL_LIMIT[input.format],
          periodMinutes: input.periodMinutes ?? DEFAULT_PERIOD_MINUTES[input.format],
        }),
        status: 'live',
        editorDeviceId: deviceId,
        createdAt: timestamp,
        updatedAt: timestamp,
      });
      if (!parsed.success) {
        const duplicate = parsed.error.issues.some(
          (issue) => issue.message === 'DUPLICATE_JERSEY_NUMBER',
        );
        throw new DomainError(duplicate ? 'DUPLICATE_JERSEY_NUMBER' : 'VALIDATION_FAILED', {
          issues: parsed.error.issues,
        });
      }
      await db.matches.add(parsed.data);
      return parsed.data;
    },

    async getMatch(id: string): Promise<Match | undefined> {
      return db.matches.get(id);
    },

    async listMatches(teamId?: string): Promise<Match[]> {
      const list = teamId
        ? await db.matches.where('teamId').equals(teamId).toArray()
        : await db.matches.toArray();
      return list.sort(
        (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt),
      );
    },

    async listEvents(matchId: string): Promise<MatchEvent[]> {
      return sortEvents(await db.events.where('matchId').equals(matchId).toArray());
    },

    /**
     * Appends one event. The per-device sequence number and the event are written in the
     * same IndexedDB transaction, before the UI updates, so nothing is lost if the app closes.
     */
    async appendEvent(
      matchId: string,
      event: NewMatchEvent,
      author = 'coach',
    ): Promise<MatchEvent> {
      return db.transaction('rw', [db.matches, db.events, db.settings], async () => {
        const match = await db.matches.get(matchId);
        if (!match) throw new DomainError('MATCH_NOT_FOUND', { id: matchId });
        const { deviceId } = await settings.load();
        if (match.editorDeviceId !== deviceId) throw new DomainError('MATCH_READ_ONLY');
        if (match.status === 'validated') throw new DomainError('MATCH_ENDED');

        const counter = await db.settings.get(SEQ_KEY);
        // Never go backwards, even if events were imported from another device.
        const lastInMatch =
          (await db.events.where('[matchId+seq]').between([matchId, 0], [matchId, Infinity]).last())
            ?.seq ?? 0;
        const seq = Math.max(Number(counter?.value ?? 0), lastInMatch) + 1;

        const full = matchEventSchema.parse({
          ...event,
          id: newId(),
          matchId,
          deviceId,
          seq,
          createdAt: new Date().toISOString(),
          author,
        });
        await db.events.add(full);
        await db.settings.put({ key: SEQ_KEY, value: seq });
        const status =
          full.type === 'match_end'
            ? 'finished'
            : match.status === 'finished'
              ? 'live'
              : match.status;
        await db.matches.update(matchId, { updatedAt: full.createdAt, status });
        return full;
      });
    },

    /** Coach confirms the final summary: the game becomes read-only. */
    async validateMatch(matchId: string): Promise<void> {
      await db.matches.update(matchId, {
        status: 'validated',
        updatedAt: new Date().toISOString(),
      });
    },

    /**
     * Stores the AI recap with the game (replaces the previous one). Changes `updatedAt` so
     * that the recap goes with the next backup and wins when the game is shared again.
     */
    async saveRecap(matchId: string, recap: MatchRecap): Promise<void> {
      const parsed = matchRecapSchema.parse(recap);
      const updated = await db.matches.update(matchId, {
        recap: parsed,
        updatedAt: new Date().toISOString(),
      });
      if (updated === 0) throw new DomainError('MATCH_NOT_FOUND');
    },

    async deleteMatch(matchId: string): Promise<void> {
      await db.transaction('rw', [db.matches, db.events], async () => {
        await db.events.where('matchId').equals(matchId).delete();
        await db.matches.delete(matchId);
      });
    },
  };
}

export type MatchRepository = ReturnType<typeof createMatchRepository>;
export const matchRepository = createMatchRepository();
