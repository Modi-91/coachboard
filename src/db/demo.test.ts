import { afterEach, describe, expect, it } from 'vitest';
import { CoachBoardDB } from './db';
import { loadDemoData } from './demo';

let db: CoachBoardDB;
afterEach(async () => {
  await db.delete();
});

describe('loadDemoData', () => {
  it('loads the team, its games and plays, and replaces them on a second load', async () => {
    db = new CoachBoardDB(`demo-${crypto.randomUUID()}`);
    const { teamId } = await loadDemoData('en', db, new Date('2026-12-02T10:00:00'));
    expect(await db.teams.get(teamId)).toMatchObject({ name: 'Campus Owls' });
    expect(await db.players.where('teamId').equals(teamId).count()).toBe(10);
    expect(await db.matches.where('teamId').equals(teamId).count()).toBe(6);
    expect(await db.plays.count()).toBe(6);
    const events = await db.events.count();

    await loadDemoData('fr', db, new Date('2026-12-20T10:00:00'));
    expect(await db.teams.count()).toBe(1);
    expect(await db.matches.count()).toBe(6);
    expect(await db.plays.count()).toBe(6);
    expect(await db.events.count()).toBe(events);
    const dates = (await db.matches.toArray()).map((m) => m.date).sort();
    expect(dates.at(-1)).toBe('2026-12-17');
  });
});
