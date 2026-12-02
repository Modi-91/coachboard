/** When to remind the coach to back up (everything lives on the device: risk number one). */
export const BACKUP_MAX_AGE_DAYS = 7;
export const BACKUP_SNOOZE_DAYS = 2;

const DAY = 86_400_000;

export interface BackupReminderInput {
  now: Date;
  lastBackupAt: string | null;
  snoozedUntil: string | null;
  /** Nothing to lose yet: no reminder on a fresh install. */
  hasData: boolean;
  /** Date of the oldest data, so a new user is not nagged on day one. */
  firstDataAt: string | null;
}

export function backupAgeDays(lastBackupAt: string | null, now: Date): number | null {
  return lastBackupAt ? Math.floor((now.getTime() - Date.parse(lastBackupAt)) / DAY) : null;
}

export function shouldRemindBackup(input: BackupReminderInput): boolean {
  const { now, lastBackupAt, snoozedUntil, hasData, firstDataAt } = input;
  if (!hasData) return false;
  if (snoozedUntil && Date.parse(snoozedUntil) > now.getTime()) return false;
  const since = lastBackupAt ?? firstDataAt;
  if (!since) return false;
  return now.getTime() - Date.parse(since) >= BACKUP_MAX_AGE_DAYS * DAY;
}

export function snoozeUntil(now: Date, days = BACKUP_SNOOZE_DAYS): string {
  return new Date(now.getTime() + days * DAY).toISOString();
}
