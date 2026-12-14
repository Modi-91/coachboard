import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { replay } from '@/core/match/replay';
import { sortEvents } from '@/core/events/order';
import { createBulkRepository, type BulkRepository } from './bulk';
import { CoachBoardDB } from './db';
import { loadDemoData } from './demo';
import { createMatchRepository } from './matches';
import { createTeamRepository } from './teams';
import { createTrainingPlanRepository } from './trainingPlans';

let db: CoachBoardDB;
let bulk: BulkRepository;
let teamId: string;

beforeEach(async () => {
  db = new CoachBoardDB(`bulk-${crypto.randomUUID()}`);
  bulk = createBulkRepository(db);
  ({ teamId } = await loadDemoData('en', db, new Date('2026-12-02T10:00:00')));
  await createTrainingPlanRepository(db).add({
    teamId,
    date: '2026-12-05',
    title: 'Defense',
    durationMinutes: 60,
    focus: [],
    blocks: [{ title: 'Shell drill', minutes: 20, objective: 'Help side' }],
    rationale: '',
    source: 'coach',
  });
});

afterEach(async () => {
  await db.delete();
});

async function tables() {
  const byId = <T extends { id: string }>(rows: T[]) =>
    [...rows].sort((a, b) => a.id.localeCompare(b.id));
  return {
    teams: byId(await db.teams.toArray()),
    players: byId(await db.players.toArray()),
    matches: byId(await db.matches.toArray()),
    events: byId(await db.events.toArray()),
    plays: byId(await db.plays.toArray()),
    trainingPlans: byId(await db.trainingPlans.toArray()),
  };
}

async function liveGame() {
  const team = await createTeamRepository(db).createTeam({ name: 'Lions' });
  const p = await createTeamRepository(db).addPlayer(team.id, {
    firstName: 'A',
    lastName: 'B',
    usualJersey: '4',
  });
  return createMatchRepository(db).createMatch({
    teamId: team.id,
    date: '2026-12-03',
    opponent: 'Wolves',
    competition: '',
    venue: 'home',
    format: 'quarters',
    players: [{ playerId: p.id, jersey: '4', firstName: 'A', lastName: 'B' }],
  });
}

describe('bulk deletion', () => {
  it('previews the exact cascade of a team deletion', async () => {
    const live = await liveGame();
    expect(await bulk.previewTeamDeletion([teamId, live.teamId, crypto.randomUUID()])).toEqual({
      teams: 2,
      players: 11,
      matches: 7,
      liveMatches: 1,
      plans: 1,
    });
  });

  it('deletes teams and restores them identically', async () => {
    const before = await tables();
    const snapshot = await bulk.deleteTeams([teamId]);
    expect(snapshot.teams).toHaveLength(1);
    expect(snapshot.players).toHaveLength(10);
    expect(snapshot.matches).toHaveLength(6);
    expect(snapshot.trainingPlans).toHaveLength(1);
    expect(await db.teams.count()).toBe(0);
    expect(await db.events.count()).toBe(0);
    expect(await db.plays.count()).toBe(6);

    await bulk.restoreSnapshot(snapshot);
    expect(await tables()).toEqual(before);
  });

  it('deletes games, and a restored game replays to the same score', async () => {
    const before = await tables();
    const [first, second] = before.matches;
    const score = async (id: string) =>
      replay(
        (await db.matches.get(id))!,
        sortEvents(await db.events.where('matchId').equals(id).toArray()),
      ).score;
    const scoreBefore = await score(first!.id);

    const snapshot = await bulk.deleteMatches([first!.id, second!.id]);
    expect(snapshot.matches).toHaveLength(2);
    expect(await db.matches.count()).toBe(4);
    expect(await db.events.where('matchId').equals(first!.id).count()).toBe(0);

    await bulk.restoreSnapshot(snapshot);
    expect(await tables()).toEqual(before);
    expect(await score(first!.id)).toEqual(scoreBefore);
  });

  it('refuses a game in progress and deletes nothing', async () => {
    const live = await liveGame();
    const other = (await db.matches.where('teamId').equals(teamId).first())!;
    const before = await tables();
    await expect(bulk.deleteMatches([other.id, live.id])).rejects.toMatchObject({
      code: 'MATCH_LIVE',
    });
    expect(await tables()).toEqual(before);
  });

  it('deletes everything or nothing when the transaction fails midway', async () => {
    const before = await tables();
    const spy = vi.spyOn(db.teams, 'bulkDelete').mockRejectedValue(new Error('disk full'));
    await expect(bulk.deleteTeams([teamId])).rejects.toThrow('disk full');
    spy.mockRestore();
    expect(await tables()).toEqual(before);
  });

  it('deletes plays and restores them', async () => {
    const before = await tables();
    const ids = before.plays.slice(0, 3).map((p) => p.id);
    const snapshot = await bulk.deletePlays(ids);
    expect(snapshot.plays).toHaveLength(3);
    expect(await db.plays.count()).toBe(3);
    await bulk.restoreSnapshot(snapshot);
    expect(await tables()).toEqual(before);
  });

  it('ignores ids that do not exist', async () => {
    const before = await tables();
    const unknown = [crypto.randomUUID()];
    expect((await bulk.deleteTeams(unknown)).teams).toEqual([]);
    expect((await bulk.deleteMatches(unknown)).matches).toEqual([]);
    expect((await bulk.deletePlays(unknown)).plays).toEqual([]);
    expect(await tables()).toEqual(before);
  });
});
