import { z } from 'zod';

/**
 * Playbook file format. Versioned on purpose (schema_version): it is stored on the device,
 * exported to files, and produced by the agent's draft_play tool. Snake case, like the
 * agent's tools, so that the model reads and writes the same shape.
 *
 * Coordinates are court metres, as everywhere in the app: x from -7.5 to 7.5 (sidelines),
 * y from 0 (baseline under our basket) to 14 (half-court line), up to 28 on a full court.
 */
export const PLAY_SCHEMA_VERSION = 1;

export const PLAY_CATEGORIES = [
  'half_court_offense',
  'fast_break',
  'man_defense',
  'zone_defense',
  'press',
  'inbound',
  'other',
] as const;
export type PlayCategory = (typeof PLAY_CATEGORIES)[number];

export const ARROW_KINDS = ['move', 'pass', 'dribble', 'screen'] as const;
export type ArrowKind = (typeof ARROW_KINDS)[number];

export const OFFENSE_IDS = ['o1', 'o2', 'o3', 'o4', 'o5'] as const;
export const DEFENSE_IDS = ['d1', 'd2', 'd3', 'd4', 'd5'] as const;
export const TOKEN_IDS = [...OFFENSE_IDS, ...DEFENSE_IDS] as const;
export type TokenId = (typeof TOKEN_IDS)[number];

export const isOffense = (id: TokenId) => id.startsWith('o');
/** "o3" -> "3", "d2" -> "X2". */
export const tokenLabel = (id: TokenId) => (isOffense(id) ? id.slice(1) : `X${id.slice(1)}`);

const coordinate = z.number().finite();
export const pointSchema = z.object({
  x: coordinate.min(-8.5).max(8.5),
  y: coordinate.min(-1).max(29),
});
export type PlayPoint = z.infer<typeof pointSchema>;

export const playerTokenSchema = pointSchema.extend({ id: z.enum(TOKEN_IDS) });
export type PlayerToken = z.infer<typeof playerTokenSchema>;

/** The ball sits with a player (holder) or alone on the floor (x, y). */
export const ballSchema = pointSchema.extend({ holder: z.enum(TOKEN_IDS).nullable() });
export type Ball = z.infer<typeof ballSchema>;

/** An action that starts at a player and ends at a point (applied when moving to the next step). */
export const arrowSchema = z.object({
  id: z.string().min(1).max(40),
  kind: z.enum(ARROW_KINDS),
  from: z.enum(TOKEN_IDS),
  to: pointSchema,
});
export type Arrow = z.infer<typeof arrowSchema>;

export const playStepSchema = z.object({
  id: z.string().min(1).max(40),
  note: z.string().max(300).default(''),
  players: z.array(playerTokenSchema).max(10),
  ball: ballSchema.nullable(),
  arrows: z.array(arrowSchema).max(30),
});
export type PlayStep = z.infer<typeof playStepSchema>;

export const playSchema = z
  .object({
    schema_version: z.literal(PLAY_SCHEMA_VERSION),
    id: z.uuid(),
    name: z.string().trim().min(1).max(60),
    category: z.enum(PLAY_CATEGORIES),
    tags: z.array(z.string().trim().min(1).max(30)).max(10).default([]),
    description: z.string().max(1000).default(''),
    instructions: z.string().max(2000).default(''),
    court: z.enum(['half', 'full']).default('half'),
    steps: z.array(playStepSchema).min(1).max(20),
    source: z.enum(['coach', 'template', 'assistant', 'import']).default('coach'),
    created_at: z.iso.datetime(),
    updated_at: z.iso.datetime(),
  })
  .superRefine((play, ctx) => {
    play.steps.forEach((step, s) => {
      const ids = new Set<string>();
      step.players.forEach((token, t) => {
        if (ids.has(token.id)) {
          ctx.addIssue({
            code: 'custom',
            message: 'DUPLICATE_TOKEN',
            path: ['steps', s, 'players', t],
          });
        }
        ids.add(token.id);
      });
      step.arrows.forEach((arrow, a) => {
        if (!ids.has(arrow.from)) {
          ctx.addIssue({
            code: 'custom',
            message: 'ARROW_FROM_UNKNOWN_PLAYER',
            path: ['steps', s, 'arrows', a],
          });
        }
      });
      if (step.ball?.holder && !ids.has(step.ball.holder)) {
        ctx.addIssue({
          code: 'custom',
          message: 'BALL_HOLDER_UNKNOWN',
          path: ['steps', s, 'ball'],
        });
      }
    });
  });
export type Play = z.infer<typeof playSchema>;

/** What an exported .json file contains. */
export const PLAY_FILE_FORMAT = 'coachboard-play';
export const playFileSchema = z.object({
  format: z.literal(PLAY_FILE_FORMAT),
  schema_version: z.literal(PLAY_SCHEMA_VERSION),
  plays: z.array(playSchema).min(1).max(200),
});
export type PlayFile = z.infer<typeof playFileSchema>;
