import { useCallback } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { maskKey, type AiProviderId, type AiSettings } from '@/core/schemas/ai';
import { aiRepository } from '@/db/ai';
import { missingSetup } from './config';

export interface AiState {
  settings: AiSettings;
  /** Masked key of the selected provider ("sk-ant…a1b2"), or null. */
  keyMask: string | null;
  missing: ReturnType<typeof missingSetup>;
}

/** AI settings of this device, live. Undefined while loading. */
export function useAi() {
  const state = useLiveQuery(async (): Promise<AiState> => {
    const settings = await aiRepository.loadSettings();
    const key = await aiRepository.getKey(settings.provider);
    return {
      settings,
      keyMask: key ? maskKey(key) : null,
      missing: missingSetup(settings, Boolean(key)),
    };
  });

  const update = useCallback(
    (patch: Partial<AiSettings>) => aiRepository.updateSettings(patch),
    [],
  );
  const saveKey = useCallback(
    (provider: AiProviderId, key: string) => aiRepository.setKey(provider, key),
    [],
  );
  const deleteKey = useCallback((provider: AiProviderId) => aiRepository.deleteKey(provider), []);

  return { state, update, saveKey, deleteKey };
}
