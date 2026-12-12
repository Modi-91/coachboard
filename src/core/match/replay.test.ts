import { describe, expect, it } from 'vitest';
import { DomainError } from '../errors';
import { mergeEvents, sortEvents } from '../events/order';
import { matchEventSchema } from '../schemas/match';
import {
  advancePeriodCommand,
  amendCommand,
  benchTechnicalCommand,
  endMatchCommand,
  foulCommand,
  freeThrowCommand,
  lineupCommand,
  lineupSize,
  minusOneOpponentFoulCommand,
  minusOnePlayerFoulCommand,
  minusOnePointCommand,
  opponentFoulCommand,
  opponentScoreCommand,
  playersWithFouls,
  shotCommand,
  substitutionCommand,
  timeoutCommand,
  toggleVoidCommand,
  undoLastCommand,
} from './commands';
import { periodInfo, periodSeconds, teamFoulPeriod } from './periods';
import { createTestMatch } from './testing';

const corner3 = { x: 7, y: 0.8 };
const layup = { x: 0, y: 2 };

function expectCode(fn: () => unknown, code: string) {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe(code);
    return;
  }
  throw new Error(`expected ${code}`);
}

describe('scoring', () => {
  it('derives our score from shots and free throws, and theirs from quick buttons', () => {
    const m = createTestMatch();
    const [a, b] = m.players;
    m.push(shotCommand(m.ctx(), { playerId: a!.playerId, point: corner3, made: true }));
    m.push(shotCommand(m.ctx(), { playerId: a!.playerId, point: layup, made: false }));
    m.push(shotCommand(m.ctx(), { playerId: b!.playerId, point: layup, made: true }));
    m.push(freeThrowCommand(m.ctx(), { playerId: b!.playerId, attempted: 2, made: 1 }));
    m.push(opponentScoreCommand(m.ctx(), 3));
    m.push(opponentScoreCommand(m.ctx(), 2));

    const s = m.state();
    expect(s.score).toEqual({ us: 6, them: 5 });
    const lineA = s.players.find((p) => p.playerId === a!.playerId)!;
    expect(lineA.shooting).toMatchObject({ fg3a: 1, fg3m: 1, fg2a: 1, fg2m: 0 });
    expect(lineA.points).toBe(3);
    const lineB = s.players.find((p) => p.playerId === b!.playerId)!;
    expect(lineB.shooting).toMatchObject({ fta: 2, ftm: 1, fg2m: 1 });
    expect(lineB.points).toBe(3);
  });

  it('deduces the shot value from the position, and allows overriding it', () => {
    const m = createTestMatch();
    const p = m.players[0]!.playerId;
    const auto = shotCommand(m.ctx(), { playerId: p, point: corner3, made: true });
    expect(auto.payload).toMatchObject({ value: 3, valueOverridden: false });
    const forced = shotCommand(m.ctx(), { playerId: p, point: corner3, made: true, value: 2 });
    expect(forced.payload).toMatchObject({ value: 2, valueOverridden: true });
  });

  it('tracks points per period', () => {
    const m = createTestMatch();
    const p = m.players[0]!.playerId;
    m.push(shotCommand(m.ctx(), { playerId: p, point: layup, made: true }));
    m.push(advancePeriodCommand(m.ctx()));
    m.push(opponentScoreCommand(m.ctx(), 3));
    m.push(advancePeriodCommand(m.ctx()));
    expect(m.state().scoreByPeriod).toEqual({ us: [2, 0, 0], them: [0, 3, 0] });
  });
});

describe('"−1" corrections', () => {
  it('lowers the opponent score but never below 0', () => {
    const m = createTestMatch();
    expectCode(() => minusOnePointCommand(m.ctx(), 'them'), 'NOTHING_TO_CORRECT');
    m.push(opponentScoreCommand(m.ctx(), 1));
    m.push(minusOnePointCommand(m.ctx(), 'them'));
    expect(m.state().score.them).toBe(0);
    expectCode(() => minusOnePointCommand(m.ctx(), 'them'), 'NOTHING_TO_CORRECT');
  });

  it('adjusts our score without changing shooting percentages', () => {
    const m = createTestMatch();
    const p = m.players[0]!.playerId;
    m.push(shotCommand(m.ctx(), { playerId: p, point: layup, made: true }));
    m.push(minusOnePointCommand(m.ctx(), 'us'));
    const s = m.state();
    expect(s.score.us).toBe(1);
    expect(s.players[0]!.shooting).toMatchObject({ fg2a: 1, fg2m: 1 });
    expect(s.players[0]!.points).toBe(2); // player points come from shots only
  });

  it('lowers the opponent team fouls of the current period, never below 0', () => {
    const m = createTestMatch();
    expectCode(() => minusOneOpponentFoulCommand(m.ctx()), 'NOTHING_TO_CORRECT');
    m.push(opponentFoulCommand(m.ctx()));
    m.push(opponentFoulCommand(m.ctx()));
    m.push(minusOneOpponentFoulCommand(m.ctx()));
    expect(m.state().teamFouls.them).toBe(1);
  });

  it('removes the last foul of one of our players and updates alerts and team fouls', () => {
    const m = createTestMatch();
    const p = m.players[0]!.playerId;
    expect(playersWithFouls(m.state())).toHaveLength(0);
    for (let i = 0; i < 5; i += 1) m.push(foulCommand(m.ctx(), { playerId: p, kind: 'personal' }));
    expect(m.state().players[0]!.status).toBe('fouled_out');
    expect(playersWithFouls(m.state()).map((x) => x.playerId)).toEqual([p]);

    m.push(minusOnePlayerFoulCommand(m.ctx(), p));
    const s = m.state();
    expect(s.players[0]!.fouls.total).toBe(4);
    expect(s.players[0]!.status).toBe('warning');
    expect(s.teamFouls.us).toBe(4);
  });

  it('records each correction as an event visible in the history, and can undo it', () => {
    const m = createTestMatch();
    m.push(opponentScoreCommand(m.ctx(), 2));
    const minus = m.push(minusOnePointCommand(m.ctx(), 'them'));
    expect(m.state().history[0]!.event.id).toBe(minus.id);
    m.push(toggleVoidCommand(m.ctx(), minus.id));
    expect(m.state().score.them).toBe(2);
    expect(m.events).toHaveLength(3); // nothing deleted
  });

  it('can restore a foul removed with "−1"', () => {
    const m = createTestMatch();
    const p = m.players[0]!.playerId;
    const foul = m.push(foulCommand(m.ctx(), { playerId: p, kind: 'personal' }));
    m.push(minusOnePlayerFoulCommand(m.ctx(), p));
    expect(m.state().history.find((h) => h.event.id === foul.id)!.voided).toBe(true);
    m.push(toggleVoidCommand(m.ctx(), foul.id));
    expect(m.state().players[0]!.fouls.total).toBe(1);
  });
});

describe('foul rules (FIBA)', () => {
  it('flags a player at 4 fouls and fouls them out at 5', () => {
    const m = createTestMatch();
    const p = m.players[0]!.playerId;
    for (let i = 0; i < 4; i += 1) m.push(foulCommand(m.ctx(), { playerId: p, kind: 'personal' }));
    expect(m.state().players[0]!.status).toBe('warning');
    m.push(foulCommand(m.ctx(), { playerId: p, kind: 'personal' }));
    expect(m.state().players[0]).toMatchObject({
      status: 'fouled_out',
      fouledOutReason: 'personal_limit',
    });
    expectCode(
      () => shotCommand(m.ctx(), { playerId: p, point: layup, made: true }),
      'PLAYER_FOULED_OUT',
    );
    expectCode(() => foulCommand(m.ctx(), { playerId: p, kind: 'personal' }), 'PLAYER_FOULED_OUT');
  });

  it.each([
    [['technical', 'technical'], 'two_technical'],
    [['unsportsmanlike', 'unsportsmanlike'], 'two_unsportsmanlike'],
    [['technical', 'unsportsmanlike'], 'technical_and_unsportsmanlike'],
    [['disqualifying'], 'disqualifying'],
  ] as const)('disqualifies after %j', (kinds, reason) => {
    const m = createTestMatch();
    const p = m.players[0]!.playerId;
    for (const kind of kinds) m.push(foulCommand(m.ctx(), { playerId: p, kind }));
    expect(m.state().players[0]).toMatchObject({ status: 'fouled_out', fouledOutReason: reason });
  });

  it('does not disqualify after 1 technical and personals below the limit', () => {
    const m = createTestMatch();
    const p = m.players[0]!.playerId;
    m.push(foulCommand(m.ctx(), { playerId: p, kind: 'technical' }));
    m.push(foulCommand(m.ctx(), { playerId: p, kind: 'personal' }));
    expect(m.state().players[0]!.status).toBe('ok');
  });

  it('counts team fouls per period and flags the penalty at the limit', () => {
    const m = createTestMatch();
    const ids = m.players.map((p) => p.playerId);
    for (let i = 0; i < 3; i += 1)
      m.push(foulCommand(m.ctx(), { playerId: ids[i]!, kind: 'personal' }));
    expect(m.state().inPenalty.us).toBe(false);
    m.push(foulCommand(m.ctx(), { playerId: ids[3]!, kind: 'technical' }));
    expect(m.state().teamFouls.us).toBe(4);
    expect(m.state().inPenalty.us).toBe(true);
    m.push(advancePeriodCommand(m.ctx()));
    expect(m.state().teamFouls).toEqual({ us: 0, them: 0 });
    expect(m.state().inPenalty.us).toBe(false);
  });

  it('uses a configurable limit for halves (7 by default)', () => {
    const m = createTestMatch('halves');
    for (let i = 0; i < 6; i += 1) m.push(opponentFoulCommand(m.ctx()));
    expect(m.state().inPenalty.them).toBe(false);
    m.push(opponentFoulCommand(m.ctx()));
    expect(m.state().inPenalty.them).toBe(true);
  });

  it('keeps coach and bench technicals out of team fouls', () => {
    const m = createTestMatch();
    m.push(benchTechnicalCommand(m.ctx(), 'coach'));
    m.push(benchTechnicalCommand(m.ctx(), 'bench'));
    const s = m.state();
    expect(s.teamFouls.us).toBe(0);
    expect(s.coach).toEqual({ coachTechnicals: 1, benchTechnicals: 1, ejected: false });
  });

  it('ejects the coach after 2 personal technicals', () => {
    const m = createTestMatch();
    m.push(benchTechnicalCommand(m.ctx(), 'coach'));
    m.push(benchTechnicalCommand(m.ctx(), 'coach'));
    expect(m.state().coach.ejected).toBe(true);
  });

  it('ejects the coach after 3 technicals including the bench', () => {
    const m = createTestMatch();
    m.push(benchTechnicalCommand(m.ctx(), 'coach'));
    m.push(benchTechnicalCommand(m.ctx(), 'bench'));
    expect(m.state().coach.ejected).toBe(false);
    m.push(benchTechnicalCommand(m.ctx(), 'bench'));
    expect(m.state().coach.ejected).toBe(true);
  });
});

describe('periods and overtime', () => {
  it('advances through regulation, then only allows overtime on a tie', () => {
    const m = createTestMatch();
    for (let i = 0; i < 3; i += 1) m.push(advancePeriodCommand(m.ctx()));
    m.push(opponentScoreCommand(m.ctx(), 2));
    expect(m.state()).toMatchObject({ period: 4, nextPeriod: null });
    expectCode(() => advancePeriodCommand(m.ctx()), 'CANNOT_ADVANCE_PERIOD');

    m.push(shotCommand(m.ctx(), { playerId: m.players[0]!.playerId, point: layup, made: true }));
    expect(m.state().nextPeriod).toBe('overtime');
    m.push(advancePeriodCommand(m.ctx()));
    expect(m.state()).toMatchObject({ period: 5, overtime: true });
    expect(periodInfo(5, 'quarters')).toEqual({ kind: 'OT', n: 1 });
  });

  it('allows as many overtimes as needed, also with halves', () => {
    const m = createTestMatch('halves');
    m.push(advancePeriodCommand(m.ctx()));
    m.push(advancePeriodCommand(m.ctx())); // tied 0-0: OT1
    m.push(advancePeriodCommand(m.ctx())); // still tied: OT2
    expect(m.state()).toMatchObject({ period: 4, overtime: true });
    expect(periodInfo(4, 'halves')).toEqual({ kind: 'OT', n: 2 });
  });

  it('adds overtime team fouls to the last regulation period', () => {
    expect(teamFoulPeriod(5, 'quarters')).toBe(4);
    expect(teamFoulPeriod(3, 'halves')).toBe(2);

    const m = createTestMatch();
    for (let i = 0; i < 3; i += 1) m.push(advancePeriodCommand(m.ctx()));
    for (let i = 0; i < 3; i += 1) m.push(opponentFoulCommand(m.ctx()));
    m.push(advancePeriodCommand(m.ctx())); // OT1 (0-0)
    expect(m.state().teamFouls.them).toBe(3);
    m.push(opponentFoulCommand(m.ctx()));
    expect(m.state().teamFouls.them).toBe(4);
    expect(m.state().inPenalty.them).toBe(true);
    expect(m.state().teamFoulsByPeriod.them).toEqual([0, 0, 0, 4]);
  });

  it('shows overtime points as their own period', () => {
    const m = createTestMatch('halves');
    m.push(advancePeriodCommand(m.ctx()));
    m.push(advancePeriodCommand(m.ctx()));
    m.push(opponentScoreCommand(m.ctx(), 3));
    expect(m.state().scoreByPeriod.them).toEqual([0, 0, 3]);
  });
});

describe('undo, history and amendments', () => {
  it('undoes the last action with a void event, and undo again goes further back', () => {
    const m = createTestMatch();
    const p = m.players[0]!.playerId;
    expectCode(() => undoLastCommand(m.ctx()), 'NOTHING_TO_UNDO');
    m.push(shotCommand(m.ctx(), { playerId: p, point: corner3, made: true }));
    m.push(opponentScoreCommand(m.ctx(), 2));
    m.push(undoLastCommand(m.ctx()));
    expect(m.state().score).toEqual({ us: 3, them: 0 });
    m.push(undoLastCommand(m.ctx()));
    expect(m.state().score).toEqual({ us: 0, them: 0 });
    expect(m.events).toHaveLength(4);
    expect(m.state().history.filter((h) => h.voided)).toHaveLength(2);
  });

  it('restores a cancelled event by cancelling the void (void of void)', () => {
    const m = createTestMatch();
    const shot = m.push(
      shotCommand(m.ctx(), { playerId: m.players[0]!.playerId, point: layup, made: true }),
    );
    m.push(toggleVoidCommand(m.ctx(), shot.id));
    expect(m.state().score.us).toBe(0);
    m.push(toggleVoidCommand(m.ctx(), shot.id));
    expect(m.state().score.us).toBe(2);
    expect(m.state().history.find((h) => h.event.id === shot.id)!.voided).toBe(false);
  });

  it('undoing a period change goes back to the previous period', () => {
    const m = createTestMatch();
    m.push(advancePeriodCommand(m.ctx()));
    m.push(undoLastCommand(m.ctx()));
    expect(m.state().period).toBe(1);
  });

  it('amends a shot (player, result and value follow the new position)', () => {
    const m = createTestMatch();
    const [a, b] = m.players;
    const shot = m.push(shotCommand(m.ctx(), { playerId: a!.playerId, point: layup, made: false }));
    m.push(amendCommand(m.ctx(), shot.id, { playerId: b!.playerId, made: true, ...corner3 }));
    const s = m.state();
    expect(s.score.us).toBe(3);
    expect(s.players.find((p) => p.playerId === a!.playerId)!.shooting.fg2a).toBe(0);
    expect(s.players.find((p) => p.playerId === b!.playerId)!.shooting).toMatchObject({
      fg3a: 1,
      fg3m: 1,
    });
    expect(s.history.find((h) => h.event.id === shot.id)!.amended).toBe(true);
  });

  it('amends a foul type, and voiding the amendment restores the original', () => {
    const m = createTestMatch();
    const p = m.players[0]!.playerId;
    const foul = m.push(foulCommand(m.ctx(), { playerId: p, kind: 'personal' }));
    const fix = m.push(amendCommand(m.ctx(), foul.id, { kind: 'disqualifying' }));
    expect(m.state().players[0]!.status).toBe('fouled_out');
    m.push(toggleVoidCommand(m.ctx(), fix.id));
    expect(m.state().players[0]!.status).toBe('ok');
  });

  it('ends the match, blocks new actions, and can be resumed by undoing the end', () => {
    const m = createTestMatch();
    m.push(endMatchCommand(m.ctx()));
    expect(m.state().ended).toBe(true);
    expectCode(() => opponentScoreCommand(m.ctx(), 2), 'MATCH_ENDED');
    m.push(undoLastCommand(m.ctx()));
    expect(m.state().ended).toBe(false);
  });

  it('refuses players who are not in the game', () => {
    const m = createTestMatch();
    expectCode(
      () => shotCommand(m.ctx(), { playerId: crypto.randomUUID(), point: layup, made: true }),
      'PLAYER_NOT_IN_MATCH',
    );
  });
});

describe('event ordering and merge', () => {
  it('orders by sequence number, not by wall-clock time', () => {
    const m = createTestMatch();
    m.push(opponentScoreCommand(m.ctx(), 2));
    m.push(opponentScoreCommand(m.ctx(), 3));
    const [first, second] = m.events;
    // A phone clock going backwards must not change the order.
    const skewed = [{ ...second!, createdAt: '2020-01-01T00:00:00.000Z' }, first!];
    expect(sortEvents(skewed).map((e) => e.seq)).toEqual([1, 2]);
  });

  it('breaks sequence ties by device id', () => {
    const a = { seq: 3, deviceId: 'b' };
    const b = { seq: 3, deviceId: 'a' };
    expect(sortEvents([a, b])).toEqual([b, a]);
  });

  it('merges imports idempotently (no duplicates when importing twice)', () => {
    const m = createTestMatch();
    const p = m.players[0]!.playerId;
    m.push(shotCommand(m.ctx(), { playerId: p, point: layup, made: true }));
    m.push(opponentScoreCommand(m.ctx(), 2));
    const local = m.events.slice(0, 1);
    const once = mergeEvents(local, m.events);
    expect(once.added).toHaveLength(1);
    const twice = mergeEvents(once.events, m.events);
    expect(twice.added).toHaveLength(0);
    expect(twice.events).toHaveLength(2);
  });

  it('produces events that pass schema validation', () => {
    const m = createTestMatch();
    const p = m.players[0]!.playerId;
    m.push(shotCommand(m.ctx(), { playerId: p, point: corner3, made: true }));
    m.push(freeThrowCommand(m.ctx(), { playerId: p, attempted: 3, made: 2 }));
    m.push(foulCommand(m.ctx(), { playerId: p, kind: 'personal' }));
    m.push(minusOnePlayerFoulCommand(m.ctx(), p));
    m.push(advancePeriodCommand(m.ctx()));
    m.push(undoLastCommand(m.ctx()));
    for (const event of m.events) expect(matchEventSchema.safeParse(event).success).toBe(true);
  });
});

describe('timeouts', () => {
  const advance = (m: ReturnType<typeof createTestMatch>, times: number) => {
    for (let i = 0; i < times; i += 1) m.push(advancePeriodCommand(m.ctx()));
  };

  it('starts with the FIBA quotas: 2 in the first half for each team', () => {
    const s = createTestMatch().state();
    expect(s.timeouts.us).toMatchObject({ used: 0, allowed: 2, remaining: 2, last: false });
    expect(s.timeouts.them).toMatchObject({ used: 0, allowed: 2, remaining: 2 });
  });

  it('counts each team separately and flags the last one', () => {
    const m = createTestMatch();
    m.push(timeoutCommand(m.ctx(), 'us'));
    m.push(timeoutCommand(m.ctx(), 'them'));
    m.push(timeoutCommand(m.ctx(), 'them'));
    const s = m.state();
    expect(s.timeouts.us).toMatchObject({ used: 1, remaining: 1, last: true });
    expect(s.timeouts.them).toMatchObject({ used: 2, remaining: 0, last: false });
    expect(s.timeouts.us.byPeriod).toEqual([1]);
  });

  it('refuses a timeout once the half quota is used', () => {
    const m = createTestMatch();
    m.push(timeoutCommand(m.ctx(), 'us'));
    advance(m, 1); // Q2: still the first half
    m.push(timeoutCommand(m.ctx(), 'us'));
    expectCode(() => timeoutCommand(m.ctx(), 'us'), 'NO_TIMEOUTS_LEFT');
    expect(m.state().timeouts.us.byPeriod).toEqual([1, 1]);
  });

  it('gives 3 new timeouts in the second half; unused ones are lost', () => {
    const m = createTestMatch();
    advance(m, 2); // Q3
    expect(m.state().timeouts.us).toMatchObject({ used: 0, allowed: 3, remaining: 3 });
    m.push(timeoutCommand(m.ctx(), 'us'));
    advance(m, 1); // Q4: same half
    expect(m.state().timeouts.us).toMatchObject({ used: 1, remaining: 2 });
  });

  it('gives 1 timeout per overtime', () => {
    const m = createTestMatch();
    advance(m, 3); // Q4, tied 0–0
    m.push(timeoutCommand(m.ctx(), 'us'));
    advance(m, 1); // OT1
    expect(m.state().timeouts.us).toMatchObject({ used: 0, allowed: 1, remaining: 1 });
    m.push(timeoutCommand(m.ctx(), 'us'));
    expectCode(() => timeoutCommand(m.ctx(), 'us'), 'NO_TIMEOUTS_LEFT');
    advance(m, 1); // OT2: a new one
    expect(m.state().timeouts.us.remaining).toBe(1);
  });

  it('uses the same quotas per half with the two-halves format', () => {
    const m = createTestMatch('halves');
    expect(m.state().timeouts.us.allowed).toBe(2);
    advance(m, 1);
    expect(m.state().timeouts.us.allowed).toBe(3);
  });

  it('follows quotas set in the match rules', () => {
    const m = createTestMatch();
    m.match.rules = { ...m.match.rules, timeouts: { firstHalf: 1, secondHalf: 1, overtime: 0 } };
    m.push(timeoutCommand(m.ctx(), 'them'));
    expectCode(() => timeoutCommand(m.ctx(), 'them'), 'NO_TIMEOUTS_LEFT');
  });

  it('gives the timeout back when it is undone, and can move it to the other team', () => {
    const m = createTestMatch();
    const first = m.push(timeoutCommand(m.ctx(), 'us'));
    m.push(undoLastCommand(m.ctx()));
    expect(m.state().timeouts.us.remaining).toBe(2);
    m.push(toggleVoidCommand(m.ctx(), first.id)); // restore it
    m.push(amendCommand(m.ctx(), first.id, { team: 'them' }));
    const s = m.state();
    expect(s.timeouts.us.used).toBe(0);
    expect(s.timeouts.them.used).toBe(1);
  });

  it('is refused once the game has ended', () => {
    const m = createTestMatch();
    m.push(opponentScoreCommand(m.ctx(), 2));
    advance(m, 3);
    m.push(endMatchCommand(m.ctx()));
    expectCode(() => timeoutCommand(m.ctx(), 'us'), 'MATCH_ENDED');
  });

  it('leaves games without timeouts and without timeout rules unchanged', () => {
    const m = createTestMatch();
    m.match.rules = { ...m.match.rules, timeouts: undefined };
    m.push(opponentScoreCommand(m.ctx(), 2));
    const s = m.state();
    expect(s.score).toEqual({ us: 0, them: 2 });
    expect(s.timeouts.us).toMatchObject({ used: 0, allowed: 2, byPeriod: [0] });
  });

  it('accepts timeout events in the event schema', () => {
    const m = createTestMatch();
    const event = m.push(timeoutCommand(m.ctx(), 'them'));
    expect(matchEventSchema.parse(event).type).toBe('timeout');
  });
});

describe('players on court', () => {
  const ids = (m: ReturnType<typeof createTestMatch>, n: number) =>
    m.players.slice(0, n).map((p) => p.playerId);

  it('has no five until the coach sets one: entry works as before', () => {
    const m = createTestMatch();
    m.push(shotCommand(m.ctx(), { playerId: m.players[5]!.playerId, point: layup, made: true }));
    const s = m.state();
    expect(s.onCourt).toBeNull();
    expect(s.mustSubOut).toEqual([]);
    expect(s.score.us).toBe(2);
  });

  it('sets the starting five, and a new five replaces it', () => {
    const m = createTestMatch();
    m.push(lineupCommand(m.ctx(), ids(m, 5)));
    expect(m.state().onCourt).toEqual(ids(m, 5));
    const next = m.players.slice(1, 6).map((p) => p.playerId);
    m.push(lineupCommand(m.ctx(), next));
    expect(m.state().onCourt).toEqual(next);
  });

  it('keeps the five on court when the period changes', () => {
    const m = createTestMatch();
    m.push(lineupCommand(m.ctx(), ids(m, 5)));
    m.push(advancePeriodCommand(m.ctx()));
    expect(m.state().onCourt).toEqual(ids(m, 5));
  });

  it('needs exactly five different players of the game', () => {
    const m = createTestMatch();
    expectCode(() => lineupCommand(m.ctx(), ids(m, 4)), 'INVALID_LINEUP');
    expectCode(() => lineupCommand(m.ctx(), ids(m, 6)), 'INVALID_LINEUP');
    const [a] = ids(m, 1);
    expectCode(() => lineupCommand(m.ctx(), [...ids(m, 4), a!]), 'INVALID_LINEUP');
    expectCode(
      () => lineupCommand(m.ctx(), [...ids(m, 4), '00000000-0000-4000-8000-00000000dead']),
      'PLAYER_NOT_IN_MATCH',
    );
  });

  it('puts the whole roster on court when the game has fewer than five players', () => {
    const m = createTestMatch('quarters', 4);
    expect(lineupSize(m.match)).toBe(4);
    m.push(lineupCommand(m.ctx(), ids(m, 4)));
    expect(m.state().onCourt).toHaveLength(4);
  });

  it('refuses a fouled-out player, and flags one who fouls out on court', () => {
    const m = createTestMatch();
    const p = m.players[0]!.playerId;
    m.push(lineupCommand(m.ctx(), ids(m, 5)));
    m.push(foulCommand(m.ctx(), { playerId: p, kind: 'disqualifying' }));
    expect(m.state().mustSubOut).toEqual([p]);
    expectCode(() => lineupCommand(m.ctx(), ids(m, 5)), 'PLAYER_FOULED_OUT');
    m.push(
      lineupCommand(
        m.ctx(),
        m.players.slice(1, 6).map((x) => x.playerId),
      ),
    );
    expect(m.state().mustSubOut).toEqual([]);
  });

  it('goes back to the previous five when a lineup is undone', () => {
    const m = createTestMatch();
    m.push(lineupCommand(m.ctx(), ids(m, 5)));
    m.push(
      lineupCommand(
        m.ctx(),
        m.players.slice(1, 6).map((x) => x.playerId),
      ),
    );
    m.push(undoLastCommand(m.ctx()));
    expect(m.state().onCourt).toEqual(ids(m, 5));
    m.push(undoLastCommand(m.ctx()));
    expect(m.state().onCourt).toBeNull();
  });

  it('accepts lineup events in the event schema', () => {
    const m = createTestMatch();
    expect(matchEventSchema.parse(m.push(lineupCommand(m.ctx(), ids(m, 5)))).type).toBe('lineup');
  });
});

describe('period length', () => {
  it('defaults to 10 minutes per quarter, 20 per half and the overtime length', () => {
    const rules = { overtimeMinutes: 5 };
    expect(periodSeconds(1, 'quarters', rules)).toBe(600);
    expect(periodSeconds(2, 'halves', rules)).toBe(1200);
    expect(periodSeconds(5, 'quarters', rules)).toBe(300);
    expect(periodSeconds(3, 'halves', rules)).toBe(300);
  });

  it('follows the length set for the game', () => {
    expect(periodSeconds(1, 'quarters', { periodMinutes: 8, overtimeMinutes: 4 })).toBe(480);
    expect(periodSeconds(5, 'quarters', { periodMinutes: 8, overtimeMinutes: 4 })).toBe(240);
  });
});

describe('substitutions, playing time and plus-minus', () => {
  /** A game with 7 players and the first five on court. */
  const setup = (format: 'quarters' | 'halves' = 'quarters') => {
    const m = createTestMatch(format, 7);
    const id = (i: number) => m.players[i]!.playerId;
    m.push(lineupCommand(m.ctx(), [0, 1, 2, 3, 4].map(id)));
    const line = (i: number) => m.state().players.find((p) => p.playerId === id(i))!;
    return { m, id, line };
  };

  it('has no playing time or plus-minus when no five was set', () => {
    const m = createTestMatch();
    m.push(shotCommand(m.ctx(), { playerId: m.players[0]!.playerId, point: layup, made: true }));
    const line = m.state().players[0]!;
    expect(line.seconds).toBeNull();
    expect(line.plusMinus).toBeNull();
    expect(m.state().lineups).toEqual([]);
  });

  it('starts each period at its full length and only runs down', () => {
    const { m, id } = setup();
    expect(m.state().clock).toBe(600);
    m.push(substitutionCommand(m.ctx(), { remaining: 452, inIds: [id(5)], outIds: [id(0)] }));
    expect(m.state().clock).toBe(452);
    expectCode(
      () => substitutionCommand(m.ctx(), { remaining: 500, inIds: [id(0)], outIds: [id(5)] }),
      'INVALID_REMAINING_TIME',
    );
    m.push(advancePeriodCommand(m.ctx()));
    expect(m.state().clock).toBe(600);
  });

  it('swaps players in and out, several at once', () => {
    const { m, id } = setup();
    m.push(
      substitutionCommand(m.ctx(), {
        remaining: 300,
        inIds: [id(5), id(6)],
        outIds: [id(0), id(1)],
      }),
    );
    expect([...m.state().onCourt!].sort()).toEqual([2, 3, 4, 5, 6].map(id).sort());
  });

  it('refuses substitutions that do not fit what is on court', () => {
    const { m, id } = setup();
    const sub = (inIds: string[], outIds: string[]) => () =>
      substitutionCommand(m.ctx(), { remaining: 300, inIds, outIds });
    expectCode(sub([id(5)], [id(0), id(1)]), 'INVALID_SUBSTITUTION'); // 1 in, 2 out
    expectCode(sub([id(5)], [id(6)]), 'INVALID_SUBSTITUTION'); // out from the bench
    expectCode(sub([id(1)], [id(0)]), 'INVALID_SUBSTITUTION'); // in from the court
    expectCode(sub([], []), 'INVALID_SUBSTITUTION');
    const fresh = createTestMatch('quarters', 7);
    expectCode(
      () =>
        substitutionCommand(fresh.ctx(), {
          remaining: 300,
          inIds: [fresh.players[5]!.playerId],
          outIds: [fresh.players[0]!.playerId],
        }),
      'INVALID_LINEUP',
    );
  });

  it('takes a fouled-out player off and never lets them back in', () => {
    const { m, id } = setup();
    m.push(foulCommand(m.ctx(), { playerId: id(0), kind: 'disqualifying' }));
    expect(m.state().mustSubOut).toEqual([id(0)]);
    m.push(substitutionCommand(m.ctx(), { remaining: 400, inIds: [id(5)], outIds: [id(0)] }));
    expect(m.state().mustSubOut).toEqual([]);
    expectCode(
      () => substitutionCommand(m.ctx(), { remaining: 300, inIds: [id(0)], outIds: [id(5)] }),
      'PLAYER_FOULED_OUT',
    );
  });

  it('counts the seconds played across periods, overtime included', () => {
    const { m, id, line } = setup();
    // Q1: #0 out at 6:00 for #5. Q2: #5 out at 2:00 for #0.
    m.push(substitutionCommand(m.ctx(), { remaining: 360, inIds: [id(5)], outIds: [id(0)] }));
    m.push(advancePeriodCommand(m.ctx()));
    m.push(substitutionCommand(m.ctx(), { remaining: 120, inIds: [id(0)], outIds: [id(5)] }));
    m.push(advancePeriodCommand(m.ctx()));
    m.push(advancePeriodCommand(m.ctx()));
    m.push(advancePeriodCommand(m.ctx())); // 0–0 after Q4: overtime of 5 minutes
    m.push(shotCommand(m.ctx(), { playerId: id(1), point: layup, made: true }));
    m.push(endMatchCommand(m.ctx()));
    // #0: 4:00 in Q1, 2:00 in Q2, all of Q3, Q4 and OT.
    expect(line(0).seconds).toBe(240 + 120 + 600 + 600 + 300);
    // #5: 6:00 in Q1, 8:00 in Q2.
    expect(line(5).seconds).toBe(360 + 480);
    expect(line(1).seconds).toBe(4 * 600 + 300);
    expect(line(6).seconds).toBe(0);
    const total = m.state().players.reduce((sum, p) => sum + (p.seconds ?? 0), 0);
    expect(total).toBe(5 * (4 * 600 + 300));
  });

  it('does not count time after the last known moment while the game is live', () => {
    const { m, id, line } = setup();
    m.push(substitutionCommand(m.ctx(), { remaining: 420, inIds: [id(5)], outIds: [id(0)] }));
    expect(line(0).seconds).toBe(180);
    expect(line(5).seconds).toBe(0);
    expect(line(1).seconds).toBe(180);
  });

  it('follows the period length set for the game', () => {
    const m = createTestMatch('quarters', 5);
    m.match.rules = { ...m.match.rules, periodMinutes: 8 };
    m.push(
      lineupCommand(
        m.ctx(),
        m.players.map((p) => p.playerId),
      ),
    );
    expect(m.state().clock).toBe(480);
    m.push(advancePeriodCommand(m.ctx()));
    expect(m.state().players[0]!.seconds).toBe(480);
  });

  it('computes plus-minus from the points scored on court, "−1" corrections included', () => {
    const { m, id, line } = setup();
    m.push(shotCommand(m.ctx(), { playerId: id(1), point: corner3, made: true })); // +3
    m.push(opponentScoreCommand(m.ctx(), 2)); // −2
    m.push(substitutionCommand(m.ctx(), { remaining: 300, inIds: [id(5)], outIds: [id(0)] }));
    m.push(opponentScoreCommand(m.ctx(), 3)); // −3
    m.push(minusOnePointCommand(m.ctx(), 'them')); // their three was a two: +1
    m.push(freeThrowCommand(m.ctx(), { playerId: id(5), attempted: 2, made: 1 })); // +1
    expect(line(0).plusMinus).toBe(1);
    expect(line(5).plusMinus).toBe(-1);
    expect(line(1).plusMinus).toBe(0);
    expect(line(6).plusMinus).toBe(0);
  });

  it('adds up each five: minutes, points for and against', () => {
    const { m, id } = setup();
    m.push(shotCommand(m.ctx(), { playerId: id(1), point: layup, made: true }));
    m.push(substitutionCommand(m.ctx(), { remaining: 400, inIds: [id(5)], outIds: [id(0)] }));
    m.push(opponentScoreCommand(m.ctx(), 3));
    m.push(substitutionCommand(m.ctx(), { remaining: 100, inIds: [id(0)], outIds: [id(5)] }));
    m.push(advancePeriodCommand(m.ctx()));
    // Same minutes: the better five comes first.
    const [first, second] = m.state().lineups;
    expect(first).toMatchObject({
      seconds: 200 + 100,
      pointsFor: 2,
      pointsAgainst: 0,
      plusMinus: 2,
    });
    expect(first!.playerIds).toEqual([0, 1, 2, 3, 4].map(id).sort());
    expect(second).toMatchObject({ seconds: 300, pointsFor: 0, pointsAgainst: 3, plusMinus: -3 });
  });

  it('can be undone, or have its time corrected', () => {
    const { m, id, line } = setup();
    const sub = m.push(
      substitutionCommand(m.ctx(), { remaining: 360, inIds: [id(5)], outIds: [id(0)] }),
    );
    m.push(amendCommand(m.ctx(), sub.id, { remaining: 300 }));
    expect(line(0).seconds).toBe(300);
    m.push(toggleVoidCommand(m.ctx(), sub.id));
    expect(m.state().onCourt).toContain(id(0));
    expect(m.state().clock).toBe(600);
  });

  it('skips a substitution that no longer fits after a correction', () => {
    const { m, id } = setup();
    const first = m.push(
      substitutionCommand(m.ctx(), { remaining: 400, inIds: [id(5)], outIds: [id(0)] }),
    );
    m.push(substitutionCommand(m.ctx(), { remaining: 300, inIds: [id(0)], outIds: [id(5)] }));
    m.push(toggleVoidCommand(m.ctx(), first.id)); // #0 never left: the second one cannot apply
    const s = m.state();
    expect([...s.onCourt!].sort()).toEqual([0, 1, 2, 3, 4].map(id).sort());
    expect(s.players.find((p) => p.playerId === id(5))!.seconds).toBe(0);
  });

  it('accepts substitution events in the event schema', () => {
    const { m, id } = setup();
    const event = m.push(
      substitutionCommand(m.ctx(), { remaining: 10, inIds: [id(5)], outIds: [id(0)] }),
    );
    expect(matchEventSchema.parse(event).type).toBe('substitution');
  });
});
