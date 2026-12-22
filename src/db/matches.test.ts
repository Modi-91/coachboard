import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { replay } from '@/core/match/replay';
import { CoachBoardDB } from './db';
import { createMatchRepository } from './matches';
import { createTeamRepository } from './teams';

let db: CoachBoardDB;

beforeEach(() => {
  db = new CoachBoardDB(`test-${crypto.randomUUID()}`);
});
afterEach(async () => {
  await db.delete();
});

async function setup() {
  const teams = createTeamRepository(db);
  const matches = createMatchRepository(db);
  const team = await teams.createTeam({ name: 'Lions' });
  const a = await teams.addPlayer(team.id, {
    firstName: 'Alex',
    lastName: 'Morel',
    usualJersey: '7',
  });
  const b = await teams.addPlayer(team.id, {
    firstName: 'Sam',
    lastName: 'Diallo',
    usualJersey: '00',
  });
  const players = [a, b].map((p) => ({
    playerId: p.id,
    jersey: p.usualJersey,
    firstName: p.firstName,
    lastName: p.lastName,
  }));
  const input = {
    teamId: team.id,
    date: '2026-12-03',
    opponent: 'Wolves',
    competition: 'FFSU',
    venue: 'home' as const,
    format: 'quarters' as const,
    players,
  };
  return { teams, matches, team, players, input };
}

describe('match repository', () => {
  it('creates a game with default FIBA rules (4 team fouls in quarters, 7 in halves)', async () => {
    const { matches, input } = await setup();
    const q = await matches.createMatch(input);
    expect(q.rules.teamFoulLimit).toBe(4);
    expect(q.status).toBe('live');
    const h = await matches.createMatch({ ...input, format: 'halves' });
    expect(h.rules.teamFoulLimit).toBe(7);
    expect(q.rules.periodMinutes).toBe(10);
    expect(h.rules.periodMinutes).toBe(20);
    const short = await matches.createMatch({ ...input, periodMinutes: 8 });
    expect(short.rules.periodMinutes).toBe(8);
  });

  it('refuses two players with the same number in a game', async () => {
    const { matches, input } = await setup();
    const players = input.players.map((p) => ({ ...p, jersey: '7' }));
    await expect(matches.createMatch({ ...input, players })).rejects.toMatchObject({
      code: 'DUPLICATE_JERSEY_NUMBER',
    });
    await expect(matches.createMatch({ ...input, players: [] })).rejects.toMatchObject({
      code: 'NO_PLAYERS_SELECTED',
    });
  });

  it('appends events with increasing per-device sequence numbers and persists them', async () => {
    const { matches, input, players } = await setup();
    const match = await matches.createMatch(input);
    const e1 = await matches.appendEvent(match.id, {
      type: 'opponent_score',
      period: 1,
      payload: { points: 2 },
    });
    const e2 = await matches.appendEvent(match.id, {
      type: 'shot',
      period: 1,
      payload: {
        playerId: players[0]!.playerId,
        x: 7,
        y: 0.5,
        made: true,
        value: 3,
        valueOverridden: false,
      },
    });
    expect(e2.seq).toBe(e1.seq + 1);

    // Simulates closing and reopening the app: a new connection reads the same data.
    const reopened = new CoachBoardDB(db.name);
    const events = await createMatchRepository(reopened).listEvents(match.id);
    reopened.close();
    expect(replay(match, events).score).toEqual({ us: 3, them: 2 });
  });

  it('marks the game finished on match_end, live again if the end is undone, then validated', async () => {
    const { matches, input } = await setup();
    const match = await matches.createMatch(input);
    const end = await matches.appendEvent(match.id, { type: 'match_end', period: 4, payload: {} });
    expect((await matches.getMatch(match.id))?.status).toBe('finished');
    await matches.appendEvent(match.id, { type: 'void', period: 4, payload: { targetId: end.id } });
    expect((await matches.getMatch(match.id))?.status).toBe('live');
    await matches.validateMatch(match.id);
    await expect(
      matches.appendEvent(match.id, { type: 'opponent_foul', period: 4, payload: {} }),
    ).rejects.toMatchObject({
      code: 'MATCH_ENDED',
    });
  });

  it('stores the AI recap with a validated game, and it survives the schema', async () => {
    const { matches, input } = await setup();
    const match = await matches.createMatch(input);
    await matches.validateMatch(match.id);
    const recap = {
      verdict: 'Won in the last quarter.',
      keyPoints: ['12 points in Q4.'],
      priorities: ['Free throws.'],
      language: 'en' as const,
      generatedAt: '2026-12-03T20:00:00.000Z',
      promptVersion: '1.0.0',
      unsourced: [],
    };
    await matches.saveRecap(match.id, recap);
    const saved = await matches.getMatch(match.id);
    expect(saved?.recap).toEqual(recap);
    expect(saved?.status).toBe('validated');
    expect(saved!.updatedAt >= match.updatedAt).toBe(true);
    await expect(matches.saveRecap(crypto.randomUUID(), recap)).rejects.toMatchObject({
      code: 'MATCH_NOT_FOUND',
    });
  });

  it('refuses events on a device that is not the editor (read-only after hand-off)', async () => {
    const { matches, input } = await setup();
    const match = await matches.createMatch(input);
    await db.matches.update(match.id, { editorDeviceId: crypto.randomUUID() });
    await expect(
      matches.appendEvent(match.id, { type: 'opponent_foul', period: 1, payload: {} }),
    ).rejects.toMatchObject({
      code: 'MATCH_READ_ONLY',
    });
  });

  it('deleting a team deletes its games and events', async () => {
    const { teams, matches, input, team } = await setup();
    const match = await matches.createMatch(input);
    await matches.appendEvent(match.id, { type: 'opponent_foul', period: 1, payload: {} });
    await teams.deleteTeam(team.id);
    expect(await db.matches.count()).toBe(0);
    expect(await db.events.count()).toBe(0);
  });
});
