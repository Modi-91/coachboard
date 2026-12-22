import { parseTextToolCalls, textToolInstructions } from './text-tools';
import {
  ProviderError,
  type ChatProvider,
  type ProviderTurn,
  type ToolSpec,
  type Usage,
} from './types';

/**
 * One model call that must answer with one tool call: used by the jobs that are not a
 * conversation (match actions, game recap, player comment). Models without native tools
 * (some Ollama models) get the tool described in the instructions and answer in text.
 */
export interface OneToolRequest {
  provider: ChatProvider;
  instructions: string;
  /** Per-call context, usually delimited data. */
  context: string;
  user: string;
  spec: ToolSpec;
  maxOutputTokens: number;
  signal?: AbortSignal | undefined;
  /** Prefix of the ids given to text tool calls (debugging only). */
  idPrefix?: string;
}

export interface OneToolAnswer {
  /** The tool input, or null when the model answered in words only. */
  input: unknown;
  usage: Usage;
  model?: string | undefined;
}

export async function askForTool(request: OneToolRequest): Promise<OneToolAnswer> {
  const { provider, instructions, context, user, spec, maxOutputTokens, signal } = request;
  const call = (textMode: boolean) =>
    provider.complete({
      system: {
        instructions: textMode
          ? `${instructions}\n\n${textToolInstructions([spec])}`
          : instructions,
        context,
      },
      messages: [{ role: 'user', text: user }],
      tools: textMode ? [] : [spec],
      toolChoice: 'auto',
      maxOutputTokens,
      signal,
    });
  let turn: ProviderTurn;
  let textMode = false;
  try {
    turn = await call(false);
  } catch (error) {
    if (!(error instanceof ProviderError) || error.kind !== 'tools_unsupported') throw error;
    textMode = true;
    turn = await call(true);
  }
  const calls = textMode
    ? parseTextToolCalls(turn.text, request.idPrefix ?? 'tool')
    : turn.toolCalls;
  const found = calls.find((c) => c.name === spec.name);
  return { input: found ? found.input : null, usage: turn.usage, model: turn.model };
}
