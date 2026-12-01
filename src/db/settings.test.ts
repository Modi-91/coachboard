import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CoachBoardDB } from './db';
import { createSettingsRepository } from './settings';

let db: CoachBoardDB;

beforeEach(() => {
  db = new CoachBoardDB(`test-${crypto.randomUUID()}`);
});
afterEach(async () => {
  await db.delete();
});

describe('settings repository', () => {
  it('creates defaults with a stable device id on first launch', async () => {
    const repo = createSettingsRepository(db);
    const first = await repo.load();
    expect(first.language).toBeNull();
    expect(first.theme).toBe('dark');
    expect((await repo.load()).deviceId).toBe(first.deviceId);
  });

  it('persists updates and validates them', async () => {
    const repo = createSettingsRepository(db);
    await repo.update({ language: 'fr', theme: 'light' });
    const loaded = await repo.load();
    expect(loaded).toMatchObject({ language: 'fr', theme: 'light' });
    // @ts-expect-error invalid language on purpose
    await expect(repo.update({ language: 'de' })).rejects.toThrow();
  });

  it('recovers from corrupted settings without losing the device id', async () => {
    const id = crypto.randomUUID();
    await db.settings.put({ key: 'app', value: { deviceId: id, theme: 'neon', language: 'fr' } });
    const loaded = await createSettingsRepository(db).load();
    expect(loaded.deviceId).toBe(id);
    expect(loaded.theme).toBe('dark');
  });
});
