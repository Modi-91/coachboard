import { z } from 'zod';
import { DEFAULT_LIVE_ALERTS, liveAlertSettingsSchema } from '../match/alerts';

export const SUPPORTED_LANGUAGES = ['en', 'fr'] as const;
export type Language = (typeof SUPPORTED_LANGUAGES)[number];

export const THEMES = ['dark', 'light', 'system'] as const;
export type ThemePreference = (typeof THEMES)[number];

/**
 * Device-level preferences. AI keys are deliberately NOT part of this schema:
 * they live in a separate store so they can never leak into an export or a backup.
 */
export const appSettingsSchema = z.object({
  language: z.enum(SUPPORTED_LANGUAGES).nullable().default(null),
  theme: z.enum(THEMES).default('dark'),
  deviceId: z.uuid(),
  installBannerDismissedAt: z.iso.datetime().nullable().default(null),
  lastBackupAt: z.iso.datetime().nullable().default(null),
  backupReminderSnoozedUntil: z.iso.datetime().nullable().default(null),
  /**
   * Live entry: tap the court for each shot (V1), or quick entry with only 2 or 3 points
   * (V2 default: the coach has no time to place shots on the bench).
   */
  placeShotsOnCourt: z.boolean().default(false),
  liveAlerts: liveAlertSettingsSchema.default(DEFAULT_LIVE_ALERTS),
});

export type AppSettings = z.infer<typeof appSettingsSchema>;

/** Picks the first supported language from the browser preferences, English otherwise. */
export function detectLanguage(browserLanguages: readonly string[]): Language {
  for (const tag of browserLanguages) {
    const base = tag.toLowerCase().split('-')[0];
    if (base === 'fr' || base === 'en') return base;
  }
  return 'en';
}
