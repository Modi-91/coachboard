import { describe, expect, it } from 'vitest';
import {
  advancePeriodCommand,
  endMatchCommand,
  foulCommand,
  freeThrowCommand,
  lineupCommand,
  opponentScoreCommand,
  shotCommand,
} from '../match/commands';
import { createTestMatch } from '../match/testing';
import { keyFacts, percent, type KeyFact } from './facts';

const find = <K extends KeyFact['kind']>(facts: KeyFact[], kind: K) =>
  facts.find((f) => f.kind === kind) as Extract<KeyFact, { kind: K }> | undefined;

/** Players #4 to #9. Q1: we win 7-2. Q2: we lose 2-6. Then the game ends. */
function playedGame(withLineup = false) {
  const t = createTestMatch('quarters', 6);
  const [a, b, c] = t.players;
  if (withLineup) {
    t.push(
      lineupCommand(
        t.ctx(),
        t.players.slice(0, 5).map((p) => p.playerId),
      ),
    );
  }
  t.push(shotCommand(t.ctx(), { playerId: a!.playerId, made: true, value: 3 }));
  t.push(shotCommand(t.ctx(), { playerId: b!.playerId, made: true, value: 2 }));
  t.push(shotCommand(t.ctx(), { playerId: a!.playerId, made: false, value: 3 }));
  t.push(freeThrowCommand(t.ctx(), { playerId: b!.playerId, attempted: 2, made: 2 }));
  t.push(opponentScoreCommand(t.ctx(), 2));
  t.push(advancePeriodCommand(t.ctx()));
  t.push(shotCommand(t.ctx(), { playerId: c!.playerId, made: true, value: 2 }));
  t.push(opponentScoreCommand(t.ctx(), 3));
  t.push(opponentScoreCommand(t.ctx(), 3));
  for (let i = 0; i < 4; i++)
    t.push(foulCommand(t.ctx(), { playerId: c!.playerId, kind: 'personal' }));
  t.push(endMatchCommand(t.ctx()));
  return t;
}

describe('key facts of a game', () => {
  it('starts with the result and the top scorers, ties included', () => {
    const t = playedGame();
    const facts = keyFacts(t.match, t.state());
    expect(facts[0]).toEqual({ kind: 'result', outcome: 'won', us: 9, them: 8, margin: 1 });
    // #4 has 3 points and #5 has 4: #5 is the top scorer.
    expect(find(facts, 'top_scorer')).toEqual({
      kind: 'top_scorer',
      points: 4,
      players: [{ jersey: '5', lastName: 'Last1' }],
    });
  });

  it('names the weakest and the best period by score difference', () => {
    const facts = keyFacts(playedGame().match, playedGame().state());
    expect(find(facts, 'weakest_period')).toMatchObject({ period: 2, us: 2, them: 6 });
    expect(find(facts, 'best_period')).toMatchObject({ period: 1, us: 7, them: 2 });
  });

  it('gives free throws, three-pointers and players in foul trouble', () => {
    const t = playedGame();
    const facts = keyFacts(t.match, t.state());
    expect(find(facts, 'free_throws')?.split).toEqual({ made: 2, attempted: 2 });
    expect(find(facts, 'three_points')?.split).toEqual({ made: 1, attempted: 2 });
    expect(find(facts, 'fouls')).toEqual({
      kind: 'fouls',
      total: 4,
      inTrouble: [{ jersey: '6', lastName: 'Last2', fouls: 4, fouledOut: false }],
    });
  });

  it('adds the best plus-minus only when lineups were recorded', () => {
    expect(find(keyFacts(playedGame().match, playedGame().state()), 'best_plus_minus')).toBe(
      undefined,
    );
    const t = playedGame(true);
    expect(find(keyFacts(t.match, t.state()), 'best_plus_minus')).toMatchObject({ value: 1 });
  });

  it('says only the score for an empty game', () => {
    const t = createTestMatch();
    t.push(endMatchCommand(t.ctx()));
    expect(keyFacts(t.match, t.state())).toEqual([
      { kind: 'result', outcome: 'tied', us: 0, them: 0, margin: 0 },
    ]);
  });

  it('rounds percentages and has none without attempts', () => {
    expect(percent({ made: 1, attempted: 3 })).toBe(33);
    expect(percent({ made: 0, attempted: 0 })).toBe(null);
  });
});
