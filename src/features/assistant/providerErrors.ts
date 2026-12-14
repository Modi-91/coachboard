import type { TFunction } from 'i18next';
import { ProviderError } from '@/core/agent';
import type { AiProviderId } from '@/core/schemas/ai';

const PROVIDER_NAMES: Record<AiProviderId, string> = {
  anthropic: 'Anthropic',
  openai: 'OpenAI',
  compatible: 'OpenAI-compatible',
  ollama: 'Ollama',
};

/** A provider failure in plain words, with what to do about it. */
export function providerErrorText(t: TFunction, error: unknown, provider: AiProviderId): string {
  const name = PROVIDER_NAMES[provider];
  if (!(error instanceof ProviderError)) return t('ai.errors.unknown', { provider: name });
  if (error.kind === 'unreachable' && provider === 'ollama')
    return t('ai.errors.ollamaUnreachable');
  if (error.kind === 'cors' && provider === 'ollama') return t('ai.errors.ollamaCors');
  if (error.kind === 'model_not_found' && provider === 'ollama') return t('ai.errors.ollamaModel');
  const detail = ['bad_request', 'server', 'unknown'].includes(error.kind) ? error.message : '';
  return t(`ai.errors.${error.kind}`, { provider: name, detail });
}
