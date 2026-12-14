import { z } from 'zod';

/** Ollama first: it is the free, local default. The others need the coach's own key. */
export const AI_PROVIDERS = ['ollama', 'anthropic', 'openai', 'compatible'] as const;
export type AiProviderId = (typeof AI_PROVIDERS)[number];

/** Used when the coach has not chosen a provider yet and has no key saved. */
export const DEFAULT_PROVIDER: AiProviderId = 'ollama';

/** Providers that run on the coach's own paid key, most recommended first. */
export const KEY_PROVIDERS = ['anthropic', 'openai'] as const satisfies readonly AiProviderId[];

export const EFFORTS = ['low', 'medium', 'high'] as const;

export const DEFAULT_MODELS: Record<AiProviderId, string> = {
  anthropic: 'claude-opus-5-5',
  openai: '',
  compatible: '',
  /** Handles tool calling well and runs on an ordinary laptop (`ollama pull qwen3`). */
  ollama: 'qwen3',
};

export const DEFAULT_BASE_URLS = {
  openai: 'https://api.openai.com/v1',
  ollama: 'http://localhost:11434/v1',
} as const;

const priceSchema = z.object({
  input: z.number().min(0).max(1000),
  output: z.number().min(0).max(1000),
});

/**
 * AI preferences of this device. The API keys are NOT here: they live in their own table
 * (see db/ai.ts) so that no export, backup or log can ever contain them.
 */
export const aiSettingsSchema = z.object({
  provider: z.enum(AI_PROVIDERS).default(DEFAULT_PROVIDER),
  models: z
    .object({
      anthropic: z.string().max(100).default(DEFAULT_MODELS.anthropic),
      openai: z.string().max(100).default(DEFAULT_MODELS.openai),
      compatible: z.string().max(100).default(DEFAULT_MODELS.compatible),
      ollama: z.string().max(100).default(DEFAULT_MODELS.ollama),
    })
    .prefault({}),
  /** Base URL of the "OpenAI-compatible" provider and of Ollama. */
  baseUrls: z
    .object({
      compatible: z.string().max(200).default(''),
      ollama: z.string().max(200).default(DEFAULT_BASE_URLS.ollama),
    })
    .prefault({}),
  /** Anthropic only: how much the model thinks (cost and latency). */
  effort: z.enum(EFFORTS).default('medium'),
  /** "text": tools described in the prompt, for models that handle tool calling badly. */
  toolMode: z.enum(['auto', 'text']).default('auto'),
  maxSteps: z.number().int().min(1).max(15).default(8),
  maxTotalTokens: z.number().int().min(10_000).max(1_000_000).default(150_000),
  /** GDPR: players are named by jersey number only in everything sent to the provider. */
  anonymize: z.boolean().default(false),
  /** US dollars per million tokens, for models whose price the app does not know. */
  customPrice: priceSchema.nullable().default(null),
});

export type AiSettings = z.infer<typeof aiSettingsSchema>;

/** Shows enough of a key to recognise it, never the whole key. */
export function maskKey(key: string): string {
  const trimmed = key.trim();
  if (trimmed.length <= 12) return '•'.repeat(Math.max(4, trimmed.length));
  return `${trimmed.slice(0, 6)}…${trimmed.slice(-4)}`;
}
