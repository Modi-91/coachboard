import { z } from 'zod';
import { wrapContext } from '../agent/delimit';
import { MATCH_ACTIONS_PROMPT } from '../agent/prompts/match-actions';
import { parseTextToolCalls, textToolInstructions } from '../agent/text-tools';
import {
  ProviderError,
  ZERO_USAGE,
  type ChatProvider,
  type ProviderErrorKind,
  type ProviderTurn,
  type ToolSpec,
  type Usage,
} from '../agent/types';
import type { MatchState } from '../match/replay';
import type { Match } from '../schemas/match';
import { matchActionSchema, type MatchAction } from './actions';
import { parsePhrase } from './parse';
import { planActions, type PlannedAction } from './plan';

/**
 * The match agent: one entry point that turns a sentence into proposed match actions.
 * The local parser answers first (instant, offline); the AI is asked only for what it did
 * not understand, and only when a provider is available. Either way the result is a
 * proposal checked by the match rules: nothing is recorded until the coach confirms.
 */

export const PROPOSE_MATCH_ACTIONS = 'propose_match_actions';

export const proposeMatchActionsInput = z.object({
  actions: z.array(matchActionSchema).max(10),
  not_understood: z
    .array(z.string().max(200))
    .max(10)
    .optional()
    .describe('Parts of the sentence that are not match actions or are too unclear.'),
});

export function proposeMatchActionsSpec(): ToolSpec {
  const parameters = z.toJSONSchema(proposeMatchActionsInput) as Record<string, unknown>;
  delete parameters.$schema;
  return {
    name: PROPOSE_MATCH_ACTIONS,
    description:
      'Proposes the match actions contained in the coach sentence. Nothing is recorded: ' +
      'the coach confirms each action. Put unclear parts in not_understood.',
    parameters,
  };
}

export interface InterpretOptions {
  text: string;
  match: Pick<Match, 'players' | 'format'>;
  state: MatchState;
  /** The coach's AI, or null when there is none (offline, no key): local parser only. */
  provider?: ChatProvider | null;
  /** GDPR option: the AI only gets jersey numbers. */
  anonymize?: boolean;
  signal?: AbortSignal;
}

export interface Interpretation {
  /** Who understood the sentence: the local parser, the AI, or nobody. */
  source: 'local' | 'ai' | 'none';
  actions: PlannedAction[];
  /** Parts nobody turned into an action. */
  notUnderstood: string[];
  /** Why the AI could not help, when it was asked and failed. */
  aiError?: ProviderErrorKind;
  usage: Usage;
}

/** The game as the match agent sees it: jerseys, who is on court, period, score. */
export function matchActionsContext(
  match: Pick<Match, 'players'>,
  state: MatchState,
  anonymize = false,
): string {
  const onCourt = new Set(state.onCourt ?? []);
  return [
    'Live game context:',
    wrapContext({
      period: state.period,
      score: state.score,
      lineups_recorded: state.onCourt !== null,
      players: match.players.map((p) => {
        const line = state.players.find((l) => l.playerId === p.playerId);
        return {
          jersey: p.jersey,
          ...(anonymize ? {} : { name: `${p.firstName} ${p.lastName}` }),
          on_court: state.onCourt === null ? null : onCourt.has(p.playerId),
          fouled_out: line?.status === 'fouled_out',
        };
      }),
    }),
  ].join('\n');
}

async function askModel(
  provider: ChatProvider,
  text: string,
  context: string,
  signal: AbortSignal | undefined,
): Promise<{ input: unknown; usage: Usage } | { input: null; usage: Usage }> {
  const spec = proposeMatchActionsSpec();
  const request = (textMode: boolean) =>
    provider.complete({
      system: {
        instructions: textMode
          ? `${MATCH_ACTIONS_PROMPT}\n\n${textToolInstructions([spec])}`
          : MATCH_ACTIONS_PROMPT,
        context,
      },
      messages: [{ role: 'user', text }],
      tools: textMode ? [] : [spec],
      toolChoice: 'auto',
      maxOutputTokens: 1_500,
      signal,
    });
  let turn: ProviderTurn;
  let textMode = false;
  try {
    turn = await request(false);
  } catch (error) {
    if (!(error instanceof ProviderError) || error.kind !== 'tools_unsupported') throw error;
    textMode = true;
    turn = await request(true);
  }
  const calls = textMode ? parseTextToolCalls(turn.text, 'match') : turn.toolCalls;
  const call = calls.find((c) => c.name === PROPOSE_MATCH_ACTIONS);
  return { input: call ? call.input : null, usage: turn.usage };
}

export async function interpretPhrase(options: InterpretOptions): Promise<Interpretation> {
  const { text, match, state, provider, anonymize = false, signal } = options;
  const ctx = { match, state };
  const local = parsePhrase(text);
  const localResult = (aiError?: ProviderErrorKind): Interpretation => ({
    source: local.actions.length > 0 ? 'local' : 'none',
    actions: planActions(local.actions, ctx),
    notUnderstood: local.unparsed,
    ...(aiError ? { aiError } : {}),
    usage: ZERO_USAGE,
  });

  if ((local.unparsed.length === 0 && local.actions.length > 0) || !provider) return localResult();

  let answer: Awaited<ReturnType<typeof askModel>>;
  try {
    answer = await askModel(provider, text, matchActionsContext(match, state, anonymize), signal);
  } catch (error) {
    if (error instanceof ProviderError && error.kind === 'aborted') throw error;
    return localResult(error instanceof ProviderError ? error.kind : 'unknown');
  }
  // The model answered in words without proposing anything: keep what the parser found.
  if (answer.input === null) return { ...localResult(), usage: answer.usage };
  const parsed = proposeMatchActionsInput.safeParse(answer.input);
  if (!parsed.success) return { ...localResult('bad_request'), usage: answer.usage };
  const actions: MatchAction[] = parsed.data.actions;
  return {
    source: actions.length > 0 ? 'ai' : 'none',
    actions: planActions(actions, ctx),
    notUnderstood: parsed.data.not_understood ?? (actions.length > 0 ? [] : [text]),
    usage: answer.usage,
  };
}
