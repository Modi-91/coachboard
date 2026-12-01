import { benchTechnicals } from './fouls';
import { gameResult, type GameResult } from './game';
import { collectRecords, gameRecords, type GameRecord } from './records';
import { summarizeShooting, type ShootingSummary } from './shooting';

/** Only games the coach has ended count in season figures (no half-entered game). */
export function completedGames<G extends GameRecord>(games: readonly G[]): G[] {
  return games
    .filter((game) => game.state.ended)
    .sort((a, b) => a.match.date.localeCompare(b.match.date));
}

export interface SeasonSummary {
  games: number;
  won: number;
  lost: number;
  tied: number;
  /** Per-game averages; null with no completed game. */
  averages: { pointsFor: number; pointsAgainst: number; margin: number } | null;
  /** Oldest first, for the evolution charts. */
  results: GameResult[];
  shooting: ShootingSummary;
  technicals: { coach: number; bench: number };
}

export function seasonSummary(allGames: readonly GameRecord[]): SeasonSummary {
  const games = completedGames(allGames);
  const results = games.map(gameResult);
  const records = collectRecords(games);
  const sum = (pick: (r: GameResult) => number) => results.reduce((acc, r) => acc + pick(r), 0);
  const n = results.length;
  return {
    games: n,
    won: results.filter((r) => r.outcome === 'won').length,
    lost: results.filter((r) => r.outcome === 'lost').length,
    tied: results.filter((r) => r.outcome === 'tied').length,
    averages:
      n === 0
        ? null
        : {
            pointsFor: sum((r) => r.us) / n,
            pointsAgainst: sum((r) => r.them) / n,
            margin: sum((r) => r.margin) / n,
          },
    results,
    shooting: summarizeShooting(records.shots, records.freeThrows),
    technicals: benchTechnicals(games),
  };
}

export interface PlayerGameLine {
  matchId: string;
  date: string;
  opponent: string;
  jersey: string;
  points: number;
  fouls: number;
  fouledOut: boolean;
  shooting: ShootingSummary;
}

export interface PlayerSummary {
  playerId: string;
  games: number;
  averages: { points: number; fouls: number } | null;
  shooting: ShootingSummary;
  /** Games finished with 4 fouls or more, and games fouled out. */
  fourPlusFoulGames: number;
  fouledOutGames: number;
  /** Oldest first. */
  lines: PlayerGameLine[];
}

/** A player's season: only completed games in which they were on the game sheet. */
export function playerSummary(
  allGames: readonly GameRecord[],
  playerId: string,
  warnAt = 4,
): PlayerSummary {
  const games = completedGames(allGames).filter((game) =>
    game.match.players.some((p) => p.playerId === playerId),
  );
  const lines: PlayerGameLine[] = games.map((game) => {
    const records = gameRecords(game);
    const shots = records.shots.filter((r) => r.playerId === playerId);
    const freeThrows = records.freeThrows.filter((r) => r.playerId === playerId);
    const line = game.state.players.find((p) => p.playerId === playerId);
    return {
      matchId: game.match.id,
      date: game.match.date,
      opponent: game.match.opponent,
      jersey: line?.jersey ?? '?',
      points: line?.points ?? 0,
      fouls: line?.fouls.total ?? 0,
      fouledOut: line?.status === 'fouled_out',
      shooting: summarizeShooting(shots, freeThrows),
    };
  });
  const records = collectRecords(games, { playerId });
  const n = lines.length;
  return {
    playerId,
    games: n,
    averages:
      n === 0
        ? null
        : {
            points: lines.reduce((acc, l) => acc + l.points, 0) / n,
            fouls: lines.reduce((acc, l) => acc + l.fouls, 0) / n,
          },
    shooting: summarizeShooting(records.shots, records.freeThrows),
    fourPlusFoulGames: lines.filter((l) => l.fouls >= warnAt).length,
    fouledOutGames: lines.filter((l) => l.fouledOut).length,
    lines,
  };
}
