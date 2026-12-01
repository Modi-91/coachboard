import { newId } from '@/core/ids';
import { appSettingsSchema, type AppSettings } from '@/core/schemas/settings';
import { db as defaultDb, type CoachBoardDB } from './db';

const KEY = 'app';

export function createSettingsRepository(db: CoachBoardDB = defaultDb) {
  return {
    /** Loads settings, creating defaults (with a fresh device id) on first launch. */
    async load(): Promise<AppSettings> {
      const row = await db.settings.get(KEY);
      const parsed = appSettingsSchema.safeParse(row?.value ?? {});
      if (parsed.success) return parsed.data;
      // First launch, or corrupted settings: keep what can be kept, regenerate the rest.
      const previous = (row?.value ?? {}) as Partial<AppSettings>;
      const fresh = appSettingsSchema.parse({
        deviceId: typeof previous.deviceId === 'string' ? previous.deviceId : newId(),
      });
      const merged = appSettingsSchema.safeParse({
        ...fresh,
        ...previous,
        deviceId: fresh.deviceId,
      });
      const settings = merged.success ? merged.data : fresh;
      await db.settings.put({ key: KEY, value: settings });
      return settings;
    },

    async update(patch: Partial<Omit<AppSettings, 'deviceId'>>): Promise<AppSettings> {
      const current = await this.load();
      const next = appSettingsSchema.parse({ ...current, ...patch });
      await db.settings.put({ key: KEY, value: next });
      return next;
    },
  };
}

export const settingsRepository = createSettingsRepository();
