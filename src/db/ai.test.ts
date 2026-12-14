import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { maskKey } from '@/core/schemas/ai';
import { createAiRepository } from './ai';
import { CoachBoardDB } from './db';
import { createTrainingPlanRepository } from './trainingPlans';

let db: CoachBoardDB;

beforeEach(() => {
  db = new CoachBoardDB(`test-${crypto.randomUUID()}`);
});
afterEach(async () => {
  await db.delete();
});

describe('AI settings and keys', () => {
  it('starts with safe defaults', async () => {
    const settings = await createAiRepository(db).loadSettings();
    expect(settings).toMatchObject({
      provider: 'ollama',
      models: { ollama: 'qwen3', anthropic: 'claude-opus-5-5' },
      baseUrls: { ollama: 'http://localhost:11434/v1' },
      effort: 'medium',
      anonymize: false,
      maxSteps: 8,
    });
  });

  it('keeps a cloud provider whose key was saved before Ollama became the default', async () => {
    const repo = createAiRepository(db);
    await repo.setKey('anthropic', 'sk-ant-api03-abcdefghijklmnop');
    expect((await repo.loadSettings()).provider).toBe('anthropic');
    // An explicit choice always wins over the saved key.
    await repo.updateSettings({ provider: 'ollama' });
    expect((await repo.loadSettings()).provider).toBe('ollama');
  });

  it('validates updates', async () => {
    const repo = createAiRepository(db);
    await repo.updateSettings({ provider: 'ollama', anonymize: true });
    expect(await repo.loadSettings()).toMatchObject({ provider: 'ollama', anonymize: true });
    await expect(repo.updateSettings({ maxSteps: 99 })).rejects.toThrow();
  });

  it('keeps keys apart from the settings, one per provider, and deletes them', async () => {
    const repo = createAiRepository(db);
    await repo.setKey('anthropic', '  sk-ant-api03-abcdefghijklmnop  ');
    expect(await repo.getKey('anthropic')).toBe('sk-ant-api03-abcdefghijklmnop');
    expect(await repo.getKey('openai')).toBeNull();
    const settingsRows = await db.settings.toArray();
    expect(JSON.stringify(settingsRows)).not.toContain('sk-ant');
    await repo.deleteKey('anthropic');
    expect(await repo.getKey('anthropic')).toBeNull();
  });

  it('never shows a whole key', () => {
    expect(maskKey('sk-ant-api03-abcdefghijklmnop')).toBe('sk-ant…mnop');
    expect(maskKey('short')).toBe('•••••');
  });
});

describe('training plans', () => {
  it('saves a confirmed plan and lists the most recent first', async () => {
    const repo = createTrainingPlanRepository(db);
    const teamId = crypto.randomUUID();
    const base = {
      teamId,
      title: 'Shooting',
      durationMinutes: 60,
      focus: ['Threes'],
      blocks: [{ title: 'Warm-up', minutes: 60, objective: 'Move' }],
      rationale: '',
      source: 'assistant' as const,
    };
    await repo.add({ ...base, date: '2026-12-03' });
    const later = await repo.add({ ...base, date: '2026-12-10', title: 'Defense' });
    expect((await repo.list(teamId)).map((p) => p.title)).toEqual(['Defense', 'Shooting']);
    await repo.remove(later.id);
    expect(await repo.list(teamId)).toHaveLength(1);
    await expect(repo.add({ ...base, date: 'thursday' })).rejects.toThrow();
  });
});
