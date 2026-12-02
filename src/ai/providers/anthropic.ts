import Anthropic from '@anthropic-ai/sdk';
import {
  ProviderError,
  type AgentMessage,
  type ChatProvider,
  type ConnectionCheck,
  type ProviderRequest,
  type ProviderTurn,
  type StopReason,
} from '@/core/agent';
import { statusError } from './http';

export type Effort = 'low' | 'medium' | 'high';

export interface AnthropicOptions {
  apiKey: string;
  model: string;
  effort: Effort;
}

function toParams(messages: readonly AgentMessage[]): Anthropic.MessageParam[] {
  return messages.map((message): Anthropic.MessageParam => {
    if (message.role === 'user') return { role: 'user', content: message.text };
    if (message.role === 'assistant') {
      // Replay Claude's own content unchanged: thinking blocks must come back as they were.
      if (Array.isArray(message.native)) {
        return { role: 'assistant', content: message.native as Anthropic.ContentBlockParam[] };
      }
      const content: Anthropic.ContentBlockParam[] = [];
      if (message.text) content.push({ type: 'text', text: message.text });
      for (const call of message.toolCalls) {
        content.push({ type: 'tool_use', id: call.id, name: call.name, input: call.input ?? {} });
      }
      return { role: 'assistant', content };
    }
    // Every result of a turn goes back in one user message.
    return {
      role: 'user',
      content: message.results.map((result) => ({
        type: 'tool_result' as const,
        tool_use_id: result.callId,
        content: result.content,
        is_error: result.isError,
      })),
    };
  });
}

function stopReason(reason: Anthropic.StopReason | null): StopReason {
  switch (reason) {
    case 'end_turn':
    case 'stop_sequence':
      return 'end';
    case 'tool_use':
      return 'tool_use';
    case 'max_tokens':
    case 'model_context_window_exceeded':
      return 'max_tokens';
    case 'refusal':
      return 'refusal';
    default:
      return 'other';
  }
}

/** SDK errors, sorted into the kinds the interface explains. */
function toProviderError(error: unknown): unknown {
  if (error instanceof ProviderError) return error;
  if (error instanceof Anthropic.APIUserAbortError) return new ProviderError('aborted');
  if (error instanceof Anthropic.APIConnectionError) {
    // The Anthropic API accepts browser calls: a connection error means no network.
    return new ProviderError('unreachable', error.message);
  }
  if (error instanceof Anthropic.APIError && typeof error.status === 'number') {
    const body = error.error as { error?: { message?: string } } | undefined;
    return statusError(error.status, body?.error?.message ?? error.message);
  }
  return error;
}

/**
 * Claude, called straight from the browser with the coach's own key (the SDK then sends
 * the "anthropic-dangerous-direct-browser-access" header). Thinking is adaptive (the
 * default of current models), effort is configurable, the stable prefix is cached.
 */
export function createAnthropicProvider(options: AnthropicOptions): ChatProvider {
  const client = new Anthropic({
    apiKey: options.apiKey,
    dangerouslyAllowBrowser: true,
    maxRetries: 2,
  });

  return {
    async complete(request: ProviderRequest): Promise<ProviderTurn> {
      try {
        const stream = client.messages.stream(
          {
            model: options.model,
            max_tokens: request.maxOutputTokens,
            // Stable instructions first, then the conversation context: the prefix stays cacheable.
            system: [
              { type: 'text', text: request.system.instructions },
              { type: 'text', text: request.system.context },
            ],
            tools: request.tools.map((tool) => ({
              name: tool.name,
              description: tool.description,
              input_schema: tool.parameters as Anthropic.Tool.InputSchema,
            })),
            tool_choice: { type: request.toolChoice },
            messages: toParams(request.messages),
            output_config: { effort: options.effort },
            cache_control: { type: 'ephemeral' },
          },
          { signal: request.signal },
        );
        if (request.onText) stream.on('text', request.onText);
        const message = await stream.finalMessage();
        return {
          text: message.content
            .filter((block): block is Anthropic.TextBlock => block.type === 'text')
            .map((block) => block.text)
            .join(''),
          toolCalls: message.content
            .filter((block): block is Anthropic.ToolUseBlock => block.type === 'tool_use')
            .map((block) => ({ id: block.id, name: block.name, input: block.input })),
          stopReason: stopReason(message.stop_reason),
          usage: {
            inputTokens: message.usage.input_tokens,
            outputTokens: message.usage.output_tokens,
            cacheReadTokens: message.usage.cache_read_input_tokens ?? 0,
            cacheWriteTokens: message.usage.cache_creation_input_tokens ?? 0,
          },
          native: message.content,
          model: message.model,
        };
      } catch (error) {
        throw toProviderError(error);
      }
    },

    async testConnection(signal?: AbortSignal): Promise<ConnectionCheck> {
      try {
        // Free call: checks the key and that the model exists.
        await client.models.retrieve(options.model, {}, { signal });
        return { models: [options.model], modelFound: true };
      } catch (error) {
        const mapped = toProviderError(error);
        if (mapped instanceof ProviderError && mapped.kind === 'model_not_found') {
          return { models: [], modelFound: false };
        }
        throw mapped;
      }
    },
  };
}
