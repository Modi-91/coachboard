import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArchiveRestore, DatabaseBackup, Trash2 } from 'lucide-react';
import { useSettings } from '@/app/settings-context';
import { backupAgeDays, BACKUP_MAX_AGE_DAYS, ShareParseError } from '@/core/share';
import { shareRepository, wipeDevice, type ImportResult } from '@/db/share';
import { formatDate } from '@/i18n/format';
import { Button } from '@/ui/components/Button';
import { Card, SectionTitle } from '@/ui/components/Card';
import { ConfirmDialog } from '@/ui/components/ConfirmDialog';
import { pickFile } from '@/features/share/deliver';
import { ImportSummary } from '@/features/share/ReceiveDialog';
import { saveBackup } from './saveBackup';

/** Full backup, restore and erase: the safety net of a local-first app. */
export function BackupCard() {
  const { t, i18n } = useTranslation();
  const { settings, update } = useSettings();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [restored, setRestored] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const age = backupAgeDays(settings.lastBackupAt, new Date());
  const stale = age === null || age >= BACKUP_MAX_AGE_DAYS;

  return (
    <Card className="flex flex-col gap-4">
      <SectionTitle className="mb-0">{t('backup.title')}</SectionTitle>
      <div>
        <p className="font-medium">{t('backup.last')}</p>
        <p className={stale ? 'text-warning text-sm' : 'text-muted text-sm'}>
          {settings.lastBackupAt
            ? formatDate(settings.lastBackupAt, i18n.language, {
                dateStyle: 'long',
                timeStyle: 'short',
              })
            : t('backup.never')}
        </p>
      </div>
      <p className="text-muted text-sm">{t('backup.intro')}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={busy}
          icon={<DatabaseBackup className="size-5" aria-hidden />}
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              const outcome = await saveBackup(update);
              setMessage(outcome === 'cancelled' ? null : t(`backup.done.${outcome}`));
            } catch {
              setError(t('share.exportError'));
            } finally {
              setBusy(false);
            }
          }}
        >
          {t('backup.save')}
        </Button>
        <Button
          variant="secondary"
          disabled={busy}
          icon={<ArchiveRestore className="size-5" aria-hidden />}
          onClick={async () => {
            const file = await pickFile();
            if (!file) return;
            setBusy(true);
            setError(null);
            setRestored(null);
            try {
              setRestored(await shareRepository.importText(await file.text()));
            } catch (failure) {
              setError(
                t(
                  failure instanceof ShareParseError
                    ? `share.errors.${failure.reason}`
                    : 'share.errors.IMPORT_FAILED',
                ),
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          {t('backup.restore')}
        </Button>
      </div>
      {message ? (
        <p className="text-made text-sm" role="status">
          {message}
        </p>
      ) : null}
      {restored ? <ImportSummary result={restored} /> : null}
      {error ? (
        <p className="text-missed text-sm" role="alert">
          {error}
        </p>
      ) : null}
      <div className="border-border border-t pt-4">
        <Button
          variant="ghost"
          className="text-missed"
          icon={<Trash2 className="size-5" aria-hidden />}
          onClick={() => setConfirmWipe(true)}
        >
          {t('backup.wipe')}
        </Button>
        <p className="text-muted mt-1 text-sm">{t('backup.wipeHint')}</p>
      </div>
      <ConfirmDialog
        open={confirmWipe}
        title={t('backup.wipeTitle')}
        body={t('backup.wipeBody')}
        confirmLabel={t('backup.wipeConfirm')}
        onCancel={() => setConfirmWipe(false)}
        onConfirm={async () => {
          await wipeDevice();
          window.location.replace(window.location.pathname);
        }}
      />
    </Card>
  );
}
