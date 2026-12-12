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
  /** Null when no five was set in that game. */
  plusMinus: number | null;
  seconds: number | null;
}

export interface PlayerSummary {
  playerId: string;
  games: number;
  averages: {
    points: number;
    fouls: number;
    /** Over the games where lineups were recorded; null when none was. */
    plusMinus: number | null;
    minutes: number | null;
  } | null;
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
      plusMinus: line?.plusMinus ?? null,
      seconds: line?.seconds ?? null,
    };
  });
  const tracked = lines.filter((l) => l.seconds !== null);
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
            plusMinus:
              tracked.length === 0
                ? null
                : tracked.reduce((acc, l) => acc + (l.plusMinus ?? 0), 0) / tracked.length,
            minutes:
              tracked.length === 0
                ? null
                : tracked.reduce((acc, l) => acc + (l.seconds ?? 0), 0) / 60 / tracked.length,
          },
    shooting: summarizeShooting(records.shots, records.freeThrows),
    fourPlusFoulGames: lines.filter((l) => l.fouls >= warnAt).length,
    fouledOutGames: lines.filter((l) => l.fouledOut).length,
    lines,
  };
}

export interface LineupSummary {
  /** Sorted player ids: the five. */
  playerIds: string[];
  games: number;
  seconds: number;
  pointsFor: number;
  pointsAgainst: number;
  plusMinus: number;
}

/**
 * Every five that played in completed games, added up across games. Sorted by minutes
 * played, then plus-minus. Games without lineups add nothing.
 */
export function lineupStats(allGames: readonly GameRecord[]): LineupSummary[] {
  const byKey = new Map<string, LineupSummary>();
  for (const game of completedGames(allGames)) {
    for (const line of game.state.lineups) {
      const key = line.playerIds.join(',');
      const sum = byKey.get(key) ?? {
        playerIds: line.playerIds,
        games: 0,
        seconds: 0,
        pointsFor: 0,
        pointsAgainst: 0,
        plusMinus: 0,
      };
      sum.games += 1;
      sum.seconds += line.seconds;
      sum.pointsFor += line.pointsFor;
      sum.pointsAgainst += line.pointsAgainst;
      sum.plusMinus += line.plusMinus;
      byKey.set(key, sum);
    }
  }
  return [...byKey.values()].sort((a, b) => b.seconds - a.seconds || b.plusMinus - a.plusMinus);
}
