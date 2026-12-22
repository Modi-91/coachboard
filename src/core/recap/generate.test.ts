import { describe, expect, it } from 'vitest';
import { completedGames } from '../stats';
import { demoAgentContext } from '../demo';
import {
  ProviderError,
  type ChatProvider,
  type ProviderRequest,
  type ProviderTurn,
} from '../agent/types';
import { MATCH_RECAP_PROMPT_VERSION } from '../agent/prompts/match-recap';
import {
  generatePlayerComment,
  generateRecap,
  RecapError,
  WRITE_MATCH_RECAP,
  WRITE_PLAYER_COMMENT,
} from './generate';

const usage = { inputTokens: 900, outputTokens: 200, cacheReadTokens: 0, cacheWriteTokens: 0 };

function fakeProvider(answer: (request: ProviderRequest) => ProviderTurn | Error) {
  const requests: ProviderRequest[] = [];
  const provider: ChatProvider = {
    async complete(request) {
      requests.push(request);
      const result = answer(request);
      if (result instanceof Error) throw result;
      return result;
    },
    async testConnection() {
      return { models: [], modelFound: null };
    },
  };
  return { provider, requests };
}

const toolTurn = (name: string, input: unknown, model?: string): ProviderTurn => ({
  text: '',
  toolCalls: [{ id: 'c1', name, input }],
  stopReason: 'tool_use',
  usage,
  ...(model ? { model } : {}),
});

const ctx = demoAgentContext();
const last = completedGames(ctx.games).at(-1)!;
const { us, them } = last.state.score;

describe('the game recap', () => {
  it('sends the game data as delimited data and keeps the recap', async () => {
    const { provider, requests } = fakeProvider(() =>
      toolTurn(
        WRITE_MATCH_RECAP,
        {
          verdict: `Score ${us}-${them}.`,
          key_points: [`Final score ${us} to ${them}.`, 'Point two.', 'Point three.'],
          training_priorities: ['Free throws.'],
        },
        'claude-test',
      ),
    );
    const { recap, usage: used } = await generateRecap({
      ctx,
      matchId: last.match.id,
      provider,
      language: 'fr',
      now: new Date('2026-12-02T20:00:00Z'),
    });
    expect(recap).toEqual({
      verdict: `Score ${us}-${them}.`,
      keyPoints: [`Final score ${us} to ${them}.`, 'Point two.', 'Point three.'],
      priorities: ['Free throws.'],
      language: 'fr',
      generatedAt: '2026-12-02T20:00:00.000Z',
      model: 'claude-test',
      promptVersion: MATCH_RECAP_PROMPT_VERSION,
      unsourced: [],
    });
    expect(used).toEqual(usage);
    const request = requests[0]!;
    expect(request.tools.map((t) => t.name)).toEqual([WRITE_MATCH_RECAP]);
    expect(request.system.context).toContain('<data source="app_context">');
    expect(request.system.context).toContain(last.match.opponent);
    expect(request.messages[0]).toEqual({
      role: 'user',
      text: 'Write the recap of this game. Write in French.',
    });
  });

  it('flags figures that are not in the game data', async () => {
    const { provider } = fakeProvider(() =>
      toolTurn(WRITE_MATCH_RECAP, {
        verdict: 'A 987 point game.',
        key_points: ['One.'],
        training_priorities: ['Two.'],
      }),
    );
    const { recap } = await generateRecap({
      ctx,
      matchId: last.match.id,
      provider,
      language: 'en',
    });
    expect(recap.unsourced).toEqual(['987']);
  });

  it('never sends player names when they are anonymized', async () => {
    const { provider, requests } = fakeProvider(() =>
      toolTurn(WRITE_MATCH_RECAP, {
        verdict: 'V.',
        key_points: ['K.'],
        training_priorities: ['P.'],
      }),
    );
    const anonymous = demoAgentContext({ anonymize: true });
    await generateRecap({ ctx: anonymous, matchId: last.match.id, provider, language: 'en' });
    const lastName = anonymous.roster[0]!.lastName;
    expect(requests[0]!.system.context).not.toContain(lastName);
  });

  it('falls back to a text tool call for models without tools', async () => {
    const { provider, requests } = fakeProvider((request) =>
      request.tools.length > 0
        ? new ProviderError('tools_unsupported')
        : {
            text: `<tool_call>{"name":"${WRITE_MATCH_RECAP}","arguments":{"verdict":"V.","key_points":["K."],"training_priorities":["P."]}}</tool_call>`,
            toolCalls: [],
            stopReason: 'end',
            usage,
          },
    );
    const { recap } = await generateRecap({
      ctx,
      matchId: last.match.id,
      provider,
      language: 'en',
    });
    expect(recap.verdict).toBe('V.');
    expect(requests).toHaveLength(2);
  });

  it('fails clearly when the model answers in words or with a bad recap', async () => {
    const words = fakeProvider(() => ({
      text: 'Nice game!',
      toolCalls: [],
      stopReason: 'end',
      usage,
    }));
    await expect(
      generateRecap({ ctx, matchId: last.match.id, provider: words.provider, language: 'en' }),
    ).rejects.toMatchObject({ code: 'NO_ANSWER' });
    const bad = fakeProvider(() => toolTurn(WRITE_MATCH_RECAP, { verdict: '', key_points: [] }));
    await expect(
      generateRecap({ ctx, matchId: last.match.id, provider: bad.provider, language: 'en' }),
    ).rejects.toBeInstanceOf(RecapError);
  });

  it('lets provider errors through for the interface to explain', async () => {
    const { provider } = fakeProvider(() => new ProviderError('unreachable'));
    await expect(
      generateRecap({ ctx, matchId: last.match.id, provider, language: 'en' }),
    ).rejects.toMatchObject({ kind: 'unreachable' });
  });
});

describe('the comment on a player progression', () => {
  const player = ctx.roster[0]!;

  it('reads the progression of the player asked by id', async () => {
    const { provider, requests } = fakeProvider(() =>
      toolTurn(WRITE_PLAYER_COMMENT, { comment: 'Steady progress.' }),
    );
    const { comment } = await generatePlayerComment({
      ctx,
      playerId: player.playerId,
      lastN: 5,
      provider,
      language: 'en',
    });
    expect(comment.text).toBe('Steady progress.');
    expect(comment.games).toBeGreaterThan(0);
    expect(comment.games).toBeLessThanOrEqual(5);
    expect(requests[0]!.system.context).toContain('by_game');
    expect(requests[0]!.tools[0]!.name).toBe(WRITE_PLAYER_COMMENT);
  });

  it('fails without data for an unknown player', async () => {
    const { provider } = fakeProvider(() => toolTurn(WRITE_PLAYER_COMMENT, { comment: 'x' }));
    await expect(
      generatePlayerComment({ ctx, playerId: 'nobody', provider, language: 'en' }),
    ).rejects.toMatchObject({ code: 'NO_DATA' });
  });
});
