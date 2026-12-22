import { z } from 'zod';
import { matchRecapSchema } from './recap';
import { jerseySchema } from './team';

export const MATCH_FORMATS = ['quarters', 'halves'] as const;
export type MatchFormat = (typeof MATCH_FORMATS)[number];

export const FOUL_KINDS = ['personal', 'technical', 'unsportsmanlike', 'disqualifying'] as const;
export type FoulKind = (typeof FOUL_KINDS)[number];

export const matchRulesSchema = z.object({
  /** Fouls that send a player off (FIBA: 5). */
  personalFoulLimit: z.number().int().min(1).max(10).default(5),
  /** Fouls at which a player is flagged in orange (FIBA: 4). */
  warnAt: z.number().int().min(1).max(10).default(4),
  /** Team fouls per period after which the team is in the penalty (FIBA quarters: 4). */
  teamFoulLimit: z.number().int().min(1).max(20).default(4),
  overtimeMinutes: z.number().int().min(1).max(10).default(5),
  /**
   * Length of a regulation period, used for playing time (FIBA: 10 minutes per quarter).
   * Optional: older games fall back to `DEFAULT_PERIOD_MINUTES`.
   */
  periodMinutes: z.number().int().min(1).max(30).optional(),
  /**
   * Timeouts per team (FIBA: 2 in the first half, 3 in the second, 1 per overtime; unused
   * ones are lost). Optional: games recorded before timeouts existed have no value here.
   */
  timeouts: z
    .object({
      firstHalf: z.number().int().min(0).max(10),
      secondHalf: z.number().int().min(0).max(10),
      overtime: z.number().int().min(0).max(10),
    })
    .optional(),
});
export type MatchRules = z.infer<typeof matchRulesSchema>;

export type TimeoutRules = NonNullable<MatchRules['timeouts']>;
export const DEFAULT_TIMEOUTS: TimeoutRules = { firstHalf: 2, secondHalf: 3, overtime: 1 };

export const DEFAULT_PERIOD_MINUTES: Record<MatchFormat, number> = { quarters: 10, halves: 20 };

/** Players on court at the same time. */
export const ON_COURT = 5;

export const DEFAULT_TEAM_FOUL_LIMIT: Record<MatchFormat, number> = { quarters: 4, halves: 7 };

/** Snapshot of a player for this game: survives roster edits and travels with exports. */
export const matchPlayerSchema = z.object({
  playerId: z.uuid(),
  jersey: jerseySchema,
  firstName: z.string().min(1).max(40),
  lastName: z.string().min(1).max(40),
});
export type MatchPlayer = z.infer<typeof matchPlayerSchema>;

export const matchSchema = z
  .object({
    schemaVersion: z.literal(1),
    id: z.uuid(),
    teamId: z.uuid(),
    teamName: z.string().min(1).max(60),
    date: z.iso.date(),
    opponent: z.string().trim().min(1).max(60),
    competition: z.string().trim().max(60).default(''),
    venue: z.enum(['home', 'away']),
    format: z.enum(MATCH_FORMATS),
    players: z.array(matchPlayerSchema).min(1).max(20),
    rules: matchRulesSchema,
    status: z.enum(['live', 'finished', 'validated']),
    /** Device currently allowed to record events (read-only elsewhere, see hand-off in step 6). */
    editorDeviceId: z.uuid(),
    /** AI recap written after the game (V2). Optional: older games have none. */
    recap: matchRecapSchema.optional(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .superRefine((match, ctx) => {
    const seen = new Set<string>();
    match.players.forEach((player, index) => {
      if (seen.has(player.jersey)) {
        ctx.addIssue({
          code: 'custom',
          message: 'DUPLICATE_JERSEY_NUMBER',
          path: ['players', index, 'jersey'],
        });
      }
      seen.add(player.jersey);
    });
  });
export type Match = z.infer<typeof matchSchema>;

// ---------------------------------------------------------------------------
// Events: an append-only log. Score and stats are always derived from it.
// ---------------------------------------------------------------------------

const point = { x: z.number().min(-7.5).max(7.5), y: z.number().min(0).max(14) };

export const shotPayloadSchema = z
  .object({
    playerId: z.uuid(),
    /**
     * Where the shot was taken. Optional since V2: in quick entry the coach only gives
     * 2 or 3 points, and the shot counts everywhere except on the shot chart.
     */
    x: point.x.optional(),
    y: point.y.optional(),
    /** Placed at the middle of a zone said by voice ("from the left corner"), not tapped. */
    approximate: z.boolean().optional(),
    made: z.boolean(),
    value: z.union([z.literal(2), z.literal(3)]),
    /** True when the coach changed the value deduced from the position. */
    valueOverridden: z.boolean().default(false),
  })
  .refine((p) => (p.x === undefined) === (p.y === undefined), {
    message: 'x and y go together',
  });

export const freeThrowPayloadSchema = z
  .object({
    playerId: z.uuid(),
    attempted: z.number().int().min(1).max(3),
    made: z.number().int().min(0).max(3),
  })
  .refine((p) => p.made <= p.attempted, { message: 'made > attempted' });

const playerIdsField = z.array(z.uuid()).min(1).max(5);

export const substitutionPayloadSchema = z.object({
  /** Seconds left in the period when the substitution happened. */
  remaining: z.number().int().min(0).max(1800),
  inIds: playerIdsField,
  outIds: playerIdsField,
});

export const foulPayloadSchema = z.object({ playerId: z.uuid(), kind: z.enum(FOUL_KINDS) });

const base = {
  id: z.uuid(),
  matchId: z.uuid(),
  deviceId: z.uuid(),
  /** Per-device sequence number: the ordering key (phone clocks are not reliable). */
  seq: z.number().int().positive(),
  /** Wall-clock time, for display only. */
  createdAt: z.iso.datetime(),
  period: z.number().int().min(1).max(20),
  author: z.string().min(1).max(40),
};

export const matchEventSchema = z.discriminatedUnion('type', [
  z.object({ ...base, type: z.literal('shot'), payload: shotPayloadSchema }),
  z.object({ ...base, type: z.literal('free_throw'), payload: freeThrowPayloadSchema }),
  z.object({ ...base, type: z.literal('foul'), payload: foulPayloadSchema }),
  z.object({
    ...base,
    type: z.literal('bench_technical'),
    payload: z.object({ target: z.enum(['coach', 'bench']) }),
  }),
  z.object({
    ...base,
    type: z.literal('opponent_score'),
    payload: z.object({ points: z.union([z.literal(1), z.literal(2), z.literal(3)]) }),
  }),
  z.object({ ...base, type: z.literal('opponent_foul'), payload: z.object({}) }),
  /** The players on court: the starting five, or a new five set at any time. */
  z.object({
    ...base,
    type: z.literal('lineup'),
    payload: z.object({ playerIds: z.array(z.uuid()).min(1).max(ON_COURT) }),
  }),
  /**
   * A substitution: the time remaining in the period as typed by the coach, then the
   * players coming in and those going out (as many of each). Playing time comes from it.
   */
  z.object({
    ...base,
    type: z.literal('substitution'),
    payload: substitutionPayloadSchema,
  }),
  z.object({
    ...base,
    type: z.literal('timeout'),
    payload: z.object({ team: z.enum(['us', 'them']) }),
  }),
  /** "−1" on a score. Our adjustments never change shooting percentages. */
  z.object({
    ...base,
    type: z.literal('score_adjustment'),
    payload: z.object({ team: z.enum(['us', 'them']), delta: z.literal(-1) }),
  }),
  /** "−1" on fouls: the opponent's period count, or the last foul of one of our players. */
  z.object({
    ...base,
    type: z.literal('foul_adjustment'),
    payload: z.discriminatedUnion('team', [
      z.object({ team: z.literal('them') }),
      z.object({ team: z.literal('us'), playerId: z.uuid(), targetId: z.uuid() }),
    ]),
  }),
  z.object({
    ...base,
    type: z.literal('period_advance'),
    payload: z.object({ to: z.number().int().min(2).max(20) }),
  }),
  /** Cancels an event (which may itself be a void: that restores the original). */
  z.object({ ...base, type: z.literal('void'), payload: z.object({ targetId: z.uuid() }) }),
  /** Corrects fields of a shot, free throw, foul, timeout or substitution. */
  z.object({
    ...base,
    type: z.literal('amend'),
    payload: z.object({
      targetId: z.uuid(),
      patch: z
        .object({
          playerId: z.uuid(),
          x: point.x,
          y: point.y,
          made: z.union([z.boolean(), z.number().int().min(0).max(3)]),
          value: z.union([z.literal(2), z.literal(3)]),
          valueOverridden: z.boolean(),
          approximate: z.boolean(),
          attempted: z.number().int().min(1).max(3),
          kind: z.enum(FOUL_KINDS),
          team: z.enum(['us', 'them']),
          remaining: substitutionPayloadSchema.shape.remaining,
          inIds: playerIdsField,
          outIds: playerIdsField,
        })
        .partial(),
    }),
  }),
  z.object({ ...base, type: z.literal('match_end'), payload: z.object({}) }),
]);

export type MatchEvent = z.infer<typeof matchEventSchema>;
export type MatchEventType = MatchEvent['type'];
export type EventOf<T extends MatchEventType> = Extract<MatchEvent, { type: T }>;
export type ShotPayload = z.infer<typeof shotPayloadSchema>;
export type FreeThrowPayload = z.infer<typeof freeThrowPayloadSchema>;
export type FoulPayload = z.infer<typeof foulPayloadSchema>;
export type SubstitutionPayload = z.infer<typeof substitutionPayloadSchema>;

/** Event fields chosen by the caller; the store fills id, device, seq and time. */
export type NewMatchEvent = {
  [T in MatchEventType]: { type: T; payload: EventOf<T>['payload']; period: number };
}[MatchEventType];
