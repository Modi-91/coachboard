import { KNOWN_PRICES, type ChatProvider, type TokenPrice } from '@/core/agent';
import { DEFAULT_BASE_URLS, type AiProviderId, type AiSettings } from '@/core/schemas/ai';
import { createOpenAiCompatibleProvider } from './providers/openai';

/** Anthropic and OpenAI always need a key; local or compatible servers may not. */
export function needsKey(provider: AiProviderId): boolean {
  return provider === 'anthropic' || provider === 'openai';
}

export function baseUrlOf(settings: AiSettings, provider = settings.provider): string {
  if (provider === 'openai') return DEFAULT_BASE_URLS.openai;
  if (provider === 'ollama') return settings.baseUrls.ollama || DEFAULT_BASE_URLS.ollama;
  if (provider === 'compatible') return settings.baseUrls.compatible;
  return 'https://api.anthropic.com';
}

export function modelOf(settings: AiSettings): string {
  return settings.models[settings.provider].trim();
}

/** What is still missing before the assistant can run, or null when it is ready. */
export function missingSetup(
  settings: AiSettings,
  hasKey: boolean,
): 'key' | 'model' | 'baseUrl' | null {
  if (settings.provider === 'compatible' && !settings.baseUrls.compatible.trim()) return 'baseUrl';
  if (!modelOf(settings)) return 'model';
  if (needsKey(settings.provider) && !hasKey) return 'key';
  return null;
}

/** The Anthropic SDK is loaded only when Claude is actually used (smaller first load). */
export async function createProvider(
  settings: AiSettings,
  apiKey: string | null,
): Promise<ChatProvider> {
  const model = modelOf(settings);
  if (settings.provider === 'anthropic') {
    const { createAnthropicProvider } = await import('./providers/anthropic');
    return createAnthropicProvider({ apiKey: apiKey ?? '', model, effort: settings.effort });
  }
  return createOpenAiCompatibleProvider({
    baseUrl: baseUrlOf(settings),
    apiKey: apiKey ?? '',
    model,
    tokenParam: settings.provider === 'openai' ? 'max_completion_tokens' : 'max_tokens',
  });
}

/** Price used for the cost estimate: free for Ollama, known list prices, or the coach's own. */
export function priceOf(settings: AiSettings): TokenPrice | null {
  if (settings.provider === 'ollama') return { input: 0, output: 0 };
  return KNOWN_PRICES[modelOf(settings)] ?? settings.customPrice;
}
