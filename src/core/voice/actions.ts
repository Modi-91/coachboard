import { z } from 'zod';
import { JERSEY_PATTERN } from '../schemas/team';
import { FOUL_KINDS } from '../schemas/match';
import { SHOT_ZONES } from '../stats/zones';

/**
 * A match action understood from a sentence, before it becomes an event. Players are
 * given by their jersey number for this game: it is what the coach says on the bench.
 * The same schema validates what the local parser and the AI produce.
 */
const jersey = z.string().trim().regex(JERSEY_PATTERN);

export const matchActionSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('shot'),
    jersey,
    made: z.boolean(),
    /** Missing when the sentence does not say it (e.g. "23 scores"). */
    value: z.union([z.literal(2), z.literal(3)]).optional(),
    /** Where the shot was taken, when the sentence says it ("from the left corner"). */
    zone: z.enum(SHOT_ZONES).optional(),
  }),
  z.object({
    type: z.literal('free_throw'),
    jersey,
    attempted: z.number().int().min(1).max(3),
    made: z.number().int().min(0).max(3),
  }),
  z.object({ type: z.literal('foul'), jersey, kind: z.enum(FOUL_KINDS) }),
  z.object({ type: z.literal('bench_technical'), target: z.enum(['coach', 'bench']) }),
  z.object({
    type: z.literal('opponent_score'),
    points: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  }),
  z.object({ type: z.literal('opponent_foul') }),
  z.object({
    type: z.literal('substitution'),
    in: z.array(jersey).max(5),
    out: z.array(jersey).max(5),
    /** Seconds left in the period, when the sentence gives the time ("at 4:30"). */
    remaining: z.number().int().min(0).max(1800).optional(),
  }),
  z.object({ type: z.literal('timeout'), team: z.enum(['us', 'them']) }),
  z.object({ type: z.literal('undo') }),
]);

export type MatchAction = z.infer<typeof matchActionSchema>;
export type MatchActionType = MatchAction['type'];
