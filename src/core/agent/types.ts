/**
 * Provider-neutral shapes shared by the agent loop and every AI provider.
 * The loop only ever sees these; each provider converts them to its own wire format.
 */

export type JsonSchema = Record<string, unknown>;

/** A tool as sent to a provider: name, description and JSON schema of its input. */
export interface ToolSpec {
  name: string;
  description: string;
  parameters: JsonSchema;
}

export interface ToolCall {
  /** Provider-issued id, echoed back with the result. */
  id: string;
  name: string;
  input: unknown;
}

export interface ToolResultMessage {
  callId: string;
  name: string;
  /** Delimited data block (see delimit.ts), never raw instructions. */
  content: string;
  isError: boolean;
}

export type AgentMessage =
  | { role: 'user'; text: string }
  | {
      role: 'assistant';
      text: string;
      toolCalls: ToolCall[];
      /** The provider's own message, replayed unchanged (Anthropic thinking blocks). */
      native?: unknown;
    }
  | { role: 'tool'; results: ToolResultMessage[] };

export interface Usage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}

export const ZERO_USAGE: Usage = {
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
};

export function addUsage(a: Usage, b: Usage): Usage {
  return {
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    cacheReadTokens: a.cacheReadTokens + b.cacheReadTokens,
    cacheWriteTokens: a.cacheWriteTokens + b.cacheWriteTokens,
  };
}

export function totalTokens(usage: Usage): number {
  return usage.inputTokens + usage.outputTokens + usage.cacheReadTokens + usage.cacheWriteTokens;
}

export interface ProviderRequest {
  /** Stable instructions (cacheable) and the per-conversation context (date, team). */
  system: { instructions: string; context: string };
  messages: AgentMessage[];
  tools: ToolSpec[];
  /** "none" forces a final text answer (last allowed step). */
  toolChoice: 'auto' | 'none';
  maxOutputTokens: number;
  signal?: AbortSignal;
  /** Streamed answer text, when the provider streams. */
  onText?: (delta: string) => void;
}

export type StopReason = 'end' | 'tool_use' | 'max_tokens' | 'refusal' | 'other';

export interface ProviderTurn {
  text: string;
  toolCalls: ToolCall[];
  stopReason: StopReason;
  usage: Usage;
  native?: unknown;
  /** Model that actually answered, when the provider says so. */
  model?: string;
}

export type ProviderErrorKind =
  | 'invalid_key'
  | 'cors'
  | 'unreachable'
  | 'mixed_content'
  | 'rate_limit'
  | 'model_not_found'
  | 'tools_unsupported'
  | 'bad_request'
  | 'server'
  | 'aborted'
  | 'unknown';

/** A provider failure, sorted into a kind the interface can explain in plain words. */
export class ProviderError extends Error {
  readonly kind: ProviderErrorKind;
  readonly status: number | undefined;

  constructor(kind: ProviderErrorKind, message: string = kind, status?: number) {
    super(message);
    this.name = 'ProviderError';
    this.kind = kind;
    this.status = status;
  }
}

export interface ConnectionCheck {
  /** Models the provider lists (may be empty when it does not list them). */
  models: string[];
  /** Whether the configured model is among them (null when unknown). */
  modelFound: boolean | null;
}

export interface ChatProvider {
  complete(request: ProviderRequest): Promise<ProviderTurn>;
  testConnection(signal?: AbortSignal): Promise<ConnectionCheck>;
}
