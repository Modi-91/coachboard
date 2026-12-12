import { describe, expect, it } from 'vitest';
import { matchEventSchema, matchSchema } from '../schemas/match';
import { playerSchema, teamSchema } from '../schemas/team';
import { playSchema } from '../playbook';
import { replay } from '../match/replay';
import { createRng } from './rng';
import { demoGameDates, generateDemo } from './generate';

const options = { today: '2026-12-02', deviceId: '00000000-0000-4000-8000-000000000001' };

describe('demo data', () => {
  const demo = generateDemo(options);
  const states = demo.games.map(({ match, events }) => replay(match, events));

  it('is deterministic: same ids and events on every device, only dates follow today', () => {
    const again = generateDemo(options);
    expect(again).toEqual(demo);
    const later = generateDemo({ ...options, today: '2027-01-15', lang: 'fr' });
    expect(later.team.id).toBe(demo.team.id);
    expect(later.games.map((g) => g.match.id)).toEqual(demo.games.map((g) => g.match.id));
    expect(later.plays.map((p) => p.id)).toEqual(demo.plays.map((p) => p.id));
    expect(later.plays[3]!.name).toBe('Zone 2-3');
  });

  it('records lineups, substitutions and a few timeouts in every game', () => {
    demo.games.forEach(({ events }, i) => {
      const state = states[i]!;
      const types = events.map((e) => e.type);
      expect(types[0]).toBe('lineup');
      expect(types.filter((t) => t === 'substitution').length).toBeGreaterThanOrEqual(8);
      // Five players on court for the whole game: 40 minutes, plus 5 per overtime.
      const length = 2400 + (state.period - 4) * 300;
      expect(state.players.reduce((sum, p) => sum + (p.seconds ?? 0), 0)).toBe(5 * length);
      // Plus-minus of the five on court adds up to five times the final margin.
      const margin = state.score.us - state.score.them;
      expect(state.players.reduce((sum, p) => sum + (p.plusMinus ?? 0), 0)).toBe(5 * margin);
      expect(state.mustSubOut).toEqual([]);
    });
    const timeouts = states.reduce(
      (n, s) => n + s.timeouts.us.byPeriod.reduce((a, b) => a + b, 0),
      0,
    );
    expect(timeouts).toBeGreaterThan(3);
  });

  it('only contains valid records', () => {
    expect(teamSchema.safeParse(demo.team).success).toBe(true);
    for (const player of demo.players) expect(playerSchema.safeParse(player).success).toBe(true);
    for (const { match, events } of demo.games) {
      expect(matchSchema.safeParse(match).success).toBe(true);
      for (const event of events) expect(matchEventSchema.safeParse(event).success).toBe(true);
    }
    for (const play of demo.plays) expect(playSchema.safeParse(play).success).toBe(true);
  });

  it('has a team of 10, six finished games and six plays (3 offense, 3 defense)', () => {
    expect(demo.players).toHaveLength(10);
    expect(new Set(demo.players.map((p) => p.usualJersey)).size).toBe(10);
    expect(demo.games).toHaveLength(6);
    expect(states.every((s) => s.ended)).toBe(true);
    expect(demo.games.every((g) => g.match.status === 'validated')).toBe(true);
    const defense = demo.plays.filter((p) => p.category.endsWith('_defense'));
    expect(defense).toHaveLength(3);
    expect(demo.plays).toHaveLength(6);
  });

  it('plays games on the six Thursdays before today', () => {
    expect(demoGameDates('2026-12-02')).toEqual([
      '2026-10-22',
      '2026-10-29',
      '2026-11-05',
      '2026-11-12',
      '2026-11-19',
      '2026-11-26',
    ]);
    // A Thursday itself is excluded: the last game is the week before.
    expect(demoGameDates('2026-11-26').at(-1)).toBe('2026-11-19');
  });

  it('has four wins, two losses and one overtime game', () => {
    const results = states.map((s) => Math.sign(s.score.us - s.score.them));
    expect(results.filter((r) => r > 0)).toHaveLength(4);
    expect(results.filter((r) => r < 0)).toHaveLength(2);
    const overtime = states.filter((s) => s.overtime);
    expect(overtime).toHaveLength(1);
    const ot = overtime[0]!;
    const regulation = (team: 'us' | 'them') =>
      ot.scoreByPeriod[team].slice(0, 4).reduce((a, b) => a + b, 0);
    expect(regulation('us')).toBe(regulation('them'));
  });

  it('looks like real games: credible scores and percentages', () => {
    for (const s of states) {
      expect(s.score.us).toBeGreaterThanOrEqual(45);
      expect(s.score.us).toBeLessThanOrEqual(95);
      expect(s.score.them).toBeGreaterThanOrEqual(45);
    }
    const lines = states.flatMap((s) => s.players);
    const sum = (key: 'fg2a' | 'fg2m' | 'fg3a' | 'fg3m' | 'fta' | 'ftm') =>
      lines.reduce((acc, l) => acc + l.shooting[key], 0);
    const fg = (sum('fg2m') + sum('fg3m')) / (sum('fg2a') + sum('fg3a'));
    expect(fg).toBeGreaterThan(0.38);
    expect(fg).toBeLessThan(0.5);
    expect(sum('fg3m') / sum('fg3a')).toBeGreaterThan(0.28);
    expect(sum('fg3m') / sum('fg3a')).toBeLessThan(0.4);
    expect(sum('ftm') / sum('fta')).toBeGreaterThan(0.6);
  });

  it('includes the corrections a bench makes (−1, undo, amend, −1 foul) and a coach technical', () => {
    const types = demo.games.flatMap((g) => g.events.map((e) => e.type));
    for (const type of ['score_adjustment', 'void', 'amend', 'foul_adjustment', 'bench_technical'])
      expect(types).toContain(type);
  });

  it('gives each profile its signature', () => {
    const total = (jersey: string) => {
      const lines = states.flatMap((s) => s.players.filter((p) => p.jersey === jersey));
      return {
        fg3a: lines.reduce((a, l) => a + l.shooting.fg3a, 0),
        fg3m: lines.reduce((a, l) => a + l.shooting.fg3m, 0),
        fta: lines.reduce((a, l) => a + l.shooting.fta, 0),
        ftm: lines.reduce((a, l) => a + l.shooting.ftm, 0),
        fouls: lines.reduce((a, l) => a + l.fouls.total, 0),
      };
    };
    const jerseys = demo.players.map((p) => p.usualJersey);
    const all = Object.fromEntries(jerseys.map((j) => [j, total(j)]));
    // #7 shoots the most threes, #15 is the worst free-throw shooter, #12 fouls the most.
    expect(Math.max(...jerseys.map((j) => all[j]!.fg3a))).toBe(all['7']!.fg3a);
    expect(all['15']!.fg3a).toBe(0);
    const ftPct = (j: string) => all[j]!.ftm / all[j]!.fta;
    for (const j of jerseys.filter((j) => j !== '15' && all[j]!.fta >= 8))
      expect(ftPct(j)).toBeGreaterThan(ftPct('15'));
    expect(Math.max(...jerseys.map((j) => all[j]!.fouls))).toBe(all['12']!.fouls);
    const fouledOut = states.flatMap((s) => s.players.filter((p) => p.status === 'fouled_out'));
    expect(fouledOut.map((p) => p.jersey)).toContain('12');
  });

  it('uses fictional names only, in the coach language for the plays', () => {
    const fr = generateDemo({ ...options, lang: 'fr' });
    expect(fr.plays.map((p) => p.name)).toContain('Individuelle avec aide');
    expect(fr.players).toEqual(demo.players);
  });
});

describe('seeded random generator', () => {
  it('repeats the same sequence for the same seed', () => {
    const a = createRng(1);
    const b = createRng(1);
    expect([a.next(), a.next(), a.uuid()]).toEqual([b.next(), b.next(), b.uuid()]);
    expect(createRng(2).next()).not.toBe(createRng(1).next());
    expect(createRng(3).uuid()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });
});
