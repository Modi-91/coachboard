import { useCallback, useRef, useState } from 'react';
import { createProvider, missingSetup } from '@/ai/config';
import type { MatchState } from '@/core/match/replay';
import type { Match } from '@/core/schemas/match';
import { interpretPhrase, type Interpretation } from '@/core/voice';
import { aiRepository } from '@/db/ai';

/** How long the bench waits for the AI before keeping what the local parser understood. */
const AI_TIMEOUT_MS = 12_000;

/**
 * Turns a sentence into proposed actions: the local parser first, then the coach's AI
 * when it is set up and the parser did not understand everything. Never throws: without
 * AI, offline or on a timeout, the parser's result is what comes back.
 */
export function useInterpret(match: Pick<Match, 'players' | 'format'>, state: MatchState) {
  const [busy, setBusy] = useState(false);
  const controller = useRef<AbortController | null>(null);

  const interpret = useCallback(
    async (text: string): Promise<Interpretation> => {
      controller.current?.abort();
      const abort = new AbortController();
      controller.current = abort;
      const timer = window.setTimeout(() => abort.abort(), AI_TIMEOUT_MS);
      setBusy(true);
      try {
        const settings = await aiRepository.loadSettings();
        const key = await aiRepository.getKey(settings.provider);
        const ready = missingSetup(settings, Boolean(key)) === null;
        const provider = ready ? await createProvider(settings, key) : null;
        try {
          return await interpretPhrase({
            text,
            match,
            state,
            provider,
            anonymize: settings.anonymize,
            signal: abort.signal,
          });
        } catch {
          // Aborted (timeout): answer with the parser alone.
          const local = await interpretPhrase({ text, match, state, provider: null });
          return { ...local, aiError: 'unreachable' };
        }
      } finally {
        window.clearTimeout(timer);
        if (controller.current === abort) controller.current = null;
        setBusy(false);
      }
    },
    [match, state],
  );

  return { interpret, busy };
}
