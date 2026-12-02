import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { DatabaseBackup } from 'lucide-react';
import { useSettings } from '@/app/settings-context';
import { backupAgeDays, shouldRemindBackup, snoozeUntil } from '@/core/share';
import { shareRepository } from '@/db/share';
import { Button } from '@/ui/components/Button';
import { saveBackup } from './saveBackup';

/**
 * Banner shown when the last backup is more than 7 days old (or never made, once there is
 * data worth keeping). "Later" hides it for two days.
 */
export function BackupReminder({ force = false }: { force?: boolean }) {
  const { t } = useTranslation();
  const { settings, update } = useSettings();
  const firstDataAt = useLiveQuery(() => shareRepository.firstDataAt(), []);
  const [busy, setBusy] = useState(false);
  const now = new Date();
  // "Later" also hides the reminder shown after a game, for two days.
  const snoozed = Boolean(
    settings.backupReminderSnoozedUntil && settings.backupReminderSnoozedUntil > now.toISOString(),
  );
  const show =
    (force && !snoozed) ||
    shouldRemindBackup({
      now,
      lastBackupAt: settings.lastBackupAt,
      snoozedUntil: settings.backupReminderSnoozedUntil,
      hasData: Boolean(firstDataAt),
      firstDataAt: firstDataAt ?? null,
    });
  if (!show) return null;
  const age = backupAgeDays(settings.lastBackupAt, now);
  return (
    <aside
      aria-label={t('backup.reminder.label')}
      className="border-warning/40 bg-warning/10 mb-4 flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center"
    >
      <DatabaseBackup className="text-warning size-6 shrink-0" aria-hidden />
      <div className="flex-1 text-sm">
        <p className="font-semibold">
          {force
            ? t('backup.reminder.afterMatch')
            : age === null
              ? t('backup.reminder.never')
              : t('backup.reminder.old', { count: age })}
        </p>
        <p className="text-muted">{t('backup.reminder.why')}</p>
      </div>
      <div className="flex gap-2">
        <Button
          variant="ghost"
          onClick={() => void update({ backupReminderSnoozedUntil: snoozeUntil(new Date()) })}
        >
          {t('backup.reminder.later')}
        </Button>
        <Button
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await saveBackup(update);
            } finally {
              setBusy(false);
            }
          }}
        >
          {t('backup.save')}
        </Button>
      </div>
    </aside>
  );
}
