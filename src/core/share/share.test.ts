import { describe, expect, it } from 'vitest';
import {
  crc32,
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

  it('names files readably', () => {
    expect(shareFileName('match', 'Paris Université Club', '2026-12-02')).toBe(
      'coachboard-match-2026-12-02-paris-universite-club.json',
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
