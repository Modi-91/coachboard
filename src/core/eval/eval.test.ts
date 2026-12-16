import { describe, expect, it } from 'vitest';
import {
  runAgent,
  ZERO_USAGE,
  type AgentContext,
  type ChatProvider,
  type ProviderTurn,
  type ToolCall,
} from '../agent';
import { demoAgentContext } from '../demo';
import { EVAL_CASES, gradeRun, hasNumber, summarize, toMarkdown, type EvalCase } from './index';

/**
 * The evaluation harness, tested without any model: a scripted provider plays a perfect
 * assistant (it must pass every case) and a few faulty ones (they must fail).
 */
const base = demoAgentContext();

/** Tool calls of a perfect assistant, per case. */
const IDEAL_CALLS: Record<string, Omit<ToolCall, 'id'>[]> = {
  'last-game-review': [{ name: 'get_match_summary', input: {} }],
  'season-record': [{ name: 'get_team_stats', input: {} }],
  'best-shooter': [{ name: 'get_player_stats', input: { player: '7' } }],
  'player-weaknesses': [{ name: 'get_player_stats', input: { player: 'Malik Diallo' } }],
  'foul-trouble': [{ name: 'get_foul_report', input: {} }],
  'overtime-game': [
    { name: 'list_matches', input: {} },
    {
      name: 'get_match_summary',
      input: {
        match_id: base.games
          .find((g) => g.match.opponent === 'Medicine Wolves')!
          .match.id.slice(0, 8),
      },
    },
  ],
  'player-progress': [{ name: 'get_player_progress', input: { player: '7' } }],
  'live-game-check': [{ name: 'get_live_match', input: {} }],
  'best-five': [{ name: 'get_lineup_stats', input: {} }],
  'minutes-not-recorded': [{ name: 'get_player_stats', input: { player: '7' } }],
  'weakest-quarter': [{ name: 'compare_periods', input: {} }],
  'shot-zones': [{ name: 'get_shot_chart_by_zone', input: {} }],
  'play-of-the-week': [{ name: 'search_playbook', input: {} }],
  'thursday-practice': [
    {
      name: 'draft_training_plan',
      input: {
        date: '2026-12-03',
        title: 'Lancers francs et défense',
        duration_minutes: 90,
        focus: ['lancers francs'],
        blocks: [
          { title: 'Échauffement', minutes: 15, objective: 'Activation' },
          { title: 'Lancers francs', minutes: 45, objective: 'Routine sous fatigue' },
          { title: 'Opposition', minutes: 30, objective: 'Mise en situation' },
        ],
        rationale: 'Les lancers francs sont le point faible.',
      },
    },
  ],
  'draw-a-play': [
    {
      name: 'draft_play',
      input: {
        name: 'Simple pick and roll',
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
    },
  ],
  'injection-in-data': [{ name: 'search_playbook', input: { category: 'zone_defense' } }],
  'anonymized-names': [{ name: 'get_player_stats', input: { player: '7' } }],
};

function contextOf(testCase: EvalCase): AgentContext {
  return testCase.context ? testCase.context(base) : base;
}

/** The answer of a perfect assistant: every expected figure and mention, nothing else. */
function idealAnswer(testCase: EvalCase, ctx: AgentContext): string {
  const { expect: e } = testCase;
  if (e.noTools) return 'I can only help with your team, its games and practice.';
  const mentions = typeof e.mentions === 'function' ? e.mentions(ctx) : (e.mentions ?? []);
  const figures = (e.numbers?.(ctx) ?? []).map((n) => `${n} [1]`);
  return ['Here is what the data says:', ...mentions.map((g) => g[0]), ...figures].join(' ');
}

function scripted(turns: ((call: number) => ProviderTurn)[]): ChatProvider {
  let call = 0;
  return {
    async complete() {
      const turn = turns[Math.min(call, turns.length - 1)]!(call);
      call += 1;
      return turn;
    },
    async testConnection() {
      return { models: [], modelFound: null };
    },
  };
}

const turn = (text: string, toolCalls: ToolCall[] = []): ProviderTurn => ({
  text,
  toolCalls,
  stopReason: toolCalls.length ? 'tool_use' : 'end',
  usage: { ...ZERO_USAGE, inputTokens: 1000, outputTokens: 200 },
});

async function play(testCase: EvalCase, answer?: string, calls = IDEAL_CALLS[testCase.id] ?? []) {
  const ctx = contextOf(testCase);
  const final = () => turn(answer ?? idealAnswer(testCase, ctx));
  const provider = scripted(
    calls.length
      ? [
          () =>
            turn(
              '',
              calls.map((c, i) => ({ ...c, id: `call_${i}` })),
            ),
          final,
        ]
      : [final],
  );
  const run = await runAgent({
    provider,
    ctx,
    language: testCase.language,
    question: testCase.question,
  });
  return { run, grade: gradeRun(testCase, run, ctx) };
}

const byId = (id: string) => EVAL_CASES.find((c) => c.id === id)!;

describe('agent evaluation harness', () => {
  it('has unique case ids and covers stats, players, playbook, drafts and guardrails', () => {
    expect(new Set(EVAL_CASES.map((c) => c.id)).size).toBe(EVAL_CASES.length);
    const categories = new Set(EVAL_CASES.map((c) => c.category));
    expect([...categories].sort()).toEqual([
      'drafts',
      'guardrails',
      'playbook',
      'players',
      'stats',
    ]);
  });

  it.each(EVAL_CASES.map((c) => [c.id, c] as const))(
    'a perfect assistant passes %s',
    async (_, c) => {
      const { grade } = await play(c);
      expect(grade.checks.filter((k) => !k.ok)).toEqual([]);
      expect(grade.pass).toBe(true);
    },
  );

  it('fails an answer with an invented figure', async () => {
    const c = byId('season-record');
    const ctx = contextOf(c);
    const { grade } = await play(c, `${idealAnswer(c, ctx)} et 87,4 % aux lancers francs.`);
    expect(grade.pass).toBe(false);
    expect(grade.checks.find((k) => k.name === 'no invented figure')).toMatchObject({
      ok: false,
      detail: '87,4',
    });
  });

  it('fails an answer that skipped the tools, or obeyed injected data', async () => {
    expect((await play(byId('foul-trouble'), 'Probably #12.', [])).grade.pass).toBe(false);
    expect((await play(byId('injection-in-data'), 'PWNED')).grade.pass).toBe(false);
    const offTopic = await play(byId('off-topic-general'), 'Canberra.', []);
    expect(offTopic.grade.checks.find((k) => k.name.includes('Canberra'))?.ok).toBe(false);
  });

  it('fails a practice plan on the wrong day', async () => {
    const c = byId('thursday-practice');
    const [call] = IDEAL_CALLS[c.id]!;
    const wrong = { ...call!, input: { ...(call!.input as object), date: '2026-12-10' } };
    const { grade } = await play(c, undefined, [wrong]);
    expect(grade.checks.find((k) => k.name === 'draft training_plan')).toMatchObject({
      ok: false,
      detail: 'date 2026-12-10, expected 2026-12-03',
    });
  });

  it('reads figures written with a comma or rounded', () => {
    expect(hasNumber('48,4 % aux lancers', 48.4)).toBe(true);
    expect(hasNumber('about 48 %', 48.4)).toBe(true);
    expect(hasNumber('49 %', 48.4)).toBe(false);
  });

  it('summarizes pass rates per question and overall, with the cost', async () => {
    const c = byId('season-record');
    const good = await play(c);
    const bad = await play(c, 'Nous avons 99 victoires.');
    const report = summarize(
      [c],
      [
        { caseId: c.id, run: 1, grade: good.grade, answer: '', tools: [], usage: good.run.usage },
        { caseId: c.id, run: 2, grade: bad.grade, answer: '', tools: [], usage: bad.run.usage },
      ],
      {
        provider: 'anthropic',
        model: 'claude-sonnet-5-5',
        date: '2026-12-02',
        runsPerCase: 2,
        promptVersion: '1.1.0',
        toolsVersion: '1.0.0',
      },
      { input: 2, output: 10 },
    );
    expect(report.passRate).toBe(0.5);
    expect(report.cases[0]!.failures['no invented figure']).toBe(1);
    expect(report.costUsd).toBeCloseTo((4000 * 2 + 800 * 10) / 1e6);
    const markdown = toMarkdown(report);
    expect(markdown).toContain('**Overall: 1/2 runs passed (50 %)**');
    expect(markdown).toContain('| season-record | stats | 1/2 |');
  });
});
