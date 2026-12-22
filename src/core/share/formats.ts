import { z } from 'zod';
import { PLAY_FILE_FORMAT, playFileSchema, playSchema } from '../playbook/schema';
import { matchEventSchema, matchSchema } from '../schemas/match';
import { playerSchema, teamSchema } from '../schemas/team';
import { trainingPlanSchema } from '../schemas/training';

/**
 * Files exchanged between devices (by file, AirDrop, message or QR codes). Every file is
 * JSON with a `format` and a `schema_version`, and is validated in full before anything
 * is merged. AI keys and device settings are never part of any of them.
 */
/**
 * Version 2 adds timeout events to games, version 3 lineup events, version 4 substitution
 * events, version 5 the `coachboard-bundle` format, version 6 shots without a position
 * (quick and voice entry); since V2 a game may also carry its optional AI recap, which
 * older apps simply ignore. Older versions are still read: every
 * change is additive, and a device running an older app answers "newer version" to a newer
 * file instead of failing on an unknown event.
 */
export const SHARE_SCHEMA_VERSION = 6;

export const MATCH_FILE_FORMAT = 'coachboard-match';
export const TEAM_FILE_FORMAT = 'coachboard-team';
export const BACKUP_FORMAT = 'coachboard-backup';
export const BUNDLE_FILE_FORMAT = 'coachboard-bundle';

/** Limits of a bundle: a club's season at most, far above one coach's real use. */
export const BUNDLE_LIMITS = {
  teams: 50,
  players: 3000,
  matches: 500,
  events: 250_000,
  eventsPerMatch: 5000,
} as const;

const header = {
  schema_version: z.number().int().min(1).max(SHARE_SCHEMA_VERSION),
  exported_at: z.iso.datetime(),
};

export const matchFileSchema = z
  .object({
    format: z.literal(MATCH_FILE_FORMAT),
    ...header,
    /**
     * Hand-off: the receiving device becomes the only one allowed to record this game,
     * and the sender switches to read-only.
     */
    handoff: z.boolean(),
    match: matchSchema,
    events: z.array(matchEventSchema).max(5000),
  })
  .superRefine((file, ctx) => {
    const ids = new Set<string>();
    file.events.forEach((event, i) => {
      if (event.matchId !== file.match.id) {
        ctx.addIssue({ code: 'custom', message: 'EVENT_OF_ANOTHER_MATCH', path: ['events', i] });
      }
      if (ids.has(event.id)) {
        ctx.addIssue({ code: 'custom', message: 'DUPLICATE_EVENT', path: ['events', i] });
      }
      ids.add(event.id);
    });
  });
export type MatchFile = z.infer<typeof matchFileSchema>;

export const teamFileSchema = z
  .object({
    format: z.literal(TEAM_FILE_FORMAT),
    ...header,
    team: teamSchema,
    players: z.array(playerSchema).max(60),
  })
  .superRefine((file, ctx) => {
    file.players.forEach((player, i) => {
      if (player.teamId !== file.team.id) {
        ctx.addIssue({ code: 'custom', message: 'PLAYER_OF_ANOTHER_TEAM', path: ['players', i] });
      }
    });
  });
export type TeamFile = z.infer<typeof teamFileSchema>;

/**
 * Several teams and/or games picked by the coach (bulk export). Unlike a backup, a bundle
 * never makes a game editable where it is received: each game keeps its recording device,
 * as a game shared without hand-off. Games may come without their team: the importer then
 * recreates the team and roster from the game sheet.
 *
 * Known limit: an app older than schema version 5 does not know this format and answers
 * "not a CoachBoard file" instead of "newer version".
 */
export const bundleFileSchema = z
  .object({
    format: z.literal(BUNDLE_FILE_FORMAT),
    ...header,
    teams: z.array(teamSchema).max(BUNDLE_LIMITS.teams),
    players: z.array(playerSchema).max(BUNDLE_LIMITS.players),
    matches: z.array(matchSchema).max(BUNDLE_LIMITS.matches),
    events: z.array(matchEventSchema).max(BUNDLE_LIMITS.events),
  })
  .superRefine((file, ctx) => {
    if (file.teams.length === 0 && file.matches.length === 0) {
      ctx.addIssue({ code: 'custom', message: 'EMPTY_BUNDLE', path: [] });
    }
    const teamIds = new Set<string>();
    file.teams.forEach((team, i) => {
      if (teamIds.has(team.id)) {
        ctx.addIssue({ code: 'custom', message: 'DUPLICATE_TEAM', path: ['teams', i] });
      }
      teamIds.add(team.id);
    });
    file.players.forEach((player, i) => {
      if (!teamIds.has(player.teamId)) {
        ctx.addIssue({ code: 'custom', message: 'PLAYER_OF_ANOTHER_TEAM', path: ['players', i] });
      }
    });
    const perMatch = new Map<string, number>();
    file.matches.forEach((match, i) => {
      if (perMatch.has(match.id)) {
        ctx.addIssue({ code: 'custom', message: 'DUPLICATE_MATCH', path: ['matches', i] });
      }
      perMatch.set(match.id, 0);
    });
    const eventIds = new Set<string>();
    file.events.forEach((event, i) => {
      const count = perMatch.get(event.matchId);
      if (count === undefined) {
        ctx.addIssue({ code: 'custom', message: 'EVENT_OF_ANOTHER_MATCH', path: ['events', i] });
      } else if (count + 1 > BUNDLE_LIMITS.eventsPerMatch) {
        ctx.addIssue({ code: 'custom', message: 'TOO_MANY_EVENTS', path: ['events', i] });
      } else {
        perMatch.set(event.matchId, count + 1);
      }
      if (eventIds.has(event.id)) {
        ctx.addIssue({ code: 'custom', message: 'DUPLICATE_EVENT', path: ['events', i] });
      }
      eventIds.add(event.id);
    });
  });
export type BundleFile = z.infer<typeof bundleFileSchema>;

/** Everything on the device except secrets and device settings. */
export const backupSchema = z.object({
  format: z.literal(BACKUP_FORMAT),
  ...header,
  /** Device that made the backup: its games become editable again where it is restored. */
  device_id: z.uuid(),
  teams: z.array(teamSchema),
  players: z.array(playerSchema),
  matches: z.array(matchSchema),
  events: z.array(matchEventSchema),
  plays: z.array(playSchema),
  training_plans: z.array(trainingPlanSchema),
});
export type Backup = z.infer<typeof backupSchema>;

export const SHARE_FORMATS = [
  MATCH_FILE_FORMAT,
  TEAM_FILE_FORMAT,
  PLAY_FILE_FORMAT,
  BACKUP_FORMAT,
  BUNDLE_FILE_FORMAT,
] as const;
export type ShareFormat = (typeof SHARE_FORMATS)[number];

export type SharedFile =
  | { format: typeof MATCH_FILE_FORMAT; file: MatchFile }
  | { format: typeof TEAM_FILE_FORMAT; file: TeamFile }
  | { format: typeof PLAY_FILE_FORMAT; file: z.infer<typeof playFileSchema> }
  | { format: typeof BACKUP_FORMAT; file: Backup }
  | { format: typeof BUNDLE_FILE_FORMAT; file: BundleFile };

export type ParseFailure = 'NOT_JSON' | 'UNKNOWN_FORMAT' | 'NEWER_VERSION' | 'INVALID_FILE';

export class ShareParseError extends Error {
  constructor(readonly reason: ParseFailure) {
    super(reason);
    this.name = 'ShareParseError';
  }
}

/** Reads any CoachBoard file: detects its kind from `format`, then validates it fully. */
export function parseSharedFile(text: string): SharedFile {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new ShareParseError('NOT_JSON');
  }
  const head = z
    .object({ format: z.enum(SHARE_FORMATS), schema_version: z.number().int() })
    .safeParse(json);
  if (!head.success) throw new ShareParseError('UNKNOWN_FORMAT');
  if (head.data.schema_version > SHARE_SCHEMA_VERSION) throw new ShareParseError('NEWER_VERSION');
  const schema = {
    [MATCH_FILE_FORMAT]: matchFileSchema,
    [TEAM_FILE_FORMAT]: teamFileSchema,
    [PLAY_FILE_FORMAT]: playFileSchema,
    [BACKUP_FORMAT]: backupSchema,
    [BUNDLE_FILE_FORMAT]: bundleFileSchema,
  }[head.data.format];
  const parsed = schema.safeParse(json);
  if (!parsed.success) throw new ShareParseError('INVALID_FILE');
  return { format: head.data.format, file: parsed.data } as SharedFile;
}

/**
 * File names that sort well and say what they hold: "coachboard-match-2026-12-02-paris.json".
 * `extension` is "json" unless given ("csv" for spreadsheets).
 */
export function shareFileName(
  kind: string,
  label: string,
  date?: string,
  extension = 'json',
): string {
  const slug = label
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  return `${['coachboard', kind, date, slug].filter(Boolean).join('-')}.${extension}`;
}
