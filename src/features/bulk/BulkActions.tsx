import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, DatabaseBackup } from 'lucide-react';
import { useSettings } from '@/app/settings-context';
import { backupAgeDays, BACKUP_MAX_AGE_DAYS } from '@/core/share';
import { bulkRepository, type DeletionSnapshot } from '@/db/bulk';
import { saveBackup } from '@/features/backup/saveBackup';
import { errorKey } from '@/i18n';
import { Button } from '@/ui/components/Button';
import { ConfirmDialog } from '@/ui/components/ConfirmDialog';
import { SelectionBar } from '@/ui/selection/SelectionBar';
import type { Selection } from '@/ui/selection/useSelection';
import { useToast } from '@/ui/toast';
import { BulkExportDialog } from './BulkExportDialog';
import type { BulkKind } from './exports';

interface PendingDeletion {
  ids: string[];
  title: string;
  body: string;
}

const deletedKey = {
  teams: 'selection.deletedTeams',
  matches: 'selection.deletedMatches',
  plays: 'selection.deletedPlays',
} as const;

/**
 * The bottom bar of a list in selection mode, with its two actions: delete (confirmed with
 * the real volumes, undoable for 10 s) and export.
 */
export function BulkActions({ kind, selection }: { kind: BulkKind; selection: Selection }) {
  const { t } = useTranslation();
  const toast = useToast();
  const { settings, update } = useSettings();
  const [deleting, setDeleting] = useState<PendingDeletion | null>(null);
  const [exporting, setExporting] = useState<string[] | null>(null);
  const [backingUp, setBackingUp] = useState(false);
  const age = backupAgeDays(settings.lastBackupAt, new Date());
  const staleBackup = age === null || age >= BACKUP_MAX_AGE_DAYS;

  const askDelete = async () => {
    const ids = selection.selectedIds;
    const count = ids.length;
    if (kind === 'teams') {
      const preview = await bulkRepository.previewTeamDeletion(ids);
      const body = [
        t('selection.deleteTeamsBody', {
          players: t('selection.players', { count: preview.players }),
          matches: t('selection.matches', { count: preview.matches }),
          plans: t('selection.plans', { count: preview.plans }),
        }),
        preview.liveMatches > 0
          ? t('selection.liveIncluded', { count: preview.liveMatches })
          : null,
      ]
        .filter(Boolean)
        .join(' ');
      setDeleting({ ids, title: t('selection.deleteTeamsTitle', { count }), body });
    } else if (kind === 'matches') {
      setDeleting({
        ids,
        title: t('selection.deleteMatchesTitle', { count }),
        body: t('selection.deleteMatchesBody'),
      });
    } else {
      setDeleting({
        ids,
        title: t('selection.deletePlaysTitle', { count }),
        body: t('selection.deletePlaysBody'),
      });
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    const { ids } = deleting;
    setDeleting(null);
    try {
      const snapshot: DeletionSnapshot =
        kind === 'teams'
          ? await bulkRepository.deleteTeams(ids)
          : kind === 'matches'
            ? await bulkRepository.deleteMatches(ids)
            : await bulkRepository.deletePlays(ids);
      selection.stop();
      toast.show(t(deletedKey[kind], { count: ids.length }), {
        action: {
          label: t('selection.undo'),
          onClick: () => {
            bulkRepository.restoreSnapshot(snapshot).then(
              () => toast.show(t('selection.restored')),
              (error: unknown) => toast.show(t(errorKey(error)), { tone: 'error' }),
            );
          },
        },
      });
    } catch (error) {
      toast.show(t(errorKey(error)), { tone: 'error' });
    }
  };

  return (
    <>
      <SelectionBar
        selection={selection}
        onExport={() => setExporting(selection.selectedIds)}
        onDelete={() => void askDelete()}
      />
      {deleting ? (
        <ConfirmDialog
          open
          title={deleting.title}
          body={deleting.body}
          confirmLabel={t('selection.delete')}
          onConfirm={() => void confirmDelete()}
          onCancel={() => setDeleting(null)}
        >
          {staleBackup ? (
            <div className="border-warning/40 bg-warning/10 mt-3 flex flex-col gap-2 rounded-xl border p-3">
              <p className="flex gap-2 text-sm">
                <AlertTriangle className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
                {t('selection.backupWarning')}
              </p>
              <Button
                variant="secondary"
                disabled={backingUp}
                icon={<DatabaseBackup className="size-5" aria-hidden />}
                onClick={async () => {
                  setBackingUp(true);
                  try {
                    await saveBackup(update);
                  } catch (error) {
                    toast.show(t(errorKey(error)), { tone: 'error' });
                  } finally {
                    setBackingUp(false);
                  }
                }}
              >
                {t('selection.backupFirst')}
              </Button>
            </div>
          ) : null}
        </ConfirmDialog>
      ) : null}
      {exporting ? (
        <BulkExportDialog
          kind={kind}
          ids={exporting}
          onClose={() => setExporting(null)}
          onSent={() => selection.stop()}
        />
      ) : null}
    </>
  );
}
