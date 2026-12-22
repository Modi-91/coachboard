import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ProviderError } from '@/core/agent';
import { generateRecap, RecapError } from '@/core/recap';
import type { Match } from '@/core/schemas/match';
import { matchRepository } from '@/db/matches';
import { providerErrorText } from '@/features/assistant/providerErrors';
import { loadAgentContext, readyProvider, recapLanguage, timeoutSignal } from './aiJob';

/** A cloud model answers in seconds; a local one on a laptop can take a minute. */
const RECAP_TIMEOUT_MS = 90_000;

export type RecapRun = 'saved' | 'no_ai' | 'failed';

/**
 * Writes the AI recap of a game and stores it with the game. `auto` is the run started by
 * the validation: without an AI set up it does nothing (the key facts stay), and a failure
 * is shown in the recap card, never as an error that blocks the coach.
 */
export function useRecap(match: Pick<Match, 'id' | 'teamId'> | null | undefined) {
  const matchId = match?.id ?? null;
  const teamId = match?.teamId ?? null;
  const { t, i18n } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const generate = useCallback(
    async ({ auto = false }: { auto?: boolean } = {}): Promise<RecapRun> => {
      setError(null);
      if (!matchId || !teamId) return 'failed';
      const ai = await readyProvider();
      if (!ai) return 'no_ai';
      setBusy(true);
      const { signal, clear } = timeoutSignal(RECAP_TIMEOUT_MS);
      try {
        const ctx = await loadAgentContext(teamId, ai.settings.anonymize);
        if (!ctx) throw new RecapError('NO_DATA');
        const { recap } = await generateRecap({
          ctx,
          matchId,
          provider: ai.provider,
          language: recapLanguage(i18n.language),
          signal,
        });
        await matchRepository.saveRecap(matchId, recap);
        return 'saved';
      } catch (cause) {
        const reason =
          cause instanceof RecapError
            ? t('recap.errors.noAnswer')
            : cause instanceof ProviderError && cause.kind === 'aborted'
              ? t('recap.errors.timeout')
              : providerErrorText(t, cause, ai.settings.provider);
        // The automatic run stays quiet (an Ollama that is not running on a phone is normal):
        // the key facts and the "write it with the AI" button are there.
        if (!auto) setError(t('recap.failed', { reason }));
        return 'failed';
      } finally {
        clear();
        setBusy(false);
      }
    },
    [matchId, teamId, i18n.language, t],
  );

  return { generate, busy, error };
}
