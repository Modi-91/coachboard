import { afterEach, describe, expect, it } from 'vitest';
import { replay } from '@/core/match/replay';
import { playFromTemplate } from '@/core/playbook';
import { CoachBoardDB } from './db';
import { loadDemoData } from './demo';
import { createMatchRepository } from './matches';
import { createPlayRepository } from './plays';
import { createSettingsRepository } from './settings';
import { createShareRepository } from './share';
import { createTeamRepository } from './teams';

const opened: CoachBoardDB[] = [];
function device() {
  const db = new CoachBoardDB(`test-${crypto.randomUUID()}`);
  opened.push(db);
  return {
    db,
    teams: createTeamRepository(db),
    matches: createMatchRepository(db),
    share: createShareRepository(db),
    plays: createPlayRepository(db),
    settings: createSettingsRepository(db),
  };
}
afterEach(async () => {
  await Promise.all(opened.splice(0).map((db) => db.delete()));
});

async function gameOn(phone: ReturnType<typeof device>) {
  const team = await phone.teams.createTeam({ name: 'Lions' });
  const p = await phone.teams.addPlayer(team.id, {
    firstName: 'Alex',
    lastName: 'Morel',
    usualJersey: '7',
  });
  const match = await phone.matches.createMatch({
    teamId: team.id,
    date: '2026-12-03',
    opponent: 'Wolves',
    competition: '',
    venue: 'home',
    format: 'quarters',
    players: [{ playerId: p.id, jersey: '7', firstName: 'Alex', lastName: 'Morel' }],
  });
  const shot = (made: boolean) =>
    ({
      type: 'shot',
      period: 1,
      payload: { playerId: p.id, x: 0, y: 3, made, value: 2, valueOverridden: false },
    }) as const;
  return { team, match, shot };
}

const json = (value: unknown) => JSON.stringify(value);

describe('sharing between devices', () => {
  it('hands the game over: the first phone becomes read-only until it is handed back', async () => {
    const coach = device();
    const assistant = device();
    const { match, shot } = await gameOn(coach);
    await coach.matches.appendEvent(match.id, shot(true));

    const handoff = await coach.share.exportMatch(match.id, true);
    const received = await assistant.share.importText(json(handoff));
    await coach.share.releaseMatch(match.id);
    expect(received).toMatchObject({
      kind: 'match',
      handoff: true,
      editable: true,
      addedEvents: 1,
      createdTeam: true,
    });
    await expect(coach.matches.appendEvent(match.id, shot(true))).rejects.toMatchObject({
      code: 'MATCH_READ_ONLY',
    });
    // The assistant goes on recording, after the coach's sequence numbers.
    const next = await assistant.matches.appendEvent(match.id, shot(false));
    expect(next.seq).toBeGreaterThan(handoff.events[0]!.seq);
    expect((await assistant.teams.listPlayers(match.teamId)).map((p) => p.usualJersey)).toEqual([
      '7',
    ]);

    // A plain share does not give the game back...
    await coach.share.importText(json(await assistant.share.exportMatch(match.id)));
    await expect(coach.matches.appendEvent(match.id, shot(true))).rejects.toMatchObject({
      code: 'MATCH_READ_ONLY',
    });
    // ...a hand-off does.
    await coach.share.importText(json(await assistant.share.exportMatch(match.id, true)));
    await assistant.share.releaseMatch(match.id);
    await coach.matches.appendEvent(match.id, shot(true));
    const events = await coach.matches.listEvents(match.id);
    expect(events).toHaveLength(3);
    expect(replay((await coach.matches.getMatch(match.id))!, events).score.us).toBe(4);
  });

  it('merges the same game twice without duplicates, read-only on a viewer', async () => {
    const coach = device();
    const player = device();
    const { match, shot } = await gameOn(coach);
    await coach.matches.appendEvent(match.id, shot(true));
    const file = json(await coach.share.exportMatch(match.id));
    expect(await player.share.importText(file)).toMatchObject({ editable: false, addedEvents: 1 });
    expect(await player.share.importText(file)).toMatchObject({ addedEvents: 0 });
    await coach.matches.appendEvent(match.id, shot(false));
    expect(
      await player.share.importText(json(await coach.share.exportMatch(match.id))),
    ).toMatchObject({
      addedEvents: 1,
    });
    expect(await player.matches.listEvents(match.id)).toHaveLength(2);
    await expect(player.matches.appendEvent(match.id, shot(true))).rejects.toMatchObject({
      code: 'MATCH_READ_ONLY',
    });
    await expect(player.share.exportMatch(match.id, true)).rejects.toMatchObject({
      code: 'MATCH_READ_ONLY',
    });
  });

  it('shares a team and keeps the most recent version of each player', async () => {
    const a = device();
    const b = device();
    const team = await a.teams.createTeam({ name: 'Lions', season: '2026' });
    const p = await a.teams.addPlayer(team.id, {
      firstName: 'Sam',
      lastName: 'Diallo',
      usualJersey: '00',
    });
    expect(await b.share.importText(json(await a.share.exportTeam(team.id)))).toMatchObject({
      kind: 'team',
      players: 1,
    });
    await new Promise((r) => setTimeout(r, 5));
    await b.teams.updatePlayer(p.id, { firstName: 'Sam', lastName: 'Diallo', usualJersey: '10' });
    await b.share.importText(json(await a.share.exportTeam(team.id)));
    expect((await b.teams.listPlayers(team.id))[0]!.usualJersey).toBe('10');
  });

  it('restores a full backup on a new phone, games editable again, never the AI key', async () => {
    const old = device();
    const fresh = device();
    const { match, shot } = await gameOn(old);
    await old.matches.appendEvent(match.id, shot(true));
    await old.plays.save(
      playFromTemplate('horns', {
        id: crypto.randomUUID(),
        name: 'Horns',
        now: new Date().toISOString(),
      }),
    );
    await old.db.secrets.put({ key: 'anthropic', value: 'sk-ant-secret' });
    const backup = await old.share.createBackup();
    expect(json(backup)).not.toContain('sk-ant');

    const result = await fresh.share.importText(json(backup));
    expect(result).toMatchObject({ kind: 'backup', teams: 1, matches: 1, events: 1, plays: 1 });
    await fresh.matches.appendEvent(match.id, shot(true));
    expect(await fresh.share.importText(json(backup))).toMatchObject({ events: 0 });
    expect(await fresh.db.secrets.count()).toBe(0);

    // A backup sent as .txt (Android share sheet) imports the same: the format field decides.
    const asText = new File([json(backup)], 'coachboard-backup.txt', { type: 'text/plain' });
    expect(await device().share.importText(await asText.text())).toMatchObject({
      kind: 'backup',
      matches: 1,
    });

    await fresh.share.markBackedUp('2026-12-02T10:00:00.000Z');
    expect((await fresh.settings.load()).lastBackupAt).toBe('2026-12-02T10:00:00.000Z');
  });

  describe('bundles', () => {
    async function demoPhone() {
      const phone = device();
      const { teamId } = await loadDemoData('en', phone.db, new Date('2026-12-02T10:00:00'));
      return { ...phone, teamId };
    }
    const rosterAndGames = async (db: CoachBoardDB) => {
      const sorted = <T extends { id: string }>(rows: T[]) =>
        [...rows].sort((a, b) => a.id.localeCompare(b.id));
      return {
        teams: sorted(await db.teams.toArray()),
        players: sorted(await db.players.toArray()),
        matches: sorted(await db.matches.toArray()),
        events: sorted(await db.events.toArray()),
      };
    };

    it('round-trips teams with their games to an empty phone, twice without duplicates', async () => {
      const a = await demoPhone();
      const b = device();
      const file = json(await a.share.exportBundle({ teamIds: [a.teamId], includeMatches: true }));
      const events = await a.db.events.count();
      expect(await b.share.importText(file)).toEqual({
        kind: 'bundle',
        teams: 1,
        matches: 6,
        events,
      });
      expect(await rosterAndGames(b.db)).toEqual(await rosterAndGames(a.db));
      expect(await b.share.importText(file)).toMatchObject({ events: 0 });
      expect(await rosterAndGames(b.db)).toEqual(await rosterAndGames(a.db));
    });

    it('exports a team without its games, or games without their team', async () => {
      const a = await demoPhone();
      const roster = await a.share.exportBundle({ teamIds: [a.teamId], includeMatches: false });
      expect([roster.teams.length, roster.players.length, roster.matches.length]).toEqual([
        1, 10, 0,
      ]);

      const ids = (await a.db.matches.toArray()).slice(0, 2).map((m) => m.id);
      const games = await a.share.exportBundle({ matchIds: ids });
      expect([games.teams.length, games.matches.length]).toEqual([0, 2]);
      const b = device();
      expect(await b.share.importText(json(games))).toMatchObject({ teams: 1, matches: 2 });
      // The team and roster come back from the game sheet, as for a single game.
      expect(await b.db.teams.get(a.teamId)).toBeDefined();
      expect(await b.db.players.count()).toBeGreaterThan(0);
    });

    it('never makes the receiving phone the recorder of a game', async () => {
      const coach = device();
      const viewer = device();
      const { match, shot } = await gameOn(coach);
      await coach.matches.appendEvent(match.id, shot(true));
      const file = await coach.share.exportBundle({ teamIds: [match.teamId] });
      await viewer.share.importText(json(file));
      const { deviceId } = await viewer.settings.load();
      const received = (await viewer.db.matches.get(match.id))!;
      expect(received.editorDeviceId).toBe(match.editorDeviceId);
      expect(received.editorDeviceId).not.toBe(deviceId);
      await expect(viewer.matches.appendEvent(match.id, shot(true))).rejects.toMatchObject({
        code: 'MATCH_READ_ONLY',
      });
    });

    it('writes nothing from an invalid bundle', async () => {
      const a = await demoPhone();
      const b = device();
      const file = await a.share.exportBundle({ teamIds: [a.teamId] });
      const stray = { ...file.events[0]!, id: crypto.randomUUID(), matchId: crypto.randomUUID() };
      await expect(
        b.share.importText(json({ ...file, events: [...file.events, stray] })),
      ).rejects.toMatchObject({ reason: 'INVALID_FILE' });
      const orphan = { ...file.players[0]!, id: crypto.randomUUID(), teamId: crypto.randomUUID() };
      await expect(
        b.share.importText(json({ ...file, players: [...file.players, orphan] })),
      ).rejects.toMatchObject({ reason: 'INVALID_FILE' });
      await expect(b.share.importText(json({ ...file, schema_version: 7 }))).rejects.toMatchObject({
        reason: 'NEWER_VERSION',
      });
      expect(await rosterAndGames(b.db)).toEqual({
        teams: [],
        players: [],
        matches: [],
        events: [],
      });
    });
  });
});
