import { shareFileName } from '@/core/share';
import type { AppSettings } from '@/core/schemas/settings';
import { shareRepository } from '@/db/share';
import { deliverFile, type DeliveryOutcome } from '@/features/share/deliver';

/**
 * Exports everything on the device and records the date (unless the coach cancelled the
 * share sheet). The file goes where the coach chooses: Files, iCloud Drive, Drive, email…
 */
export async function saveBackup(
  update: (patch: Partial<Omit<AppSettings, 'deviceId'>>) => Promise<void>,
): Promise<DeliveryOutcome> {
  const backup = await shareRepository.createBackup();
  const outcome = await deliverFile(
    shareFileName('backup', '', backup.exported_at.slice(0, 10)),
    JSON.stringify(backup),
  );
  // Through the settings context, so every screen shows the new date at once.
  if (outcome !== 'cancelled') {
    await update({ lastBackupAt: backup.exported_at, backupReminderSnoozedUntil: null });
  }
  return outcome;
}
