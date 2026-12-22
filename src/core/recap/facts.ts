import type { MatchState, PlayerLine } from '../match/replay';
import type { Match } from '../schemas/match';

/**
 * The key facts of a game, computed on the device: what the summary shows when there is no
 * AI recap (offline, no AI set up, older game), and what the share text falls back on.
 * Plain data: the interface writes them in the coach's language.
 */

export interface FactPlayer {
  jersey: string;
  lastName: string;
}

export interface Split {
  made: number;
  attempted: number;
}

export type KeyFact =
  | { kind: 'result'; outcome: 'won' | 'lost' | 'tied'; us: number; them: number; margin: number }
  | { kind: 'top_scorer'; players: FactPlayer[]; points: number }
  | { kind: 'weakest_period' | 'best_period'; period: number; us: number; them: number }
  | { kind: 'free_throws'; split: Split }
  | { kind: 'three_points'; split: Split }
  | {
      kind: 'fouls';
      total: number;
      /** Players who reached the warning count (4 by default) or fouled out. */
      inTrouble: (FactPlayer & { fouls: number; fouledOut: boolean })[];
    }
  | { kind: 'best_plus_minus'; player: FactPlayer; value: number };

const ref = (line: PlayerLine): FactPlayer => ({ jersey: line.jersey, lastName: line.lastName });

const byJersey = (a: PlayerLine, b: PlayerLine) => Number(a.jersey) - Number(b.jersey);

/** Most to least important; at most 7 facts, each one only when it says something. */
export function keyFacts(match: Pick<Match, 'rules'>, state: MatchState): KeyFact[] {
  const facts: KeyFact[] = [];
  const { us, them } = state.score;
  facts.push({
    kind: 'result',
    outcome: us > them ? 'won' : us < them ? 'lost' : 'tied',
    us,
    them,
    margin: Math.abs(us - them),
  });

  const top = Math.max(0, ...state.players.map((p) => p.points));
  if (top > 0) {
    facts.push({
      kind: 'top_scorer',
      points: top,
      players: state.players
        .filter((p) => p.points === top)
        .sort(byJersey)
        .map(ref),
    });
  }

  const periods = Math.max(state.scoreByPeriod.us.length, state.scoreByPeriod.them.length);
  if (periods >= 2) {
    const rows = Array.from({ length: periods }, (_, i) => ({
      period: i + 1,
      us: state.scoreByPeriod.us[i] ?? 0,
      them: state.scoreByPeriod.them[i] ?? 0,
    }));
    const diff = (r: (typeof rows)[number]) => r.us - r.them;
    // First period wins a tie: the earliest one is the easiest to talk about.
    const weakest = rows.reduce((a, b) => (diff(b) < diff(a) ? b : a));
    const best = rows.reduce((a, b) => (diff(b) > diff(a) ? b : a));
    if (diff(weakest) !== diff(best)) {
      if (diff(weakest) < 0) facts.push({ kind: 'weakest_period', ...weakest });
      if (diff(best) > 0) facts.push({ kind: 'best_period', ...best });
    }
  }

  const sum = (pick: (p: PlayerLine) => number) => state.players.reduce((n, p) => n + pick(p), 0);
  const ft = { made: sum((p) => p.shooting.ftm), attempted: sum((p) => p.shooting.fta) };
  if (ft.attempted > 0) facts.push({ kind: 'free_throws', split: ft });
  const three = { made: sum((p) => p.shooting.fg3m), attempted: sum((p) => p.shooting.fg3a) };
  if (three.attempted > 0) facts.push({ kind: 'three_points', split: three });

  const warnAt = match.rules.warnAt;
  const inTrouble = state.players
    .filter((p) => p.fouls.total >= warnAt || p.status === 'fouled_out')
    .sort((a, b) => b.fouls.total - a.fouls.total || byJersey(a, b))
    .map((p) => ({ ...ref(p), fouls: p.fouls.total, fouledOut: p.status === 'fouled_out' }));
  const total = sum((p) => p.fouls.total);
  if (total > 0) facts.push({ kind: 'fouls', total, inTrouble });

  const tracked = state.players.filter((p) => p.plusMinus !== null);
  if (tracked.length > 0) {
    const best = [...tracked].sort((a, b) => b.plusMinus! - a.plusMinus! || byJersey(a, b))[0]!;
    if (best.plusMinus! > 0) {
      facts.push({ kind: 'best_plus_minus', player: ref(best), value: best.plusMinus! });
    }
  }
  return facts;
}

/** "7/12" and the rounded percentage, or null without attempts. */
export function percent(split: Split): number | null {
  return split.attempted === 0 ? null : Math.round((split.made / split.attempted) * 100);
}
