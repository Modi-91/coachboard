import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CoachBoardDB } from './db';
import { createTeamRepository, type TeamRepository } from './teams';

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

  it('refuses players for unknown teams or with invalid jerseys', async () => {
    await expect(
      repo.addPlayer(crypto.randomUUID(), { firstName: 'A', lastName: 'B', usualJersey: '1' }),
    ).rejects.toMatchObject({ code: 'TEAM_NOT_FOUND' });
    const team = await repo.createTeam({ name: 'Lions' });
    await expect(
      repo.addPlayer(team.id, { firstName: 'A', lastName: 'B', usualJersey: '07' }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  });
});
