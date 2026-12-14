import { useEffect, useState } from 'react';
import { createProvider, modelOf } from './config';
import type { AiSettings } from '@/core/schemas/ai';

export type OllamaStatus =
  | { status: 'idle' }
  | { status: 'checking' }
  | { status: 'ok' }
  | { status: 'model_missing'; model: string }
  | { status: 'error'; error: unknown };

/**
 * When Ollama is the provider, checks once that it answers and has the model, so the
 * assistant can say what to do before the coach types a question. Free and local: it only
 * lists the installed models.
 */
export function useOllamaStatus(settings: AiSettings | undefined, enabled = true): OllamaStatus {
  const active = enabled && settings?.provider === 'ollama';
  const url = settings?.baseUrls.ollama;
  const model = settings ? modelOf(settings) : '';
  const [state, setState] = useState<{ key: string; status: OllamaStatus }>({
    key: '',
    status: { status: 'idle' },
  });
  const key = active ? `${url}|${model}` : '';

  useEffect(() => {
    if (!active || !settings) return;
    let cancelled = false;
    const done = (status: OllamaStatus) => {
      if (!cancelled) setState({ key, status });
    };
    void (async () => {
      try {
        const provider = await createProvider(settings, null);
        const check = await provider.testConnection(AbortSignal.timeout(5000));
        done(check.modelFound === false ? { status: 'model_missing', model } : { status: 'ok' });
      } catch (error) {
        done({ status: 'error', error });
      }
    })();
    return () => {
      cancelled = true;
    };
    // The settings object changes on every save; only the address and model matter here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  if (!active) return { status: 'idle' };
  return state.key === key ? state.status : { status: 'checking' };
}
