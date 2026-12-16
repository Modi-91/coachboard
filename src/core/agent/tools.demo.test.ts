import { describe, expect, it } from 'vitest';
import { demoAgentContext } from '../demo';
import { AGENT_TOOLS, executeTool } from './index';

/**
 * Deterministic tool tests on the demo data (first level of the agent's evaluation):
 * every figure a tool returns is checked against the game states, computed independently
 * from the event log.
 */
const ctx = demoAgentContext();
const states = ctx.games.map((g) => g.state);
const lines = states.flatMap((s) => s.players);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Data = Record<string, any>;
function run(name: string, input: unknown = {}, context = ctx): Data {
  const result = executeTool(name, input, context);
  if (!result.ok) throw new Error(`${name}: ${result.error}`);
  return result.output.data as Data;
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const pct = (made: number, attempted: number) =>
  attempted ? Math.round((made / attempted) * 1000) / 10 : null;
const playerTotals = (jersey: string) => {
  const own = lines.filter((l) => l.jersey === jersey);
  const s = (key: keyof (typeof own)[number]['shooting']) => sum(own.map((l) => l.shooting[key]));
  return {
    points: sum(own.map((l) => l.points)),
    fg3: { made: s('fg3m'), attempted: s('fg3a') },
    ft: { made: s('ftm'), attempted: s('fta') },
    fouls: sum(own.map((l) => l.fouls.total)),
  };
};

describe('agent tools on the demo data', () => {
  it('runs every tool without error', () => {
    const inputs: Record<string, unknown> = {
      get_player_stats: { player: '7' },
      get_player_progress: { player: '7' },
      get_play_details: { play_id: ctx.plays[0]!.id.slice(0, 8) },
      draft_training_plan: {
        date: '2026-12-03',
        title: 'Free throws and closeouts',
        duration_minutes: 90,
        focus: ['free throws'],
        blocks: [{ title: 'Free throws', minutes: 90, objective: 'Routine under fatigue' }],
        rationale: 'Free-throw percentage is low.',
      },
      draft_play: {
        name: 'Spain pick and roll',
        category: 'half_court_offense',
        steps: [
          {
            positions: [
              { player: '1', spot: 'top' },
              { player: '5', spot: 'high_post' },
            ],
            ball: '1',
            actions: [{ type: 'screen', player: '5', to_player: '1' }],
          },
        ],
      },
    };
    for (const tool of AGENT_TOOLS) {
      const result = executeTool(tool.name, inputs[tool.name] ?? {}, ctx);
      // The demo games are all validated: there is no game in progress to read.
      if (tool.name === 'get_live_match') {
        expect(result).toEqual({ ok: false, error: expect.stringMatching(/No game in progress/) });
        continue;
      }
      expect(result, tool.name).toMatchObject({ ok: true });
    }
  });

  it("follows a player's progression game by game, with the trend computed", () => {
    const data = run('get_player_progress', { player: '7' });
    const own = ctx.games
      .filter((g) => g.match.players.some((p) => p.jersey === '7'))
      .sort((a, b) => a.match.date.localeCompare(b.match.date));
    const pointsOf = (g: (typeof own)[number]) =>
      g.state.players.find((l) => l.jersey === '7')!.points;
    expect(data.games).toBe(own.length);
    expect(data.by_game.map((g: Data) => g.points)).toEqual(own.map(pointsOf));
    const half = Math.floor(own.length / 2);
    const avg = (games: typeof own) =>
      Math.round((sum(games.map(pointsOf)) / games.length) * 10) / 10;
    const earlier = avg(own.slice(0, own.length - half));
    const recent = avg(own.slice(-half));
    expect(data.trend.earlier.points_per_game).toBe(earlier);
    expect(data.trend.recent.points_per_game).toBe(recent);
    expect(data.trend.change.points_per_game).toBe(Math.round((recent - earlier) * 10) / 10);
    expect(data.best_game.points).toBe(Math.max(...own.map(pointsOf)));
  });

  it('limits the progression to the last N games', () => {
    const data = run('get_player_progress', { player: '7', last_n_games: 3 });
    expect(data.games).toBeLessThanOrEqual(3);
    expect(data.note).toMatch(/not significant/);
  });

  it('lists the six games with the right scores, most recent first', () => {
    const data = run('list_matches');
    expect(data.completed).toBe(6);
    const expected = [...ctx.games]
      .sort((a, b) => b.match.date.localeCompare(a.match.date))
      .map((g) => g.state.score);
    expect(data.matches.map((m: Data) => m.score)).toEqual(expected);
    expect(data.matches.every((m: Data) => m.weekday === 'Thursday')).toBe(true);
  });

  it('season figures add up to the games', () => {
    const data = run('get_team_stats');
    expect(data.record).toEqual({ won: 4, lost: 2, tied: 0 });
    expect(data.shooting.points).toBe(sum(states.map((s) => s.score.us)));
    expect(data.averages.points_against).toBe(
      Math.round((sum(states.map((s) => s.score.them)) / 6) * 10) / 10,
    );
    const fg3m = sum(lines.map((l) => l.shooting.fg3m));
    const fg3a = sum(lines.map((l) => l.shooting.fg3a));
    expect(data.shooting.three_points).toEqual({
      made: fg3m,
      attempted: fg3a,
      pct: pct(fg3m, fg3a),
    });
    expect(data.technicals.coach).toBe(1);
    expect(run('get_team_stats', { last_n_games: 2 }).games).toBe(2);
  });

  it('player figures match the box scores', () => {
    for (const jersey of ['7', '15', '12']) {
      const expected = playerTotals(jersey);
      const data = run('get_player_stats', { player: jersey });
      expect(data.games).toBe(6);
      expect(data.shooting.points).toBe(expected.points);
      expect(data.shooting.three_points.attempted).toBe(expected.fg3.attempted);
      expect(data.shooting.free_throws).toMatchObject(expected.ft);
    }
    // Names work too, with or without accents.
    expect(run('get_player_stats', { player: 'Theo Garnier' }).player.jersey).toBe('7');
  });

  it('shot zones add up to the field goals', () => {
    const data = run('get_shot_chart_by_zone');
    const attempted = sum(data.zones.map((z: Data) => z.attempted));
    expect(attempted).toBe(data.totals.field_goals.attempted);
    expect(attempted).toBe(sum(lines.map((l) => l.shooting.fg2a + l.shooting.fg3a)));
    const shooter = run('get_shot_chart_by_zone', { player: '7' });
    expect(shooter.totals.three_points.attempted).toBe(playerTotals('7').fg3.attempted);
  });

  it('the foul report finds the player who fouls the most and the foul-out', () => {
    const data = run('get_foul_report');
    expect(data.total).toBe(sum(lines.map((l) => l.fouls.total)));
    expect(data.by_player[0]).toMatchObject({ jersey: '12', total: playerTotals('12').fouls });
    expect(data.by_kind).toMatchObject({ technical: 1, unsportsmanlike: 1 });
    expect(
      data.games_with_4_fouls_or_more.some((g: Data) => g.jersey === '12' && g.fouls >= 5),
    ).toBe(true);
  });

  it('periods add up to the final scores, overtime included', () => {
    const data = run('compare_periods');
    expect(sum(data.periods.map((p: Data) => p.points_scored))).toBe(
      sum(states.map((s) => s.score.us)),
    );
    const overtime = ctx.games.find((g) => g.state.overtime)!;
    const summary = run('get_match_summary', { match_id: overtime.match.id.slice(0, 8) });
    expect(summary.score_by_period.map((p: Data) => p.period)).toEqual([
      'Q1',
      'Q2',
      'Q3',
      'Q4',
      'OT1',
    ]);
    expect(summary.final_score).toEqual(overtime.state.score);
  });

  it('searches the playbook and reads a play', () => {
    expect(run('search_playbook').plays_in_playbook).toBe(6);
    const zones = run('search_playbook', { category: 'zone_defense' }).matches;
    expect(zones.map((p: Data) => p.name)).toEqual(['2-3 zone', '1-3-1 zone']);
    const details = run('get_play_details', { play_id: zones[0].play_id });
    expect(details.name).toBe('2-3 zone');
  });

  it('never names a player when names are anonymized', () => {
    const anonymous = demoAgentContext({ anonymize: true });
    const names = anonymous.roster.flatMap((p) => [p.firstName, p.lastName]);
    for (const tool of ['list_matches', 'get_team_stats', 'get_foul_report', 'get_match_summary']) {
      const text = JSON.stringify(run(tool, {}, anonymous));
      for (const name of names) expect(text, `${tool} leaks ${name}`).not.toContain(name);
    }
  });
});
