import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CoachBoardDB } from './db';
import { loadDemoData } from './demo';
import { createMatchRepository } from './matches';
import { createTeamRepository, type TeamRepository } from './teams';
import { createTrainingPlanRepository, type NewTrainingPlan } from './trainingPlans';

const plan = (teamId: string): NewTrainingPlan => ({
  teamId,
  date: '2026-12-05',
  title: 'Defense',
  durationMinutes: 60,
  focus: [],
  blocks: [{ title: 'Shell drill', minutes: 20, objective: 'Help side' }],
  rationale: '',
  source: 'coach',
});

let db: CoachBoardDB;
let repo: TeamRepository;

beforeEach(() => {
  db = new CoachBoardDB(`test-${crypto.randomUUID()}`);
  repo = createTeamRepository(db);
});

afterEach(async () => {
  await db.delete();
});

describe('team repository', () => {
  it('creates, lists (sorted) and updates teams', async () => {
    await repo.createTeam({ name: 'Wolves', season: '2026-27' });
    const lions = await repo.createTeam({ name: 'Lions' });
    expect((await repo.listTeams()).map((t) => t.name)).toEqual(['Lions', 'Wolves']);

    const updated = await repo.updateTeam(lions.id, { name: 'Lions U21', season: '2026-27' });
    expect(updated.name).toBe('Lions U21');
    expect(updated.createdAt).toBe(lions.createdAt);
  });

  it('rejects invalid input with a stable error code', async () => {
    await expect(repo.createTeam({ name: '' })).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    });
    await expect(repo.updateTeam(crypto.randomUUID(), { name: 'X' })).rejects.toMatchObject({
      code: 'TEAM_NOT_FOUND',
    });
  });

  it('manages the roster and cascades deletes', async () => {
    const team = await repo.createTeam({ name: 'Lions' });
    const p = await repo.addPlayer(team.id, {
      firstName: 'Alex',
      lastName: 'Morel',
      usualJersey: '7',
    });
    await repo.addPlayer(team.id, { firstName: 'Sam', lastName: 'Diallo', usualJersey: '00' });
    expect(await repo.listPlayers(team.id)).toHaveLength(2);

    await repo.updatePlayer(p.id, { firstName: 'Alex', lastName: 'Morel', usualJersey: '8' });
    expect((await db.players.get(p.id))?.usualJersey).toBe('8');

    await repo.deletePlayer(p.id);
    expect(await repo.listPlayers(team.id)).toHaveLength(1);

    await repo.deleteTeam(team.id);
    expect(await db.players.count()).toBe(0);
    expect(await repo.getTeam(team.id)).toBeUndefined();
  });

  it('deletes a team with its roster, games, events and practice plans, and nothing else', async () => {
    const other = await loadDemoData('en', db, new Date('2026-12-02T10:00:00'));
    const before = {
      players: await db.players.count(),
      matches: await db.matches.count(),
      events: await db.events.count(),
      plays: await db.plays.count(),
    };
    const team = await repo.createTeam({ name: 'Lions' });
    const p = await repo.addPlayer(team.id, { firstName: 'A', lastName: 'B', usualJersey: '4' });
    const matches = createMatchRepository(db);
    const match = await matches.createMatch({
      teamId: team.id,
      date: '2026-12-03',
      opponent: 'Wolves',
      competition: '',
      venue: 'home',
      format: 'quarters',
      players: [{ playerId: p.id, jersey: '4', firstName: 'A', lastName: 'B' }],
    });
    await matches.appendEvent(match.id, { type: 'opponent_foul', period: 1, payload: {} });
    const plans = createTrainingPlanRepository(db);
    await plans.add(plan(team.id));
    const kept = await plans.add(plan(other.teamId));

    await repo.deleteTeam(team.id);
    expect(await db.teams.get(team.id)).toBeUndefined();
    expect(await db.players.count()).toBe(before.players);
    expect(await db.matches.count()).toBe(before.matches);
    expect(await db.events.count()).toBe(before.events);
    expect(await db.plays.count()).toBe(before.plays);
    expect((await db.trainingPlans.toArray()).map((p) => p.id)).toEqual([kept.id]);
  });

  it('refuses players for unknown teams or with invalid jerseys', async () => {
    await expect(
      repo.addPlayer(crypto.randomUUID(), { firstName: 'A', lastName: 'B', usualJersey: '1' }),
    ).rejects.toMatchObject({ code: 'TEAM_NOT_FOUND' });
    const team = await repo.createTeam({ name: 'Lions' });
    await expect(
      repo.addPlayer(team.id, { firstName: 'A', lastName: 'B', usualJersey: '07' }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  });

  it("erases a player's name from past games on request (GDPR), keeping the stats", async () => {
    const team = await repo.createTeam({ name: 'Lions' });
    const lea = await repo.addPlayer(team.id, {
      firstName: 'Léa',
      lastName: 'Morel',
      usualJersey: '7',
    });
    const sam = await repo.addPlayer(team.id, {
      firstName: 'Sam',
      lastName: 'Diallo',
      usualJersey: '9',
    });
    const stamp = new Date().toISOString();
    const sheet = [lea, sam].map((p) => ({
      playerId: p.id,
      jersey: p.usualJersey,
      firstName: p.firstName,
      lastName: p.lastName,
    }));
    const match = {
      schemaVersion: 1 as const,
      id: crypto.randomUUID(),
      teamId: team.id,
      teamName: team.name,
      date: '2026-11-26',
      opponent: 'Hawks',
      competition: '',
      venue: 'home' as const,
      format: 'quarters' as const,
      players: sheet,
      rules: { personalFoulLimit: 5, warnAt: 4, teamFoulLimit: 4, overtimeMinutes: 5 },
      status: 'validated' as const,
      editorDeviceId: crypto.randomUUID(),
      createdAt: stamp,
      updatedAt: stamp,
    };
    await db.matches.add(match);

    // Without erase: the game sheet keeps the name.
    await repo.deletePlayer(sam.id);
    expect((await db.matches.get(match.id))!.players[1]!.firstName).toBe('Sam');

    await repo.deletePlayer(lea.id, { firstName: 'Former', lastName: 'player' });
    const players = (await db.matches.get(match.id))!.players;
    expect(players[0]).toEqual({
      playerId: lea.id,
      jersey: '7',
      firstName: 'Former',
      lastName: 'player',
    });
    expect(JSON.stringify(await db.matches.toArray())).not.toContain('Léa');
    expect(await repo.listPlayers(team.id)).toHaveLength(0);
  });
});
