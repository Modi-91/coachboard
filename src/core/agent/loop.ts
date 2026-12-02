import type { AgentContext } from './context';
import { wrapToolResult } from './delimit';
import { buildContext } from './prompt';
import { SYSTEM_PROMPT } from './prompts/system-prompt';
import {
  parseTextToolCalls,
  stripToolCalls,
  textToolInstructions,
  toTextMessages,
} from './text-tools';
import { AGENT_TOOLS, executeTool, toolSpecs, type AgentTool, type ToolOutput } from './tools';
import {
  addUsage,
  ProviderError,
  totalTokens,
  ZERO_USAGE,
  type AgentMessage,
  type ChatProvider,
  type ProviderTurn,
  type ToolResultMessage,
  type Usage,
} from './types';

export type ToolMode = 'native' | 'text';

export interface AgentLimits {
  /** Model turns that may call tools; the next turn must answer. */
  maxSteps: number;
  /** Token budget of the whole conversation (input + output). */
  maxTotalTokens: number;
  /** Cap of each model response. */
  maxOutputTokens: number;
}

export const DEFAULT_LIMITS: AgentLimits = {
  maxSteps: 8,
  maxTotalTokens: 150_000,
  maxOutputTokens: 8_000,
};

/** One tool call, as shown to the coach. `ref` is the number the answer cites: [ref]. */
export interface AgentStep {
  ref: number;
  callId: string;
  name: string;
  input: unknown;
  status: 'running' | 'done' | 'error';
  output?: ToolOutput;
  error?: string;
}

export type AgentEvent =
  | { type: 'text'; delta: string }
  | { type: 'turn'; usage: Usage; model?: string | undefined }
  | { type: 'step'; step: AgentStep }
  | { type: 'tool_mode'; mode: ToolMode };

export type AgentStop = 'answered' | 'max_steps' | 'token_budget' | 'refusal' | 'max_tokens';

export interface AgentRun {
  answer: string;
  stop: AgentStop;
  steps: AgentStep[];
  /** Full history, to continue the conversation. */
  messages: AgentMessage[];
  usage: Usage;
  toolMode: ToolMode;
  /** What the model was given, to check that the answer's figures come from somewhere. */
  evidence: string[];
  model?: string | undefined;
}

export interface RunAgentOptions {
  provider: ChatProvider;
  ctx: AgentContext;
  /** The coach's interface language ("fr", "en"): the answer is written in it. */
  language: string;
  question: string;
  history?: AgentMessage[];
  limits?: AgentLimits;
  toolMode?: ToolMode;
  /** Ref of the first tool call of this run (refs keep counting across a conversation). */
  firstRef?: number;
  tools?: readonly AgentTool[];
  signal?: AbortSignal;
  onEvent?: (event: AgentEvent) => void;
}

/**
 * The agent loop, identical for every provider: ask the model, run the tools it calls on
 * the device's data, give the results back as delimited data, until it answers or a limit
 * is reached. On the last allowed turn, tools are switched off so the model must answer.
 */
export async function runAgent(options: RunAgentOptions): Promise<AgentRun> {
  const {
    provider,
    ctx,
    language,
    question,
    limits = DEFAULT_LIMITS,
    tools = AGENT_TOOLS,
    signal,
    onEvent = () => {},
  } = options;
  const specs = toolSpecs(tools);
  const context = buildContext(ctx, language);
  const messages: AgentMessage[] = [...(options.history ?? []), { role: 'user', text: question }];
  const steps: AgentStep[] = [];
  const evidence = [context, question];
  let mode: ToolMode = options.toolMode ?? 'native';
  let usage = ZERO_USAGE;
  let nextRef = options.firstRef ?? 1;
  let model: string | undefined;

  const finish = (answer: string, stop: AgentStop): AgentRun => ({
    answer,
    stop,
    steps,
    messages,
    usage,
    toolMode: mode,
    evidence,
    model,
  });

  for (let turn = 1; ; turn += 1) {
    if (signal?.aborted) throw new ProviderError('aborted');
    if (turn > limits.maxSteps + 1) return finish('', 'max_steps');
    if (totalTokens(usage) >= limits.maxTotalTokens) return finish('', 'token_budget');
    const finalTurn = turn === limits.maxSteps + 1;

    let result: ProviderTurn;
    try {
      result = await provider.complete({
        system: {
          instructions:
            mode === 'text' ? `${SYSTEM_PROMPT}\n\n${textToolInstructions(specs)}` : SYSTEM_PROMPT,
          context,
        },
        messages: mode === 'text' ? toTextMessages(messages, finalTurn) : messages,
        tools: mode === 'text' ? [] : specs,
        toolChoice: finalTurn ? 'none' : 'auto',
        maxOutputTokens: limits.maxOutputTokens,
        signal,
        onText: mode === 'native' ? (delta) => onEvent({ type: 'text', delta }) : undefined,
      });
    } catch (error) {
      // Fallback for models without (good) tool support: same loop, tools described in text.
      if (
        error instanceof ProviderError &&
        error.kind === 'tools_unsupported' &&
        mode === 'native'
      ) {
        mode = 'text';
        onEvent({ type: 'tool_mode', mode });
        turn -= 1;
        continue;
      }
      throw error;
    }

    usage = addUsage(usage, result.usage);
    model = result.model ?? model;
    onEvent({ type: 'turn', usage, model });

    const calls =
      mode === 'text'
        ? finalTurn
          ? []
          : parseTextToolCalls(result.text, `call_${turn}`)
        : result.toolCalls;
    messages.push({
      role: 'assistant',
      text: result.text,
      toolCalls: calls,
      native: result.native,
    });
    const text = mode === 'text' ? stripToolCalls(result.text) : result.text;

    if (result.stopReason === 'refusal') return finish(text, 'refusal');
    if (calls.length === 0) {
      return finish(text, result.stopReason === 'max_tokens' ? 'max_tokens' : 'answered');
    }

    const results: ToolResultMessage[] = [];
    for (const call of calls) {
      const step: AgentStep = {
        ref: nextRef,
        callId: call.id,
        name: call.name,
        input: call.input,
        status: 'running',
      };
      nextRef += 1;
      steps.push(step);
      onEvent({ type: 'step', step: { ...step } });
      const execution = executeTool(call.name, call.input, ctx);
      const payload = execution.ok ? execution.output.data : { error: execution.error };
      const content = wrapToolResult(call.name || 'unknown', step.ref, payload);
      evidence.push(content, JSON.stringify(call.input ?? {}));
      results.push({ callId: call.id, name: call.name, content, isError: !execution.ok });
      if (execution.ok) {
        step.status = 'done';
        step.output = execution.output;
      } else {
        step.status = 'error';
        step.error = execution.error;
      }
      onEvent({ type: 'step', step: { ...step } });
    }
    messages.push({ role: 'tool', results });
  }
}
