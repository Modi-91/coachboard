import type { AgentContext } from '../agent/context';
import { replay } from '../match/replay';
import { generateDemo, type DemoData, type DemoOptions } from './generate';

export * from './generate';
export * from './rng';
export type { DemoLanguage } from './plays';

/**
 * The agent's view of the demo data: what the tool tests in CI and the model evaluation
 * script run against.
 */
export function demoAgentContext(
  options: Partial<DemoOptions> & { now?: Date; anonymize?: boolean } = {},
  data?: DemoData,
): AgentContext {
  const now = options.now ?? new Date('2026-12-02T10:00:00');
  const today = options.today ?? '2026-12-02';
  const demo =
    data ??
    generateDemo({
      today,
      deviceId: options.deviceId ?? '00000000-0000-4000-8000-000000000001',
      lang: options.lang ?? 'en',
    });
  return {
    team: { name: demo.team.name, season: demo.team.season },
    games: demo.games.map(({ match, events }) => ({ match, state: replay(match, events) })),
    roster: demo.players.map((p) => ({
      playerId: p.id,
      jersey: p.usualJersey,
      firstName: p.firstName,
      lastName: p.lastName,
    })),
    plays: demo.plays,
    anonymize: options.anonymize ?? false,
    now,
  };
}
