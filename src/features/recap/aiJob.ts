import { createProvider, missingSetup } from '@/ai/config';
import type { AgentContext, ChatProvider } from '@/core/agent';
import { replay } from '@/core/match/replay';
import type { RecapLanguage } from '@/core/recap';
import type { AiSettings } from '@/core/schemas/ai';
import { db } from '@/db/db';
import { aiRepository } from '@/db/ai';
import { matchRepository } from '@/db/matches';
import { buildAgentContext } from '@/features/assistant/agentContext';

/** The coach's AI when it is set up on this device, null otherwise (no key, no model). */
export async function readyProvider(): Promise<{
  provider: ChatProvider;
  settings: AiSettings;
} | null> {
  const settings = await aiRepository.loadSettings();
  const key = await aiRepository.getKey(settings.provider);
  if (missingSetup(settings, Boolean(key)) !== null) return null;
  return { provider: await createProvider(settings, key), settings };
}

/** What the after-game jobs read: the team's games, replayed from the device's data. */
export async function loadAgentContext(
  teamId: string,
  anonymize: boolean,
): Promise<AgentContext | null> {
  const team = await db.teams.get(teamId);
  if (!team) return null;
  const players = await db.players.where('teamId').equals(teamId).toArray();
  const matches = await matchRepository.listMatches(teamId);
  const games = await Promise.all(
    matches.map(async (match) => ({
      match,
      state: replay(match, await matchRepository.listEvents(match.id)),
    })),
  );
  return buildAgentContext(team, players, games, [], anonymize);
}

export const recapLanguage = (language: string): RecapLanguage =>
  language.toLowerCase().startsWith('fr') ? 'fr' : 'en';

/** Aborts after `ms`: a local model can be slow, but the coach should not wait forever. */
export function timeoutSignal(ms: number): { signal: AbortSignal; clear: () => void } {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), ms);
  return { signal: controller.signal, clear: () => window.clearTimeout(timer) };
}
