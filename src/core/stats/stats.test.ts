import { describe, expect, it } from 'vitest';
import {
  advancePeriodCommand,
  amendCommand,
  benchTechnicalCommand,
  endMatchCommand,
  foulCommand,
  freeThrowCommand,
  lineupCommand,
  minusOnePointCommand,
  opponentScoreCommand,
  shotCommand,
  substitutionCommand,
  toggleVoidCommand,
} from '../match/commands';
import { createTestMatch } from '../match/testing';
import {
  availablePeriods,
  collectRecords,
  completedGames,
  gameRecords,
  heavyFoulGames,
  lineupStats,
  pct,
  playerSummary,
  scoreFlow,
  seasonSummary,
  shotZone,
  summarizeFouls,
  summarizeShooting,
  type GameRecord,
} from './index';

type TestMatch = ReturnType<typeof createTestMatch>;

function gameOf(t: TestMatch, id: string, date: string, opponent = 'Rivals'): GameRecord {
  return {
    match: { ...t.match, id, date, opponent, status: 'finished' },
    state: t.state(),
  };
}

const at = {
  layup: { x: 0, y: 2 },
  elbow: { x: 3.5, y: 5.5 },
  leftCorner3: { x: -7, y: 0.8 },
  rightCorner3: { x: 7, y: 1 },
  leftWing3: { x: -5.5, y: 7 },
  top3: { x: 0, y: 9 },
};

describe('shot zones', () => {
  it('splits twos by the painted area', () => {
    expect(shotZone(at.layup, 2)).toBe('paint');
    expect(shotZone({ x: 2.45, y: 5.8 }, 2)).toBe('paint'); // on the lane lines
    expect(shotZone(at.elbow, 2)).toBe('midrange');
    expect(shotZone({ x: 6.7, y: 0.5 }, 2)).toBe('midrange'); // baseline two
  });

  it('splits threes into corners, wings and the top', () => {
    expect(shotZone(at.leftCorner3, 3)).toBe('corner3_left');
    expect(shotZone(at.rightCorner3, 3)).toBe('corner3_right');
    expect(shotZone(at.leftWing3, 3)).toBe('wing3_left');
    expect(shotZone({ x: 5.5, y: 7 }, 3)).toBe('wing3_right');
    expect(shotZone(at.top3, 3)).toBe('top3');
  });

  it('trusts the recorded value over the position (a corrected shot)', () => {
    expect(shotZone(at.top3, 2)).toBe('midrange');
  });
});

describe('percentages', () => {
  it('returns null rather than 0 % when nothing was attempted', () => {
    expect(pct({ made: 0, attempted: 0 })).toBeNull();
    expect(pct({ made: 0, attempted: 3 })).toBe(0);
    expect(pct({ made: 1, attempted: 4 })).toBe(25);
  });
});

describe('records and shooting', () => {
  it('counts field goals, twos, threes, free throws and zones', () => {
    const t = createTestMatch();
    const [a, b] = t.players;
    const shot = (playerId: string, point: { x: number; y: number }, made: boolean) =>
      t.push(shotCommand(t.ctx(), { playerId, point, made }));
    shot(a!.playerId, at.layup, true);
    shot(a!.playerId, at.layup, false);
    shot(a!.playerId, at.leftCorner3, true);
    shot(b!.playerId, at.top3, false);
    t.push(freeThrowCommand(t.ctx(), { playerId: b!.playerId, attempted: 2, made: 1 }));

    const { shots, freeThrows } = gameRecords(gameOf(t, 'g1', '2026-10-01'));
    const summary = summarizeShooting(shots, freeThrows);
    expect(summary.fg).toEqual({ made: 2, attempted: 4 });
    expect(summary.fg2).toEqual({ made: 1, attempted: 2 });
    expect(summary.fg3).toEqual({ made: 1, attempted: 2 });
    expect(summary.ft).toEqual({ made: 1, attempted: 2 });
    expect(summary.zones.paint).toEqual({ made: 1, attempted: 2 });
    expect(summary.zones.corner3_left).toEqual({ made: 1, attempted: 1 });
    expect(summary.zones.top3).toEqual({ made: 0, attempted: 1 });
    expect(summary.points).toBe(2 + 3 + 1);
    // Points always agree with the replayed score.
    expect(summary.points).toBe(t.state().score.us);
  });

  it('leaves out voided actions and applies corrections, like the score', () => {
    const t = createTestMatch();
    const [a, b] = t.players;
    const voided = t.push(
      shotCommand(t.ctx(), { playerId: a!.playerId, point: at.layup, made: true }),
    );
    t.push(toggleVoidCommand(t.ctx(), voided.id));
    const fixed = t.push(
      shotCommand(t.ctx(), { playerId: a!.playerId, point: at.top3, made: true }),
    );
    // It was #b, and it was a two (foot on the line).
    t.push(amendCommand(t.ctx(), fixed.id, { playerId: b!.playerId, value: 2 }));

    const { shots } = gameRecords(gameOf(t, 'g1', '2026-10-01'));
    expect(shots).toHaveLength(1);
    expect(shots[0]).toMatchObject({ playerId: b!.playerId, value: 2, zone: 'midrange' });
    expect(summarizeShooting(shots, []).points).toBe(t.state().score.us);
  });

  it('filters by player, game and period (overtime included)', () => {
    const t = createTestMatch();
    const [a, b] = t.players;
    t.push(shotCommand(t.ctx(), { playerId: a!.playerId, point: at.layup, made: true }));
    for (let i = 0; i < 3; i += 1) t.push(advancePeriodCommand(t.ctx()));
    t.push(shotCommand(t.ctx(), { playerId: b!.playerId, point: at.layup, made: true }));
    t.push(opponentScoreCommand(t.ctx(), 2));
    t.push(opponentScoreCommand(t.ctx(), 2));
    t.push(advancePeriodCommand(t.ctx())); // 4-4: overtime
    t.push(shotCommand(t.ctx(), { playerId: a!.playerId, point: at.top3, made: false }));
    const game = gameOf(t, 'g1', '2026-10-01');

    expect(availablePeriods([game])).toEqual(['Q1', 'Q2', 'Q3', 'Q4', 'OT1']);
    expect(collectRecords([game], { playerId: a!.playerId }).shots).toHaveLength(2);
    expect(collectRecords([game], { periodKey: 'OT1' }).shots).toHaveLength(1);
    expect(collectRecords([game], { periodKey: 'Q4', playerId: a!.playerId }).shots).toHaveLength(
      0,
    );
    expect(collectRecords([game], { matchId: 'other' }).shots).toHaveLength(0);
  });

  it('orders periods across formats', () => {
    const quarters = createTestMatch('quarters');
    const halves = createTestMatch('halves');
    halves.push(advancePeriodCommand(halves.ctx()));
    expect(
      availablePeriods([gameOf(halves, 'h', '2026-10-02'), gameOf(quarters, 'q', '2026-10-01')]),
    ).toEqual(['Q1', 'H1', 'H2']);
  });
});

describe('fouls', () => {
  it('groups fouls by kind, period, phase and player', () => {
    const t = createTestMatch();
    const [a, b] = t.players;
    t.push(foulCommand(t.ctx(), { playerId: a!.playerId, kind: 'personal' }));
    t.push(opponentScoreCommand(t.ctx(), 2));
    t.push(foulCommand(t.ctx(), { playerId: a!.playerId, kind: 'technical' }));
    t.push(advancePeriodCommand(t.ctx()));
    t.push(foulCommand(t.ctx(), { playerId: b!.playerId, kind: 'personal' }));
    const game = gameOf(t, 'g1', '2026-10-01');
    const summary = summarizeFouls(gameRecords(game).fouls, availablePeriods([game]));

    expect(summary.total).toBe(3);
    expect(summary.byKind).toMatchObject({ personal: 2, technical: 1 });
    expect(summary.byPeriod).toEqual([
      { periodKey: 'Q1', count: 2 },
      { periodKey: 'Q2', count: 1 },
    ]);
    // Q1: foul, score, foul -> first is early, last is late. Q2: a lone action is "middle".
    expect(summary.byPhase).toEqual({ early: 1, middle: 1, late: 1 });
    expect(summary.byPlayer[0]).toMatchObject({ playerId: a!.playerId, total: 2 });
  });

  it('finds games finished with 4 fouls or more', () => {
    const t = createTestMatch();
    const [a, b] = t.players;
    for (let i = 0; i < 4; i += 1)
      t.push(foulCommand(t.ctx(), { playerId: a!.playerId, kind: 'personal' }));
    t.push(foulCommand(t.ctx(), { playerId: b!.playerId, kind: 'personal' }));
    expect(heavyFoulGames([gameOf(t, 'g1', '2026-10-01')])).toEqual([
      { matchId: 'g1', playerId: a!.playerId, fouls: 4 },
    ]);
  });
});

describe('score flow', () => {
  it('follows every scoring change, including "−1", never below 0', () => {
    const t = createTestMatch();
    const [a] = t.players;
    t.push(opponentScoreCommand(t.ctx(), 3));
    t.push(shotCommand(t.ctx(), { playerId: a!.playerId, point: at.layup, made: true }));
    t.push(shotCommand(t.ctx(), { playerId: a!.playerId, point: at.layup, made: false }));
    t.push(minusOnePointCommand(t.ctx(), 'them'));
    t.push(advancePeriodCommand(t.ctx()));
    t.push(freeThrowCommand(t.ctx(), { playerId: a!.playerId, attempted: 2, made: 2 }));
    const flow = scoreFlow(gameOf(t, 'g1', '2026-10-01'));

    expect(flow.map((p) => [p.us, p.them])).toEqual([
      [0, 0],
      [0, 3],
      [2, 3],
      [2, 2],
      [4, 2],
    ]);
    expect(flow.at(-1)).toMatchObject({ periodKey: 'Q2', margin: 2 });
    expect(flow.at(-1)!.us).toBe(t.state().score.us);
  });
});

describe('season and player', () => {
  function season() {
    const g1 = createTestMatch();
    const [a, b] = g1.players;
    g1.push(shotCommand(g1.ctx(), { playerId: a!.playerId, point: at.layup, made: true }));
    g1.push(shotCommand(g1.ctx(), { playerId: a!.playerId, point: at.top3, made: true }));
    g1.push(opponentScoreCommand(g1.ctx(), 2));
    for (let i = 0; i < 5; i += 1)
      g1.push(foulCommand(g1.ctx(), { playerId: b!.playerId, kind: 'personal' }));
    g1.push(benchTechnicalCommand(g1.ctx(), 'coach'));
    for (let i = 0; i < 3; i += 1) g1.push(advancePeriodCommand(g1.ctx()));
    g1.push(endMatchCommand(g1.ctx()));

    const g2 = createTestMatch();
    g2.push(shotCommand(g2.ctx(), { playerId: a!.playerId, point: at.layup, made: false }));
    g2.push(opponentScoreCommand(g2.ctx(), 3));
    for (let i = 0; i < 3; i += 1) g2.push(advancePeriodCommand(g2.ctx()));
    g2.push(endMatchCommand(g2.ctx()));

    const live = createTestMatch();
    live.push(shotCommand(live.ctx(), { playerId: a!.playerId, point: at.layup, made: true }));

    return {
      a: a!.playerId,
      b: b!.playerId,
      games: [
        gameOf(g2, 'g2', '2026-10-08', 'Beta'),
        gameOf(live, 'g3', '2026-10-15', 'Gamma'),
        gameOf(g1, 'g1', '2026-10-01', 'Alpha'),
      ],
    };
  }

  it('only counts ended games, oldest first', () => {
    const { games } = season();
    expect(completedGames(games).map((g) => g.match.id)).toEqual(['g1', 'g2']);
  });

  it('computes the record, averages and technicals', () => {
    const summary = seasonSummary(season().games);
    expect(summary).toMatchObject({ games: 2, won: 1, lost: 1, tied: 0 });
    expect(summary.averages).toEqual({ pointsFor: 2.5, pointsAgainst: 2.5, margin: 0 });
    expect(summary.results.map((r) => [r.opponent, r.outcome])).toEqual([
      ['Alpha', 'won'],
      ['Beta', 'lost'],
    ]);
    expect(summary.shooting.fg).toEqual({ made: 2, attempted: 3 });
    expect(summary.technicals).toEqual({ coach: 1, bench: 0 });
  });

  it('has no averages before the first completed game', () => {
    expect(seasonSummary([]).averages).toBeNull();
  });

  it('builds a player card from the games they played', () => {
    const { games, a, b } = season();
    const shooter = playerSummary(games, a);
    expect(shooter.games).toBe(2);
    expect(shooter.averages).toEqual({ points: 2.5, fouls: 0, plusMinus: null, minutes: null });
    expect(shooter.lines.map((l) => l.points)).toEqual([5, 0]);
    expect(shooter.shooting.fg3).toEqual({ made: 1, attempted: 1 });

    const fouler = playerSummary(games, b);
    expect(fouler.fourPlusFoulGames).toBe(1);
    expect(fouler.fouledOutGames).toBe(1);
    expect(playerSummary(games, 'nobody').averages).toBeNull();
  });
});

describe('playing time and lineups over the season', () => {
  /** A finished game: #0–#4 start, #5 replaces #0 at 5:00 of Q1, #0 comes back in Q2. */
  function game(id: string, date: string, withLineups: boolean): GameRecord {
    const t = createTestMatch('quarters', 6);
    const pid = (i: number) => t.players[i]!.playerId;
    if (withLineups) t.push(lineupCommand(t.ctx(), [0, 1, 2, 3, 4].map(pid)));
    t.push(shotCommand(t.ctx(), { playerId: pid(1), point: at.layup, made: true }));
    if (withLineups) {
      t.push(substitutionCommand(t.ctx(), { remaining: 300, inIds: [pid(5)], outIds: [pid(0)] }));
    }
    t.push(opponentScoreCommand(t.ctx(), 3));
    t.push(advancePeriodCommand(t.ctx()));
    if (withLineups) t.push(lineupCommand(t.ctx(), [0, 1, 2, 3, 4].map(pid)));
    t.push(advancePeriodCommand(t.ctx()));
    t.push(advancePeriodCommand(t.ctx()));
    t.push(endMatchCommand(t.ctx()));
    return gameOf(t, id, date);
  }

  it('averages minutes and plus-minus only over games with lineups', () => {
    const games = [game('g1', '2026-11-01', true), game('g2', '2026-11-08', false)];
    const zero = playerSummary(games, games[0]!.match.players[0]!.playerId);
    expect(zero.games).toBe(2);
    expect(zero.averages!.minutes).toBe(35); // 5 minutes in Q1, then Q2 to Q4
    expect(zero.averages!.plusMinus).toBe(2);
    expect(zero.lines.map((l) => l.seconds)).toEqual([2100, null]);
    const sixth = playerSummary(games, games[0]!.match.players[5]!.playerId);
    expect(sixth.averages!.minutes).toBe(5);
    expect(sixth.averages!.plusMinus).toBe(-3);
  });

  it('has no minutes or plus-minus when no game had lineups', () => {
    const games = [game('g2', '2026-11-08', false)];
    const zero = playerSummary(games, games[0]!.match.players[0]!.playerId);
    expect(zero.averages).toMatchObject({ minutes: null, plusMinus: null });
    expect(lineupStats(games)).toEqual([]);
  });

  it('adds each five up across games', () => {
    const games = [game('g1', '2026-11-01', true), game('g3', '2026-11-15', true)];
    const [starters, bench] = lineupStats(games);
    expect(starters).toMatchObject({ games: 2, seconds: 2 * 2100, pointsFor: 4, plusMinus: 4 });
    expect(bench).toMatchObject({ games: 2, seconds: 2 * 300, pointsAgainst: 6, plusMinus: -6 });
  });
});
