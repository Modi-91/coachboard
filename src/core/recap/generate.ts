import { z } from 'zod';
import type { AgentContext } from '../agent/context';
import { wrapContext } from '../agent/delimit';
import { unsourcedNumbers } from '../agent/numbers';
import { askForTool } from '../agent/oneshot';
import {
  MATCH_RECAP_PROMPT,
  MATCH_RECAP_PROMPT_VERSION,
  PLAYER_COMMENT_PROMPT,
} from '../agent/prompts/match-recap';
import { executeTool } from '../agent/tools';
import type { ChatProvider, ToolSpec, Usage } from '../agent/types';
import type { MatchRecap } from '../schemas/recap';

/**
 * The after-game jobs of the AI: the recap of a game and the comment on a player's
 * progression. Both read the same data as the assistant's tools (so the figures are the
 * ones the coach sees), make one model call that must answer with one tool, and check
 * every figure of the answer against that data.
 */

export type RecapLanguage = 'fr' | 'en';

/** Why no text came back although the provider answered. */
export class RecapError extends Error {
  readonly code: 'NO_DATA' | 'NO_ANSWER' | 'BAD_ANSWER';
  constructor(code: RecapError['code'], message: string = code) {
    super(message);
    this.name = 'RecapError';
    this.code = code;
  }
}

const languageLine = (language: RecapLanguage) =>
  language === 'fr' ? 'Write in French.' : 'Write in English.';

function specOf(name: string, description: string, input: z.ZodType): ToolSpec {
  const parameters = z.toJSONSchema(input) as Record<string, unknown>;
  delete parameters.$schema;
  return { name, description, parameters };
}

function readTool(ctx: AgentContext, name: string, input: unknown): unknown {
  const result = executeTool(name, input, ctx);
  if (!result.ok) throw new RecapError('NO_DATA', result.error);
  return result.output.data;
}

// ------------------------------------------------------------------ game recap

export const WRITE_MATCH_RECAP = 'write_match_recap';

export const writeMatchRecapInput = z.object({
  verdict: z.string().min(1).max(500),
  key_points: z.array(z.string().min(1).max(400)).min(1).max(5),
  training_priorities: z.array(z.string().min(1).max(400)).min(1).max(3),
});

export function writeMatchRecapSpec(): ToolSpec {
  return specOf(
    WRITE_MATCH_RECAP,
    'Gives the coach the recap of the game: a verdict, 3 to 5 key points citing figures, ' +
      'and 1 to 3 training priorities.',
    writeMatchRecapInput,
  );
}

export interface RecapRequest {
  ctx: AgentContext;
  matchId: string;
  provider: ChatProvider;
  language: RecapLanguage;
  signal?: AbortSignal | undefined;
  now?: Date;
}

export interface RecapResult {
  recap: MatchRecap;
  usage: Usage;
}

/** The data the recap is written from: the game, and the team's recent games. */
export function recapEvidence(ctx: AgentContext, matchId: string) {
  const game = readTool(ctx, 'get_match_summary', { match_id: matchId.slice(0, 8) });
  let recent: unknown = null;
  try {
    recent = readTool(ctx, 'get_team_stats', { last_n_games: 5 });
  } catch {
    // No completed game besides this one: the recap does without comparison.
  }
  return { game, recent };
}

export async function generateRecap(request: RecapRequest): Promise<RecapResult> {
  const { ctx, matchId, provider, language, signal } = request;
  const { game, recent } = recapEvidence(ctx, matchId);
  const context = ['Game data:', wrapContext({ game, recent_team_stats: recent })].join('\n');
  const answer = await askForTool({
    provider,
    instructions: MATCH_RECAP_PROMPT,
    context,
    user: `Write the recap of this game. ${languageLine(language)}`,
    spec: writeMatchRecapSpec(),
    maxOutputTokens: 1_500,
    signal,
    idPrefix: 'recap',
  });
  if (answer.input === null) throw new RecapError('NO_ANSWER');
  const parsed = writeMatchRecapInput.safeParse(answer.input);
  if (!parsed.success) throw new RecapError('BAD_ANSWER', parsed.error.message);
  const { verdict, key_points, training_priorities } = parsed.data;
  const text = [verdict, ...key_points, ...training_priorities].join('\n');
  return {
    recap: {
      verdict: verdict.trim(),
      keyPoints: key_points.map((p) => p.trim()).filter(Boolean),
      priorities: training_priorities.map((p) => p.trim()).filter(Boolean),
      language,
      generatedAt: (request.now ?? new Date()).toISOString(),
      ...(answer.model ? { model: answer.model.slice(0, 120) } : {}),
      promptVersion: MATCH_RECAP_PROMPT_VERSION,
      unsourced: unsourcedNumbers(text, [context]).slice(0, 30),
    },
    usage: answer.usage,
  };
}

// ------------------------------------------------------------ player comment

export const WRITE_PLAYER_COMMENT = 'write_player_comment';

export const writePlayerCommentInput = z.object({
  comment: z.string().min(1).max(1_200),
});

export function writePlayerCommentSpec(): ToolSpec {
  return specOf(
    WRITE_PLAYER_COMMENT,
    "Gives the coach a short comment on the player's progression, citing figures.",
    writePlayerCommentInput,
  );
}

export interface PlayerComment {
  text: string;
  unsourced: string[];
  games: number;
}

export interface PlayerCommentRequest {
  ctx: AgentContext;
  playerId: string;
  /** Games followed, most recent (default 10). */
  lastN?: number;
  provider: ChatProvider;
  language: RecapLanguage;
  signal?: AbortSignal | undefined;
}

export async function generatePlayerComment(
  request: PlayerCommentRequest,
): Promise<{ comment: PlayerComment; usage: Usage }> {
  const { ctx, playerId, provider, language, signal } = request;
  const progress = readTool(ctx, 'get_player_progress', {
    player: playerId,
    last_n_games: request.lastN ?? 10,
  }) as { games: number };
  if (progress.games === 0) throw new RecapError('NO_DATA', 'No completed game for this player.');
  const context = ['Player progression:', wrapContext(progress)].join('\n');
  const answer = await askForTool({
    provider,
    instructions: PLAYER_COMMENT_PROMPT,
    context,
    user: `Comment on this player's progression. ${languageLine(language)}`,
    spec: writePlayerCommentSpec(),
    maxOutputTokens: 800,
    signal,
    idPrefix: 'comment',
  });
  if (answer.input === null) throw new RecapError('NO_ANSWER');
  const parsed = writePlayerCommentInput.safeParse(answer.input);
  if (!parsed.success) throw new RecapError('BAD_ANSWER', parsed.error.message);
  const text = parsed.data.comment.trim();
  return {
    comment: { text, unsourced: unsourcedNumbers(text, [context]), games: progress.games },
    usage: answer.usage,
  };
}
