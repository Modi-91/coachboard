import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SendPanel } from '@/features/share/SendPanel';
import { Dialog, DialogBody } from '@/ui/components/Dialog';
import { Skeleton } from '@/ui/components/Skeleton';
import { cn } from '@/ui/cn';
import {
  buildExport,
  countTeamMatches,
  EXPORT_FORMATS,
  type BulkKind,
  type ExportFormat,
  type ExportPayload,
} from './exports';

/**
 * Exports the selection in one file: a CoachBoard file (to open on another phone, by file
 * or QR codes) or a spreadsheet. Rendered only while open.
 */
export function BulkExportDialog({
  kind,
  ids,
  onClose,
  onSent,
}: {
  kind: BulkKind;
  ids: readonly string[];
  onClose: () => void;
  /** The file left the phone (shared, downloaded or shown as QR codes). */
  onSent: () => void;
}) {
  const { t, i18n } = useTranslation();
  const formats = EXPORT_FORMATS[kind];
  const [format, setFormat] = useState<ExportFormat>(formats[0]!);
  const [includeMatches, setIncludeMatches] = useState(true);
  const [teamMatches, setTeamMatches] = useState<number | null>(null);
  const lang = i18n.language;
  const request = `${format}-${includeMatches}`;
  // The last file built, for the request it answers: a stale one is never shown.
  const [built, setBuilt] = useState<{ request: string; payload: ExportPayload | null } | null>(
    null,
  );
  const current = built?.request === request ? built : null;
  const payload = current?.payload ?? null;
  const failed = current !== null && current.payload === null;

  useEffect(() => {
    if (kind !== 'teams') return;
    let alive = true;
    void countTeamMatches(ids).then((n) => alive && setTeamMatches(n));
    return () => {
      alive = false;
    };
  }, [kind, ids]);

  useEffect(() => {
    let alive = true;
    buildExport(kind, format, ids, { includeMatches, t, lang }).then(
      (value) => alive && setBuilt({ request, payload: value }),
      () => alive && setBuilt({ request, payload: null }),
    );
    return () => {
      alive = false;
    };
  }, [kind, format, ids, includeMatches, t, lang, request]);

  return (
    <Dialog open onClose={onClose} title={t('export.title')}>
      <DialogBody>
        <div className="flex flex-col gap-4">
          <fieldset className="flex flex-col gap-2">
            <legend className="sr-only">{t('export.formatLabel')}</legend>
            {formats.map((item) => (
              <label
                key={item}
                className={cn(
                  'has-[:focus-visible]:outline-focus flex min-h-12 cursor-pointer flex-col justify-center rounded-xl border px-3 py-2 has-[:focus-visible]:outline-2',
                  format === item ? 'border-accent bg-accent/10' : 'border-border',
                )}
              >
                <input
                  type="radio"
                  name="export-format"
                  className="sr-only"
                  checked={format === item}
                  onChange={() => setFormat(item)}
                />
                <span className="font-medium">{t(`export.${item}`)}</span>
                <span className="text-muted text-sm">
                  {t(item === 'json' ? 'export.jsonHint' : 'export.csvHint')}
                </span>
              </label>
            ))}
          </fieldset>
          {kind === 'teams' && format === 'json' && teamMatches !== null && teamMatches > 0 ? (
            <label className="flex min-h-12 items-center gap-3">
              <input
                type="checkbox"
                className="accent-accent size-5"
                checked={includeMatches}
                onChange={(event) => setIncludeMatches(event.target.checked)}
              />
              {t('export.includeMatches', { count: teamMatches })}
            </label>
          ) : null}
          {failed ? (
            <p className="text-missed text-sm" role="alert">
              {t('share.exportError')}
            </p>
          ) : payload ? (
            <SendPanel key={request} payload={payload} onSent={onSent} />
          ) : (
            <Skeleton className="h-28" />
          )}
        </div>
      </DialogBody>
    </Dialog>
  );
}
