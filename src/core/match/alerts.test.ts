import { describe, expect, it } from 'vitest';
import { DEFAULT_LIVE_ALERTS, missedStreak, newAlerts, opponentRun } from './alerts';
import {
  advancePeriodCommand,
  foulCommand,
  freeThrowCommand,
  opponentFoulCommand,
  opponentScoreCommand,
  shotCommand,
  timeoutCommand,
  undoLastCommand,
} from './commands';
import { createTestMatch } from './testing';

const miss = { point: { x: 0, y: 9 }, made: false };
const make = { point: { x: 0, y: 2 }, made: true };

/** Pushes one event and returns the alerts it raised. */
function step(
  t: ReturnType<typeof createTestMatch>,
  build: (c: ReturnType<typeof t.ctx>) => Parameters<typeof t.push>[0],
  settings = DEFAULT_LIVE_ALERTS,
) {
  const before = t.state();
  t.push(build(t.ctx()));
  return newAlerts(before, t.state(), t.match, settings);
}

describe('live alerts', () => {
  it('flags the 4th foul once, then the fouled-out player', () => {
    const t = createTestMatch();
    const id = t.players[0]!.playerId;
    const foul = (c: ReturnType<typeof t.ctx>) =>
      foulCommand(c, { playerId: id, kind: 'personal' });
    expect(step(t, foul)).toEqual([]);
    expect(step(t, foul)).toEqual([]);
    expect(step(t, foul)).toEqual([]);
    // The 4th team foul of the quarter also puts the team in the penalty.
    expect(step(t, foul)).toEqual([
      { kind: 'foul_trouble', playerId: id, fouls: 4 },
      { kind: 'team_penalty', team: 'us' },
    ]);
    expect(step(t, foul)).toEqual([{ kind: 'fouled_out', playerId: id }]);
  });

  it('flags the team penalty of both teams when it starts', () => {
    const t = createTestMatch();
    const alerts = [1, 2, 3, 4].map(() => step(t, opponentFoulCommand));
    expect(alerts.slice(0, 3).flat()).toEqual([]);
    expect(alerts[3]).toEqual([{ kind: 'team_penalty', team: 'them' }]);
  });

  it('flags a missed-shot streak at the chosen length, and resets on a make', () => {
    const t = createTestMatch();
    const id = t.players[1]!.playerId;
    const shoot = (made: boolean) => (c: ReturnType<typeof t.ctx>) =>
      shotCommand(c, { playerId: id, ...(made ? make : miss) });
    step(t, shoot(false));
    step(t, shoot(false));
    expect(step(t, shoot(false))).toEqual([{ kind: 'missed_streak', playerId: id, count: 3 }]);
    expect(step(t, shoot(false))).toEqual([]);
    expect(missedStreak(t.state(), id)).toBe(4);
    step(t, shoot(true));
    expect(missedStreak(t.state(), id)).toBe(0);
    const two = { ...DEFAULT_LIVE_ALERTS, missedStreak: 2 };
    step(t, shoot(false), two);
    expect(step(t, shoot(false), two)).toHaveLength(1);
  });

  it('flags an opponent run once it reaches the threshold, across a period break', () => {
    const t = createTestMatch();
    step(t, (c) => shotCommand(c, { playerId: t.players[0]!.playerId, ...make }));
    expect(step(t, (c) => opponentScoreCommand(c, 3))).toEqual([]);
    expect(step(t, (c) => opponentScoreCommand(c, 3))).toEqual([]);
    step(t, advancePeriodCommand);
    expect(step(t, (c) => opponentScoreCommand(c, 2))).toEqual([
      { kind: 'opponent_run', points: 8 },
    ]);
    expect(step(t, (c) => opponentScoreCommand(c, 2))).toEqual([]);
    expect(opponentRun(t.state())).toBe(10);
    step(t, (c) =>
      freeThrowCommand(c, { playerId: t.players[0]!.playerId, attempted: 2, made: 1 }),
    );
    expect(opponentRun(t.state())).toBe(0);
  });

  it('flags the last timeout of the half', () => {
    const t = createTestMatch();
    expect(step(t, (c) => timeoutCommand(c, 'us'))).toEqual([{ kind: 'last_timeout', team: 'us' }]);
  });

  it('stays silent on an undo, and when switched off', () => {
    const t = createTestMatch();
    const id = t.players[0]!.playerId;
    for (let i = 0; i < 3; i += 1) t.push(foulCommand(t.ctx(), { playerId: id, kind: 'personal' }));
    const off = { ...DEFAULT_LIVE_ALERTS, enabled: false };
    expect(step(t, (c) => foulCommand(c, { playerId: id, kind: 'personal' }), off)).toEqual([]);
    expect(step(t, undoLastCommand)).toEqual([]);
  });
});
