import { completedGames } from '../stats';
import { localIsoDate, weekday, type AgentContext } from './context';
import { wrapContext } from './delimit';

const LANGUAGE_NAMES: Record<string, string> = { en: 'English', fr: 'French' };

/**
 * Per-conversation context: today's date and weekday, the team and its roster. Sent after
 * the stable system prompt so that the prompt can be cached, and delimited as data
 * because the names were typed by people.
 */
export function buildContext(ctx: AgentContext, language: string): string {
  const today = localIsoDate(ctx.now);
  const roster = [...ctx.roster]
    .sort((a, b) => Number(a.jersey) - Number(b.jersey) || a.jersey.localeCompare(b.jersey))
    .map((p) => (ctx.anonymize ? `#${p.jersey}` : `#${p.jersey} ${p.firstName} ${p.lastName}`));
  const completed = completedGames(ctx.games).length;
  return [
    'App context for this conversation:',
    wrapContext({
      today,
      weekday: weekday(today),
      coach_language: LANGUAGE_NAMES[language] ?? language,
      team: ctx.team.name,
      season: ctx.team.season,
      names_anonymized: ctx.anonymize,
      roster,
      games_recorded: ctx.games.length,
      games_completed: completed,
      games_live: ctx.games.length - completed,
    }),
  ].join('\n');
}
