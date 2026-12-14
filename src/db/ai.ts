import {
  aiSettingsSchema,
  KEY_PROVIDERS,
  type AiProviderId,
  type AiSettings,
} from '@/core/schemas/ai';
import { db as defaultDb, type CoachBoardDB } from './db';

const SETTINGS_KEY = 'ai';
const keyId = (provider: AiProviderId) => `ai-key:${provider}`;

export function createAiRepository(db: CoachBoardDB = defaultDb) {
  return {
    async loadSettings(): Promise<AiSettings> {
      const row = await db.settings.get(SETTINGS_KEY);
      // Never saved: Ollama is the default, unless a key was already saved for a cloud
      // provider (a coach who set up Claude before Ollama became the default keeps Claude).
      const value = row?.value ?? { provider: await this.providerWithKey() };
      const parsed = aiSettingsSchema.safeParse(value);
      return parsed.success ? parsed.data : aiSettingsSchema.parse({});
    },

    async updateSettings(patch: Partial<AiSettings>): Promise<AiSettings> {
      const next = aiSettingsSchema.parse({ ...(await this.loadSettings()), ...patch });
      await db.settings.put({ key: SETTINGS_KEY, value: next });
      return next;
    },

    /** The first cloud provider that has a saved key, or undefined (then the default applies). */
    async providerWithKey(): Promise<AiProviderId | undefined> {
      for (const provider of KEY_PROVIDERS) {
        if (await this.getKey(provider)) return provider;
      }
      return undefined;
    },

    /** The key of a provider, or null. Only the provider call reads it. */
    async getKey(provider: AiProviderId): Promise<string | null> {
      const row = await db.secrets.get(keyId(provider));
      return typeof row?.value === 'string' && row.value ? row.value : null;
    },

    async setKey(provider: AiProviderId, key: string): Promise<void> {
      const trimmed = key.trim();
      if (!trimmed) throw new Error('EMPTY_KEY');
      await db.secrets.put({ key: keyId(provider), value: trimmed });
    },

    async deleteKey(provider: AiProviderId): Promise<void> {
      await db.secrets.delete(keyId(provider));
    },
  };
}

export const aiRepository = createAiRepository();
