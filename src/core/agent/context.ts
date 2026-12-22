import type { Play } from '../playbook/schema';
import type { Match, MatchPlayer } from '../schemas/match';
import type { GameRecord } from '../stats/records';

/** A game as the agent sees it (the venue is useful for "home/away" questions). */
export interface AgentGame extends GameRecord {
  match: GameRecord['match'] & Pick<Match, 'venue'>;
}

/** Everything the tools may read. Built by the app from the device's data, never sent as is. */
export interface AgentContext {
  team: { name: string; season: string };
  /** All games of the team, live ones included. */
  games: AgentGame[];
  /** Current roster plus anyone seen on a game sheet. */
  roster: MatchPlayer[];
  /** The coach's playbook on this device. */
  plays: Play[];
  /** GDPR option: players are only ever named by their jersey number. */
  anonymize: boolean;
  now: Date;
}

export interface PlayerRef {
  jersey: string;
  /** Omitted when names are anonymized. */
  name?: string;
}

export function playerRef(ctx: AgentContext, playerId: string): PlayerRef {
  const player = ctx.roster.find((p) => p.playerId === playerId);
  if (!player) return { jersey: '?' };
  return ctx.anonymize
    ? { jersey: player.jersey }
    : { jersey: player.jersey, name: `${player.firstName} ${player.lastName}` };
}

export function playerLabel(ctx: AgentContext, playerId: string): string {
  const ref = playerRef(ctx, playerId);
  return ref.name ? `#${ref.jersey} ${ref.name}` : `#${ref.jersey}`;
}

const normalize = (value: string) =>
  value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();

/**
 * Finds a player from what the model wrote: a jersey ("12", "#12") or, when names are
 * not anonymized, a first name, last name or full name. Null when nothing or several match.
 */
export function resolvePlayer(ctx: AgentContext, query: string): MatchPlayer | null {
  // The app itself may ask by id (after-game jobs); the model only knows jerseys and names.
  const byId = ctx.roster.find((p) => p.playerId === query.trim());
  if (byId) return byId;
  const q = normalize(query).replace(/^#/, '');
  const byJersey = ctx.roster.filter((p) => p.jersey === q);
  if (byJersey.length === 1) return byJersey[0]!;
  if (ctx.anonymize || q.length < 2) return null;
  const byName = ctx.roster.filter((p) => {
    const first = normalize(p.firstName);
    const last = normalize(p.lastName);
    return q === first || q === last || q === `${first} ${last}` || q === `${last} ${first}`;
  });
  return byName.length === 1 ? byName[0]! : null;
}

/** "2026-12-02" -> "Wednesday" (the model reasons in English, answers in the coach's language). */
export function weekday(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Intl.DateTimeFormat('en', { weekday: 'long', timeZone: 'UTC' }).format(
    new Date(Date.UTC(y!, m! - 1, d!)),
  );
}

/** Local calendar date of `now`, as YYYY-MM-DD. */
export function localIsoDate(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * GDPR option: replaces player names typed by the coach with their jersey number before
 * the question leaves the device. Full names first, then last and first names.
 */
export function anonymizeText(text: string, roster: readonly MatchPlayer[]): string {
  const candidates = roster.flatMap((p) => [
    { name: `${p.firstName} ${p.lastName}`, jersey: p.jersey },
    { name: `${p.lastName} ${p.firstName}`, jersey: p.jersey },
    { name: p.lastName, jersey: p.jersey },
    { name: p.firstName, jersey: p.jersey },
  ]);
  candidates.sort((a, b) => b.name.length - a.name.length);
  let result = text;
  for (const { name, jersey } of candidates) {
    if (name.trim().length < 2) continue;
    const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(name)}(?![\\p{L}\\p{N}])`, 'giu');
    result = result.replace(pattern, `#${jersey}`);
  }
  // "#12 #12" can appear when the coach wrote "#12 Léa": keep one.
  return result.replace(/#(\d{1,2})\s+#\1(?!\d)/g, '#$1');
}
