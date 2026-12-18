import { describe, expect, it } from 'vitest';
import { generateDemo } from '../demo';
import {
  crc32,
  qrFrameCount,
  QR_MAX_FRAMES,
  encodeQrFrames,
  parseQrFrame,
  parseSharedFile,
  QrCollector,
  shareFileName,
  shouldRemindBackup,
  ShareParseError,
} from './index';

const big = JSON.stringify({
  format: 'coachboard-match',
  events: Array.from({ length: 200 }, (_, i) => ({
    id: crypto.randomUUID(),
    seq: i + 1,
    x: i % 7,
  })),
});

describe('QR code sequences', () => {
  it('round-trips a large payload read in any order, with duplicates and foreign codes', async () => {
    const frames = await encodeQrFrames(big, 300);
    expect(frames.length).toBeGreaterThan(3);
    expect(frames.every((f) => f.length <= 300 + 24)).toBe(true);
    const collector = new QrCollector();
    expect((await collector.add('https://example.com')).status).toBe('ignored');
    const order = [...frames.keys()].reverse();
    let last;
    for (const i of order) {
      await collector.add(frames[i]!);
      last = await collector.add(frames[i]!); // read twice
      if (last.status === 'progress') expect(last.isNew).toBe(false);
    }
    expect(last).toEqual({ status: 'complete', json: big });
  });

  it('ignores codes from another sequence and lists missing ones', async () => {
    const a = await encodeQrFrames(big, 300);
    const b = await encodeQrFrames(JSON.stringify({ other: true }) + big, 300);
    const collector = new QrCollector();
    await collector.add(a[0]!);
    expect((await collector.add(b[1]!)).status).toBe('ignored');
    await collector.add(a[2]!);
    expect(collector.missing()).toEqual(
      Array.from({ length: a.length }, (_, i) => i + 1).filter((i) => i !== 1 && i !== 3),
    );
  });

  it('detects a corrupted sequence', async () => {
    const frames = await encodeQrFrames(big, 300);
    const frame = parseQrFrame(frames[1]!)!;
    const flipped = frame.data[5] === 'A' ? 'B' : 'A';
    frames[1] = `CB1:${frame.crc}:2/${frame.total}:${frame.data.slice(0, 5)}${flipped}${frame.data.slice(6)}`;
    const collector = new QrCollector();
    let result;
    for (const f of frames) result = await collector.add(f);
    expect(result).toEqual({ status: 'corrupt' });
  });

  it('fits a small content in a single code', async () => {
    const frames = await encodeQrFrames(JSON.stringify({ a: 1 }));
    expect(frames).toHaveLength(1);
    expect(frames[0]).toMatch(/^CB1:[0-9a-f]{8}:1\/1:/);
    expect(crc32(new TextEncoder().encode('123456789'))).toBe('cbf43926');
  });
});

describe('shared files', () => {
  it('rejects anything that is not a valid CoachBoard file', () => {
    const reason = (text: string) => {
      try {
        parseSharedFile(text);
        return 'ok';
      } catch (error) {
        return (error as ShareParseError).reason;
      }
    };
    expect(reason('not json')).toBe('NOT_JSON');
    expect(reason('{"format":"something"}')).toBe('UNKNOWN_FORMAT');
    expect(reason('{"format":"coachboard-team","schema_version":9}')).toBe('NEWER_VERSION');
    expect(reason('{"format":"coachboard-team","schema_version":1}')).toBe('INVALID_FILE');
  });

  it('reads game files from version 1 to 6, with timeout, lineup, substitution and unplaced shot events', () => {
    const matchId = '00000000-0000-4000-8000-000000000999';
    const playerId = '00000000-0000-4000-8000-000000000100';
    const deviceId = '00000000-0000-4000-8000-000000000001';
    const at = '2026-12-01T18:00:00.000Z';
    const event = (seq: number, type: string, payload: object) => ({
      id: `00000000-0000-4000-9000-${String(seq).padStart(12, '0')}`,
      matchId,
      deviceId,
      seq,
      createdAt: at,
      period: 1,
      author: 'coach',
      type,
      payload,
    });
    const file = (version: number, events: object[]) =>
      JSON.stringify({
        format: 'coachboard-match',
        schema_version: version,
        exported_at: at,
        handoff: false,
        match: {
          schemaVersion: 1,
          id: matchId,
          teamId: '00000000-0000-4000-8000-000000000002',
          teamName: 'Lions',
          date: '2026-12-01',
          opponent: 'Hawks',
          competition: '',
          venue: 'home',
          format: 'quarters',
          players: [{ playerId, jersey: '4', firstName: 'Ada', lastName: 'Byron' }],
          rules: { personalFoulLimit: 5, warnAt: 4, teamFoulLimit: 4, overtimeMinutes: 5 },
          status: 'live',
          editorDeviceId: deviceId,
          createdAt: at,
          updatedAt: at,
        },
        events,
      });
    const v1 = parseSharedFile(file(1, [event(1, 'opponent_foul', {})]));
    expect(v1.format).toBe('coachboard-match');
    const v2 = parseSharedFile(file(2, [event(1, 'timeout', { team: 'us' })]));
    expect(v2.format).toBe('coachboard-match');
    const v3 = parseSharedFile(file(3, [event(1, 'lineup', { playerIds: [playerId] })]));
    expect(v3.format).toBe('coachboard-match');
    const sub = { remaining: 300, inIds: [playerId], outIds: [deviceId] };
    const v4 = parseSharedFile(file(4, [event(1, 'substitution', sub)]));
    expect(v4.format).toBe('coachboard-match');
    expect(parseSharedFile(file(5, [])).format).toBe('coachboard-match');
    const unplaced = { playerId, made: true, value: 3, valueOverridden: false };
    expect(parseSharedFile(file(6, [event(1, 'shot', unplaced)])).format).toBe('coachboard-match');
    expect(() => parseSharedFile(file(7, []))).toThrow(ShareParseError);
  });

  describe('bundle', () => {
    const demo = generateDemo({
      today: '2026-12-02',
      deviceId: '00000000-0000-4000-8000-000000000001',
      lang: 'en',
    });
    const [game1, game2] = demo.games;
    const bundle = (patch: object = {}) =>
      JSON.stringify({
        format: 'coachboard-bundle',
        schema_version: 5,
        exported_at: '2026-12-02T10:00:00.000Z',
        teams: [demo.team],
        players: demo.players,
        matches: [game1!.match, game2!.match],
        events: [...game1!.events, ...game2!.events],
        ...patch,
      });
    const reason = (text: string) => {
      try {
        parseSharedFile(text);
        return 'ok';
      } catch (error) {
        return (error as ShareParseError).reason;
      }
    };

    it('reads teams, players, games and events', () => {
      const shared = parseSharedFile(bundle());
      expect(shared.format).toBe('coachboard-bundle');
      if (shared.format !== 'coachboard-bundle') return;
      expect(shared.file.matches).toHaveLength(2);
      expect(shared.file.players).toHaveLength(10);
      // Games without their team are fine: the importer recreates it from the game sheet.
      expect(reason(bundle({ teams: [], players: [] }))).toBe('ok');
    });

    it('rejects foreign or duplicate records and newer versions', () => {
      const stray = { ...game1!.events[0]!, matchId: crypto.randomUUID() };
      expect(reason(bundle({ events: [...game1!.events, stray] }))).toBe('INVALID_FILE');
      const orphan = { ...demo.players[0]!, id: crypto.randomUUID(), teamId: crypto.randomUUID() };
      expect(reason(bundle({ players: [...demo.players, orphan] }))).toBe('INVALID_FILE');
      expect(reason(bundle({ events: [...game1!.events, game1!.events[0]] }))).toBe('INVALID_FILE');
      expect(reason(bundle({ matches: [game1!.match, game1!.match], events: [] }))).toBe(
        'INVALID_FILE',
      );
      expect(reason(bundle({ teams: [], players: [], matches: [], events: [] }))).toBe(
        'INVALID_FILE',
      );
      expect(reason(bundle({ schema_version: 7 }))).toBe('NEWER_VERSION');
    });

    it('counts the QR codes before showing them', async () => {
      const text = bundle();
      expect(await qrFrameCount(text)).toBe((await encodeQrFrames(text)).length);
      expect(QR_MAX_FRAMES).toBe(30);
    });
  });

  it('names files readably', () => {
    expect(shareFileName('match', 'Paris Université Club', '2026-12-02')).toBe(
      'coachboard-match-2026-12-02-paris-universite-club.json',
    );
    expect(shareFileName('results', '', '2026-12-02', 'csv')).toBe(
      'coachboard-results-2026-12-02.csv',
    );
  });
});

describe('backup reminder', () => {
  const now = new Date('2026-12-10T12:00:00.000Z');
  const base = { now, lastBackupAt: null, snoozedUntil: null, hasData: true, firstDataAt: null };
  it('reminds after 7 days without a backup, never on an empty device or while snoozed', () => {
    expect(shouldRemindBackup({ ...base, hasData: false })).toBe(false);
    expect(shouldRemindBackup({ ...base, firstDataAt: '2026-12-08T12:00:00.000Z' })).toBe(false);
    expect(shouldRemindBackup({ ...base, firstDataAt: '2026-12-01T12:00:00.000Z' })).toBe(true);
    expect(shouldRemindBackup({ ...base, lastBackupAt: '2026-12-05T12:00:00.000Z' })).toBe(false);
    expect(shouldRemindBackup({ ...base, lastBackupAt: '2026-12-02T12:00:00.000Z' })).toBe(true);
    expect(
      shouldRemindBackup({
        ...base,
        lastBackupAt: '2026-12-02T12:00:00.000Z',
        snoozedUntil: '2026-12-11T00:00:00.000Z',
      }),
    ).toBe(false);
  });
});
