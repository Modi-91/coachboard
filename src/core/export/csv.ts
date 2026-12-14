import type { MatchState } from '../match/replay';
import type { Match } from '../schemas/match';
import type { Player, Team } from '../schemas/team';
import { playerSummary } from '../stats/season';

/**
 * Spreadsheet exports (RFC 4180), opened by Excel, Google Sheets or Numbers. Pure: the
 * translated headers and labels come from the caller, the file from `deliverFile`.
 */

/** A cell: text, a number, or nothing (empty cell, never an invented 0). */
export type Cell = string | number | null;

export interface CsvDialect {
  separator: ';' | ',';
  decimal: ',' | '.';
}

/** French Excel expects ";" and a decimal comma; English ones "," and a point. */
export function csvDialect(lang: string): CsvDialect {
  return lang.toLowerCase().startsWith('fr')
    ? { separator: ';', decimal: ',' }
    : { separator: ',', decimal: '.' };
}

/** Byte order mark: without it, Excel reads UTF-8 as Latin-1 and breaks accents. */
export const BOM = '﻿';

/** Text that a spreadsheet would run as a formula (names are typed freely). */
const FORMULA_START = /^[=+\-@\t\r]/;

function formatCell(cell: Cell, dialect: CsvDialect): string {
  if (cell === null) return '';
  let text: string;
  if (typeof cell === 'number') {
    text = Number.isInteger(cell) ? String(cell) : cell.toFixed(1).replace('.', dialect.decimal);
  } else {
    text = FORMULA_START.test(cell) ? `'${cell}` : cell;
  }
  return /["\r\n]/.test(text) || text.includes(dialect.separator)
    ? `"${text.replace(/"/g, '""')}"`
    : text;
}

/** One CSV file: BOM, header row, then rows, every line ended by CRLF. */
export function toCsv(header: readonly string[], rows: readonly Cell[][], lang: string): string {
  const dialect = csvDialect(lang);
  const line = (cells: readonly Cell[]) =>
    cells.map((cell) => formatCell(cell, dialect)).join(dialect.separator) + '\r\n';
  return BOM + line(header) + rows.map(line).join('');
}

export const ROSTER_COLUMNS = ['team', 'season', 'firstName', 'lastName', 'usualJersey'] as const;

/** One row per player, sorted by team then last name. */
export function rosterRows(teams: readonly Team[], players: readonly Player[]): Cell[][] {
  const byId = new Map(teams.map((t) => [t.id, t]));
  return [...players]
    .filter((p) => byId.has(p.teamId))
    .sort(
      (a, b) =>
        byId.get(a.teamId)!.name.localeCompare(byId.get(b.teamId)!.name) ||
        a.lastName.localeCompare(b.lastName) ||
        a.firstName.localeCompare(b.firstName),
    )
    .map((p) => {
      const team = byId.get(p.teamId)!;
      return [team.name, team.season || null, p.firstName, p.lastName, p.usualJersey];
    });
}

/** A game with its replayed state, as the stats screens use it. */
export interface ExportGame {
  match: Match;
  state: MatchState;
}

export const RESULT_COLUMNS = [
  'date',
  'team',
  'opponent',
  'venue',
  'competition',
  'status',
  'scoreFor',
  'scoreAgainst',
  'result',
] as const;

export interface ResultLabels {
  venue: Record<Match['venue'], string>;
  status: Record<Match['status'], string>;
  result: Record<'won' | 'lost' | 'tied', string>;
}

const byDate = (a: ExportGame, b: ExportGame) =>
  a.match.date.localeCompare(b.match.date) || a.match.createdAt.localeCompare(b.match.createdAt);

/** One row per game, oldest first. */
export function resultRows(games: readonly ExportGame[], labels: ResultLabels): Cell[][] {
  return [...games].sort(byDate).map(({ match, state }) => {
    const { us, them } = state.score;
    const outcome = us > them ? 'won' : us < them ? 'lost' : 'tied';
    return [
      match.date,
      match.teamName,
      match.opponent,
      labels.venue[match.venue],
      match.competition || null,
      labels.status[match.status],
      us,
      them,
      labels.result[outcome],
    ];
  });
}

export const PLAYER_STAT_COLUMNS = [
  'date',
  'team',
  'opponent',
  'jersey',
  'firstName',
  'lastName',
  'points',
  'twoMade',
  'twoAttempted',
  'threeMade',
  'threeAttempted',
  'ftMade',
  'ftAttempted',
  'fouls',
  'fouledOut',
  'plusMinus',
  'minutes',
] as const;

/** Minutes with one decimal (750 s → 12.5), from the same lines as the player screen. */
export function playerStatRows(
  games: readonly ExportGame[],
  labels: { yes: string; no: string },
): Cell[][] {
  const matches = new Map(games.map((g) => [g.match.id, g.match]));
  const playerIds = [...new Set(games.flatMap((g) => g.match.players.map((p) => p.playerId)))];
  const rows = playerIds.flatMap((playerId) =>
    playerSummary(games, playerId).lines.map((line) => {
      const match = matches.get(line.matchId)!;
      const sheet = match.players.find((p) => p.playerId === playerId)!;
      return {
        match,
        jersey: line.jersey,
        cells: [
          line.date,
          match.teamName,
          line.opponent,
          line.jersey,
          sheet.firstName,
          sheet.lastName,
          line.points,
          line.shooting.fg2.made,
          line.shooting.fg2.attempted,
          line.shooting.fg3.made,
          line.shooting.fg3.attempted,
          line.shooting.ft.made,
          line.shooting.ft.attempted,
          line.fouls,
          line.fouledOut ? labels.yes : labels.no,
          line.plusMinus,
          line.seconds === null ? null : Math.round(line.seconds / 6) / 10,
        ] satisfies Cell[],
      };
    }),
  );
  return rows
    .sort(
      (a, b) =>
        byDate({ match: a.match } as ExportGame, { match: b.match } as ExportGame) ||
        a.match.teamName.localeCompare(b.match.teamName) ||
        Number(a.jersey) - Number(b.jersey) ||
        a.jersey.localeCompare(b.jersey),
    )
    .map((row) => row.cells);
}
