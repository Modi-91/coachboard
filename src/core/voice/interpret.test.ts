import { describe, expect, it } from 'vitest';
import {
  ProviderError,
  type ChatProvider,
  type ProviderRequest,
  type ProviderTurn,
} from '../agent/types';
import { foulCommand, lineupCommand, shotCommand } from '../match/commands';
import { createTestMatch } from '../match/testing';
import { interpretPhrase, matchActionsContext, PROPOSE_MATCH_ACTIONS } from './interpret';
import { planActions, playerIdForJersey } from './plan';

/** Players #4 to #9; #4 to #8 start. */
function liveMatch() {
  const t = createTestMatch('quarters', 6);
  t.push(
    lineupCommand(
      t.ctx(),
      t.players.slice(0, 5).map((p) => p.playerId),
    ),
  );
  return t;
}

const usage = { inputTokens: 100, outputTokens: 20, cacheReadTokens: 0, cacheWriteTokens: 0 };

/** A provider that answers with a fixed turn, and keeps the requests it received. */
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

const toolTurn = (input: unknown): ProviderTurn => ({
  text: '',
  toolCalls: [{ id: 'c1', name: PROPOSE_MATCH_ACTIONS, input }],
  stopReason: 'tool_use',
  usage,
});

describe('planning actions with the match rules', () => {
  it('turns a placed shot into a shot event with the value said', () => {
    const t = liveMatch();
    const [planned] = planActions(
      [{ type: 'shot', jersey: '4', made: true, value: 3, zone: 'corner3_left' }],
      t.ctx(),
    );
    expect(planned!.status).toBe('ready');
    if (planned!.status !== 'ready') return;
    expect(planned!.event).toMatchObject({
      type: 'shot',
      payload: { playerId: t.players[0]!.playerId, made: true, value: 3, valueOverridden: false },
    });
  });

  it('records a shot said without its place with no position, and asks for a missing value', () => {
    const t = liveMatch();
    const planned = planActions(
      [
        { type: 'shot', jersey: '4', made: true, value: 2 },
        { type: 'shot', jersey: '4', made: false },
      ],
      t.ctx(),
    );
    expect(planned[0]).toMatchObject({ status: 'ready', event: { type: 'shot' } });
    if (planned[0]!.status !== 'ready') return;
    expect(planned[0]!.event.payload).not.toHaveProperty('x');
    expect(planned[1]).toMatchObject({ status: 'incomplete', missing: 'value' });
  });

  it('places a shot said with its zone at the zone, marked approximate', () => {
    const t = liveMatch();
    const [planned] = planActions(
      [{ type: 'shot', jersey: '4', made: true, value: 3, zone: 'corner3_right' }],
      t.ctx(),
    );
    expect(planned).toMatchObject({
      status: 'ready',
      event: { payload: { x: 7.05, y: 1.4, approximate: true, value: 3 } },
    });
  });

  it('gives the usual error codes', () => {
    const t = liveMatch();
    const p5 = t.players[1]!.playerId;
    for (let i = 0; i < 5; i += 1) t.push(foulCommand(t.ctx(), { playerId: p5, kind: 'personal' }));
    const planned = planActions(
      [
        { type: 'foul', jersey: '5', kind: 'personal' },
        { type: 'free_throw', jersey: '42', attempted: 2, made: 1 },
        { type: 'substitution', in: ['4'], out: ['9'] },
        { type: 'substitution', in: ['9'], out: [] },
      ],
      t.ctx(),
    );
    expect(planned.map((p) => (p.status === 'error' ? p.code : p.status))).toEqual([
      'PLAYER_FOULED_OUT',
      'PLAYER_NOT_IN_MATCH',
      'INVALID_SUBSTITUTION',
      'INVALID_SUBSTITUTION',
    ]);
  });

  it('uses the last known time for a substitution said without one', () => {
    const t = liveMatch();
    const [planned] = planActions([{ type: 'substitution', in: ['9'], out: ['4'] }], t.ctx());
    expect(planned).toMatchObject({
      status: 'ready',
      event: { type: 'substitution', payload: { remaining: t.state().clock } },
    });
  });

  it('undoes the last action', () => {
    const t = liveMatch();
    const shot = t.push(
      shotCommand(t.ctx(), { playerId: t.players[0]!.playerId, point: { x: 0, y: 2 }, made: true }),
    );
    const [planned] = planActions([{ type: 'undo' }], t.ctx());
    expect(planned).toMatchObject({ status: 'ready', event: { payload: { targetId: shot.id } } });
  });

  it('finds jerseys as said: "07" is 7, but 0 and 00 differ', () => {
    const match = {
      players: [
        { playerId: 'a', jersey: '7', firstName: 'A', lastName: 'A' },
        { playerId: 'b', jersey: '0', firstName: 'B', lastName: 'B' },
        { playerId: 'c', jersey: '00', firstName: 'C', lastName: 'C' },
      ],
    };
    expect(playerIdForJersey(match, '07')).toBe('a');
    expect(playerIdForJersey(match, '0')).toBe('b');
    expect(playerIdForJersey(match, '00')).toBe('c');
    expect(playerIdForJersey(match, '8')).toBeUndefined();
  });
});

describe('interpretPhrase', () => {
  it('answers from the local parser without calling the AI', async () => {
    const t = liveMatch();
    const { provider, requests } = fakeProvider(() => new Error('not called'));
    const result = await interpretPhrase({ text: 'faute du 5', ...t.ctx(), provider });
    expect(result.source).toBe('local');
    expect(result.actions[0]).toMatchObject({ status: 'ready', event: { type: 'foul' } });
    expect(requests).toHaveLength(0);
  });

  it('works without any AI (offline)', async () => {
    const t = liveMatch();
    const result = await interpretPhrase({ text: '7 sort, 9 rentre', ...t.ctx(), provider: null });
    expect(result.source).toBe('local');
    expect(result.actions[0]!.status).toBe('ready');
    const nothing = await interpretPhrase({ text: 'on presse tout terrain', ...t.ctx() });
    expect(nothing).toMatchObject({ source: 'none', actions: [] });
    expect(nothing.notUnderstood).toHaveLength(1);
  });

  it('asks the AI for what the parser did not understand, then checks its actions', async () => {
    const t = liveMatch();
    const { provider, requests } = fakeProvider(() =>
      toolTurn({
        actions: [
          { type: 'shot', jersey: '6', made: true, value: 3, zone: 'top3' },
          { type: 'foul', jersey: '42', kind: 'personal' },
        ],
      }),
    );
    const result = await interpretPhrase({
      text: 'notre meneur six enquille un tir primé plein axe, et faute du quarante-deux',
      ...t.ctx(),
      provider,
    });
    expect(result.source).toBe('ai');
    expect(result.actions.map((a) => a.status)).toEqual(['ready', 'error']);
    expect(result.usage.inputTokens).toBe(100);
    expect(requests).toHaveLength(1);
    expect(requests[0]!.tools.map((tool) => tool.name)).toEqual([PROPOSE_MATCH_ACTIONS]);
    expect(requests[0]!.system.context).toContain('"jersey":"6"');
  });

  it('rejects actions that do not follow the schema', async () => {
    const t = liveMatch();
    const { provider } = fakeProvider(() =>
      toolTurn({ actions: [{ type: 'shot', jersey: 'forty', made: 'yes' }] }),
    );
    const result = await interpretPhrase({ text: 'blabla', ...t.ctx(), provider });
    expect(result).toMatchObject({ source: 'none', actions: [], aiError: 'bad_request' });
  });

  it('falls back to text tool calls for models without native tools', async () => {
    const t = liveMatch();
    const { provider, requests } = fakeProvider((request) =>
      request.tools.length > 0
        ? new ProviderError('tools_unsupported')
        : {
            text: `<tool_call>{"name": "${PROPOSE_MATCH_ACTIONS}", "arguments": {"actions": [{"type": "timeout", "team": "them"}]}}</tool_call>`,
            toolCalls: [],
            stopReason: 'end',
            usage,
          },
    );
    const result = await interpretPhrase({ text: 'ils appellent un arrêt', ...t.ctx(), provider });
    expect(result.source).toBe('ai');
    expect(result.actions[0]).toMatchObject({ status: 'ready', event: { type: 'timeout' } });
    expect(requests).toHaveLength(2);
    expect(requests[1]!.system.instructions).toContain('<tool_call>');
  });

  it('keeps what the parser found when the AI is unreachable', async () => {
    const t = liveMatch();
    const { provider } = fakeProvider(() => new ProviderError('unreachable'));
    const result = await interpretPhrase({
      text: 'faute du 5, il faut défendre plus fort',
      ...t.ctx(),
      provider,
    });
    expect(result.source).toBe('local');
    expect(result.aiError).toBe('unreachable');
    expect(result.actions).toHaveLength(1);
    expect(result.notUnderstood).toHaveLength(1);
  });

  it('sends only jersey numbers when names are anonymized, as delimited data', () => {
    const t = liveMatch();
    const context = matchActionsContext(t.match, t.state(), true);
    expect(context).toContain('<data source="app_context">');
    expect(context).not.toContain('First0');
    expect(matchActionsContext(t.match, t.state(), false)).toContain('First0 Last0');
  });
});
