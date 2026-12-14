import {
  ZERO_USAGE,
  type AgentMessage,
  type ChatProvider,
  type ConnectionCheck,
  type ProviderRequest,
  type ProviderTurn,
  type StopReason,
  type ToolCall,
} from '@/core/agent';
import { providerFetch } from './http';

export interface OpenAiCompatibleOptions {
  /** e.g. https://api.openai.com/v1, http://localhost:11434/v1 */
  baseUrl: string;
  apiKey: string;
  model: string;
  /** OpenAI's newer models want max_completion_tokens; most compatible servers want max_tokens. */
  tokenParam: 'max_tokens' | 'max_completion_tokens';
}

interface WireToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

type WireMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: WireToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string };

interface ChatCompletion {
  model?: string;
  choices?: {
    finish_reason?: string | null;
    message?: { content?: string | null; tool_calls?: WireToolCall[] | null };
  }[];
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    prompt_tokens_details?: { cached_tokens?: number } | null;
  };
}

function toWire(messages: readonly AgentMessage[]): WireMessage[] {
  return messages.flatMap((message): WireMessage[] => {
    if (message.role === 'user') return [{ role: 'user', content: message.text }];
    if (message.role === 'assistant') {
      return [
        {
          role: 'assistant',
          content: message.text || null,
          ...(message.toolCalls.length
            ? {
                tool_calls: message.toolCalls.map((call) => ({
                  id: call.id,
                  type: 'function' as const,
                  function: { name: call.name, arguments: JSON.stringify(call.input ?? {}) },
                })),
              }
            : {}),
        },
      ];
    }
    return message.results.map((result) => ({
      role: 'tool' as const,
      tool_call_id: result.callId,
      content: result.isError ? `ERROR\n${result.content}` : result.content,
    }));
  });
}

function parseArguments(raw: string): unknown {
  try {
    return raw.trim() ? JSON.parse(raw) : {};
  } catch {
    return { invalid_json: raw };
  }
}

function stopReason(finish: string | null | undefined, hasCalls: boolean): StopReason {
  if (hasCalls || finish === 'tool_calls') return 'tool_use';
  if (finish === 'length') return 'max_tokens';
  if (finish === 'content_filter') return 'refusal';
  return finish === 'stop' ? 'end' : 'other';
}

/** OpenAI, and every "OpenAI-compatible" server: Mistral, Groq, OpenRouter, LM Studio, Ollama. */
export function createOpenAiCompatibleProvider(options: OpenAiCompatibleOptions): ChatProvider {
  const base = options.baseUrl.replace(/\/+$/, '');
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (options.apiKey) headers.Authorization = `Bearer ${options.apiKey}`;

  return {
    async complete(request: ProviderRequest): Promise<ProviderTurn> {
      const body = {
        model: options.model,
        messages: [
          {
            role: 'system',
            content: `${request.system.instructions}\n\n${request.system.context}`,
          },
          ...toWire(request.messages),
        ],
        [options.tokenParam]: request.maxOutputTokens,
        ...(request.tools.length
          ? {
              tools: request.tools.map((tool) => ({
                type: 'function',
                function: {
                  name: tool.name,
                  description: tool.description,
                  parameters: tool.parameters,
                },
              })),
              tool_choice: request.toolChoice,
            }
          : {}),
      };
      const response = await providerFetch(`${base}/chat/completions`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: request.signal ?? null,
      });
      const completion = (await response.json()) as ChatCompletion;
      const choice = completion.choices?.[0];
      const toolCalls: ToolCall[] = (choice?.message?.tool_calls ?? []).map((call, index) => ({
        id: call.id || `call_${index}`,
        name: call.function.name,
        input: parseArguments(call.function.arguments),
      }));
      const prompt = completion.usage?.prompt_tokens ?? 0;
      const cached = completion.usage?.prompt_tokens_details?.cached_tokens ?? 0;
      const text = choice?.message?.content ?? '';
      if (text) request.onText?.(text);
      return {
        text,
        toolCalls,
        stopReason: stopReason(choice?.finish_reason, toolCalls.length > 0),
        usage: {
          ...ZERO_USAGE,
          inputTokens: prompt - cached,
          cacheReadTokens: cached,
          outputTokens: completion.usage?.completion_tokens ?? 0,
        },
        model: completion.model,
      };
    },

    async testConnection(signal?: AbortSignal): Promise<ConnectionCheck> {
      const response = await providerFetch(`${base}/models`, {
        headers,
        signal: signal ?? null,
      });
      const list = (await response.json().catch(() => ({}))) as { data?: { id?: string }[] };
      const models = (list.data ?? []).map((m) => m.id ?? '').filter(Boolean);
      // Ollama lists "qwen3:latest" for a model pulled as "qwen3".
      const found = models.includes(options.model) || models.includes(`${options.model}:latest`);
      return { models, modelFound: models.length ? found : null };
    },
  };
}
