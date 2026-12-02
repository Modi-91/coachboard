import { z } from 'zod';
import { applyArrows, ballPosition } from './ops';
import {
  ARROW_KINDS,
  PLAY_CATEGORIES,
  PLAY_SCHEMA_VERSION,
  type Arrow,
  type Play,
  type PlayStep,
  type PlayerToken,
  type TokenId,
} from './schema';
import { SPOT_NAMES, SPOTS, type SpotName } from './spots';

const PLAYER_LABELS = ['1', '2', '3', '4', '5', 'X1', 'X2', 'X3', 'X4', 'X5'] as const;
const OFFENSE_LABELS = ['1', '2', '3', '4', '5'] as const;
type PlayerLabel = (typeof PLAYER_LABELS)[number];

const toTokenId = (label: PlayerLabel): TokenId =>
  (label.startsWith('X') ? `d${label.slice(1)}` : `o${label}`) as TokenId;

/**
 * A play as a language model can write it: named spots instead of coordinates. The app
 * turns it into the playbook format (see draftToPlay). Also used for the starter templates.
 */
export const draftPlayInputSchema = z.object({
  name: z.string().trim().min(1).max(60),
  category: z.enum(PLAY_CATEGORIES),
  tags: z.array(z.string().trim().min(1).max(30)).max(6).default([]),
  description: z.string().max(600).default(''),
  instructions: z.string().max(1200).default(''),
  steps: z
    .array(
      z.object({
        note: z.string().max(200).default(''),
        positions: z
          .array(z.object({ player: z.enum(PLAYER_LABELS), spot: z.enum(SPOT_NAMES) }))
          .max(10)
          .default([])
          .describe('Step 1: every player on the floor. Later steps: only players moved by hand.'),
        ball: z.enum(OFFENSE_LABELS).optional().describe('Who has the ball (step 1).'),
        actions: z
          .array(
            z.object({
              type: z.enum(ARROW_KINDS),
              player: z.enum(PLAYER_LABELS),
              to_spot: z.enum(SPOT_NAMES).optional(),
              to_player: z.enum(OFFENSE_LABELS).optional(),
            }),
          )
          .max(8)
          .default([]),
      }),
    )
    .min(1)
    .max(8),
});
export type DraftPlayInput = z.infer<typeof draftPlayInputSchema>;

export class DraftError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DraftError';
  }
}

const spot = (name: SpotName) => ({ ...SPOTS[name] });

/** Converts a spot-based draft into a valid play. Throws DraftError with a readable reason. */
export function draftToPlay(
  input: DraftPlayInput,
  meta: { id: string; now: string; source: Play['source'] },
): Play {
  const steps: PlayStep[] = [];
  input.steps.forEach((draft, index) => {
    const id = `s${index + 1}`;
    const base: PlayStep =
      index === 0
        ? { id, note: '', players: [], ball: null, arrows: [] }
        : applyArrows(steps[index - 1]!, id);
    const players: PlayerToken[] = base.players.map((p) => ({ ...p }));
    for (const { player, spot: name } of draft.positions) {
      const tokenId = toTokenId(player);
      const existing = players.find((p) => p.id === tokenId);
      if (existing) Object.assign(existing, spot(name));
      else players.push({ id: tokenId, ...spot(name) });
    }
    if (players.length === 0) throw new DraftError(`Step ${index + 1}: no player on the floor.`);
    let ball = base.ball;
    if (draft.ball) {
      const holder = players.find((p) => p.id === toTokenId(draft.ball!));
      if (!holder)
        throw new DraftError(
          `Step ${index + 1}: player ${draft.ball} has the ball but is not on the floor.`,
        );
      ball = { x: holder.x, y: holder.y, holder: holder.id };
    } else if (index === 0) {
      const first = players.find((p) => p.id.startsWith('o'));
      ball = first ? { x: first.x, y: first.y, holder: first.id } : null;
    } else if (ball?.holder) {
      const holder = players.find((p) => p.id === ball!.holder);
      ball = holder ? { x: holder.x, y: holder.y, holder: holder.id } : { ...ball, holder: null };
    }
    const arrows: Arrow[] = draft.actions.map((action, a) => {
      const from = players.find((p) => p.id === toTokenId(action.player));
      if (!from)
        throw new DraftError(`Step ${index + 1}: player ${action.player} is not on the floor.`);
      let to;
      if (action.to_player) {
        const target = players.find((p) => p.id === toTokenId(action.to_player!));
        if (!target)
          throw new DraftError(
            `Step ${index + 1}: player ${action.to_player} is not on the floor.`,
          );
        if (action.type === 'screen') {
          // A screen is set next to the teammate, on the screener's side.
          const d = Math.hypot(from.x - target.x, from.y - target.y) || 1;
          to = {
            x: target.x + ((from.x - target.x) / d) * 0.8,
            y: target.y + ((from.y - target.y) / d) * 0.8,
          };
        } else {
          to = { x: target.x, y: target.y };
        }
      } else if (action.to_spot) {
        to = spot(action.to_spot);
      } else {
        throw new DraftError(`Step ${index + 1}, action ${a + 1}: give to_spot or to_player.`);
      }
      if (action.type === 'pass' && ball?.holder !== from.id) {
        throw new DraftError(`Step ${index + 1}: player ${action.player} passes without the ball.`);
      }
      return { id: `a${index + 1}_${a + 1}`, kind: action.type, from: from.id, to };
    });
    if (ball && !ball.holder) {
      const at = ballPosition(ball, players);
      ball = { ...ball, ...at };
    }
    steps.push({ id, note: draft.note, players, ball, arrows });
  });
  return {
    schema_version: PLAY_SCHEMA_VERSION,
    id: meta.id,
    name: input.name,
    category: input.category,
    tags: input.tags,
    description: input.description,
    instructions: input.instructions,
    court: 'half',
    steps,
    source: meta.source,
    created_at: meta.now,
    updated_at: meta.now,
  };
}
