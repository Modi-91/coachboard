import { localIsoDate } from '@/core/agent/context';
import { generateDemo, type DemoLanguage } from '@/core/demo';
import { db as defaultDb, type CoachBoardDB } from './db';
import { createSettingsRepository } from './settings';

/**
 * "Try with demo data": writes the fictional team, its six games and six plays.
 * The demo always has the same ids, so loading it again replaces it (no duplicates),
 * and it never touches the coach's own teams.
 */
export async function loadDemoData(
  lang: DemoLanguage,
  db: CoachBoardDB = defaultDb,
  now = new Date(),
): Promise<{ teamId: string }> {
  const { deviceId } = await createSettingsRepository(db).load();
  const demo = generateDemo({ today: localIsoDate(now), deviceId, lang, now: now.toISOString() });
  await db.transaction('rw', [db.teams, db.players, db.matches, db.events, db.plays], async () => {
    // A previous load may have other events (dates move with the day of loading).
    const matchIds = demo.games.map((g) => g.match.id);
    await db.events.where('matchId').anyOf(matchIds).delete();
    await db.teams.put(demo.team);
    await db.players.bulkPut(demo.players);
    await db.matches.bulkPut(demo.games.map((g) => g.match));
    await db.events.bulkPut(demo.games.flatMap((g) => g.events));
    await db.plays.bulkPut(demo.plays);
  });
  return { teamId: demo.team.id };
}
