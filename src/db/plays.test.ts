import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { playFromTemplate } from '@/core/playbook';
import { CoachBoardDB } from './db';
import { createPlayRepository, PlayImportError } from './plays';

let db: CoachBoardDB;
beforeEach(() => {
  db = new CoachBoardDB(`test-${crypto.randomUUID()}`);
});
afterEach(async () => {
  await db.delete();
});

const make = (name: string) =>
  playFromTemplate('horns', { id: crypto.randomUUID(), name, now: '2026-12-01T10:00:00.000Z' });

describe('play repository', () => {
  it('saves, lists the most recent first, duplicates and deletes', async () => {
    const repo = createPlayRepository(db);
    const a = await repo.save(make('Horns'), '2026-12-01T10:00:00.000Z');
    await repo.save(make('Flex'), '2026-12-02T10:00:00.000Z');
    expect((await repo.list()).map((p) => p.name)).toEqual(['Flex', 'Horns']);
    const copy = await repo.duplicate(a, 'Horns (copy)');
    expect(copy.id).not.toBe(a.id);
    expect(copy.steps).toEqual(a.steps);
    await repo.remove(a.id);
    expect(await repo.list()).toHaveLength(2);
  });

  it('refuses invalid plays', async () => {
    const repo = createPlayRepository(db);
    await expect(repo.save({ ...make('x'), name: '' })).rejects.toThrow();
  });

  it('imports a file after validating it, as copies when ids exist', async () => {
    const repo = createPlayRepository(db);
    const play = await repo.save(make('Horns'));
    const file = JSON.stringify(repo.toFile([play]));
    const [imported] = await repo.importFile(file);
    expect(imported!.id).not.toBe(play.id);
    expect(imported!.source).toBe('import');
    expect(await repo.list()).toHaveLength(2);
    await expect(repo.importFile('{oops')).rejects.toBeInstanceOf(PlayImportError);
    await expect(repo.importFile(JSON.stringify({ format: 'other', plays: [] }))).rejects.toThrow(
      'INVALID_PLAYBOOK_FILE',
    );
    expect(await repo.list()).toHaveLength(2);
  });
});
