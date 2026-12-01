import { FOUL_KINDS, type FoulKind } from '../schemas/match';
import {
  gameRecords,
  type FoulRecord,
  type GameRecord,
  type PeriodKey,
  type PeriodPhase,
} from './records';

export interface FoulSummary {
  total: number;
  byKind: Record<FoulKind, number>;
  /** In playing order, only periods present in `periodOrder`. */
  byPeriod: { periodKey: PeriodKey; count: number }[];
  byPhase: Record<PeriodPhase, number>;
  /** Most fouls first. */
  byPlayer: { playerId: string; total: number; byKind: Record<FoulKind, number> }[];
}

const zeroKinds = () =>
  Object.fromEntries(FOUL_KINDS.map((kind) => [kind, 0])) as Record<FoulKind, number>;

export function summarizeFouls(
  fouls: readonly FoulRecord[],
  periodOrder: readonly PeriodKey[],
): FoulSummary {
  const byKind = zeroKinds();
  const byPhase: Record<PeriodPhase, number> = { early: 0, middle: 0, late: 0 };
  const perPeriod = new Map<PeriodKey, number>();
  const perPlayer = new Map<string, { total: number; byKind: Record<FoulKind, number> }>();
  for (const foul of fouls) {
    byKind[foul.kind] += 1;
    byPhase[foul.phase] += 1;
    perPeriod.set(foul.periodKey, (perPeriod.get(foul.periodKey) ?? 0) + 1);
    const line = perPlayer.get(foul.playerId) ?? { total: 0, byKind: zeroKinds() };
    line.total += 1;
    line.byKind[foul.kind] += 1;
    perPlayer.set(foul.playerId, line);
  }
  return {
    total: fouls.length,
    byKind,
    byPeriod: periodOrder.map((periodKey) => ({ periodKey, count: perPeriod.get(periodKey) ?? 0 })),
    byPhase,
    byPlayer: [...perPlayer]
      .map(([playerId, line]) => ({ playerId, ...line }))
      .sort((a, b) => b.total - a.total),
  };
}

/** Games in which a player reached `threshold` fouls or more (FIBA warning: 4). */
export function heavyFoulGames(
  games: readonly GameRecord[],
  threshold = 4,
): { matchId: string; playerId: string; fouls: number }[] {
  const result: { matchId: string; playerId: string; fouls: number }[] = [];
  for (const game of games) {
    const counts = new Map<string, number>();
    for (const foul of gameRecords(game).fouls) {
      counts.set(foul.playerId, (counts.get(foul.playerId) ?? 0) + 1);
    }
    for (const [playerId, fouls] of counts) {
      if (fouls >= threshold) result.push({ matchId: game.match.id, playerId, fouls });
    }
  }
  return result;
}

/** Technical fouls charged to the coach and to the bench, over these games. */
export function benchTechnicals(games: readonly GameRecord[]): { coach: number; bench: number } {
  return games.reduce(
    (acc, { state }) => ({
      coach: acc.coach + state.coach.coachTechnicals,
      bench: acc.bench + state.coach.benchTechnicals,
    }),
    { coach: 0, bench: 0 },
  );
}
