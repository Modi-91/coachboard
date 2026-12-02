import type { AgentMessage, ToolCall, ToolSpec } from './types';

/**
 * Fallback for models that handle native tool calling badly (some small Ollama models):
 * the tools are described in the prompt and the model writes <tool_call> tags in its text.
 * The agent loop stays the same; only the wire format changes.
 */
export function textToolInstructions(tools: readonly ToolSpec[]): string {
  const list = tools
    .map(
      (t) =>
        `- ${t.name}: ${t.description}\n  arguments (JSON schema): ${JSON.stringify(t.parameters)}`,
    )
    .join('\n');
  return `# Calling tools (text mode)
You call a tool by writing, alone on its line:
<tool_call>{"name": "tool_name", "arguments": { ... }}</tool_call>
You may write several tool calls in one message. Then stop and wait: the results come back in the next message inside <data> blocks, with a ref number to cite. When you have the figures you need, answer the coach without any <tool_call>.

Available tools:
${list}`;
}

const TOOL_CALL = /<tool_call>\s*([\s\S]*?)\s*<\/tool_call>/g;

/** Extracts the tool calls written in a text answer. Malformed calls become calls with no name. */
export function parseTextToolCalls(text: string, idPrefix: string): ToolCall[] {
  const calls: ToolCall[] = [];
  for (const match of text.matchAll(TOOL_CALL)) {
    const id = `${idPrefix}_${calls.length + 1}`;
    try {
      const parsed = JSON.parse(match[1]!) as { name?: unknown; arguments?: unknown };
      calls.push({
        id,
        name: typeof parsed.name === 'string' ? parsed.name : '',
        input: parsed.arguments ?? {},
      });
    } catch {
      calls.push({ id, name: '', input: { invalid_json: match[1] } });
    }
  }
  return calls;
}

/** The text an assistant message shows once its <tool_call> tags are removed. */
export function stripToolCalls(text: string): string {
  return text.replace(TOOL_CALL, '').trim();
}

/** Neutral history rewritten for a provider used without native tools. */
export function toTextMessages(
  messages: readonly AgentMessage[],
  finalTurn: boolean,
): AgentMessage[] {
  const out: AgentMessage[] = messages.map((message) => {
    if (message.role === 'assistant')
      return { role: 'assistant', text: message.text, toolCalls: [] };
    if (message.role === 'tool') {
      return {
        role: 'user',
        text: `Tool results:\n${message.results.map((r) => r.content).join('\n')}`,
      };
    }
    return message;
  });
  if (finalTurn) {
    const last = out.at(-1);
    const note = 'No more tool calls are allowed: answer the coach now with the figures you have.';
    if (last?.role === 'user')
      out[out.length - 1] = { role: 'user', text: `${last.text}\n\n${note}` };
  }
  return out;
}
