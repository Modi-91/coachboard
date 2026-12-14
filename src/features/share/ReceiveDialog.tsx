import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, FileDown, ScanLine } from 'lucide-react';
import { ShareParseError } from '@/core/share';
import { PlayImportError } from '@/db/plays';
import { shareRepository, type ImportResult } from '@/db/share';
import { Button } from '@/ui/components/Button';
import { Dialog, DialogBody } from '@/ui/components/Dialog';
import { pickFile } from './deliver';
import { QrScanner } from './QrScanner';

function errorKey(error: unknown): string {
  if (error instanceof ShareParseError) return `share.errors.${error.reason}`;
  if (error instanceof PlayImportError) return 'share.errors.INVALID_FILE';
  return 'share.errors.IMPORT_FAILED';
}

function resultLink(result: ImportResult): string {
  switch (result.kind) {
    case 'match':
      return result.editable ? `/matches/${result.matchId}/live` : `/matches/${result.matchId}`;
    case 'team':
      return `/teams/${result.teamId}`;
    case 'plays':
      return result.count === 1 && result.firstId ? `/playbook/${result.firstId}` : '/playbook';
    case 'backup':
      return '/';
    case 'bundle':
      return '/matches';
  }
}

export function ImportSummary({ result }: { result: ImportResult }) {
  const { t } = useTranslation();
  const text =
    result.kind === 'match'
      ? [
          t(result.handoff ? 'share.result.handoff' : 'share.result.match', {
            opponent: result.opponent,
          }),
          t('share.result.events', { count: result.addedEvents }),
          result.editable ? t('share.result.editable') : t('share.result.readOnly'),
        ].join(' ')
      : result.kind === 'team'
        ? t('share.result.team', { name: result.name, count: result.players })
        : result.kind === 'plays'
          ? t('share.result.plays', { count: result.count })
          : result.kind === 'bundle'
            ? t('share.result.bundle', { teams: result.teams, matches: result.matches })
            : t('share.result.backup', {
                teams: result.teams,
                matches: result.matches,
                plays: result.plays,
              });
  return (
    <div
      className="border-made/40 bg-made/10 flex flex-col gap-3 rounded-xl border p-3"
      role="status"
    >
      <p className="flex gap-2">
        <CheckCircle2 className="text-made mt-0.5 size-5 shrink-0" aria-hidden />
        {text}
      </p>
      <Link to={resultLink(result)} className="text-accent font-semibold underline">
        {t(`share.result.open.${result.kind}`)}
      </Link>
    </div>
  );
}

/** Receives anything CoachBoard can share: a file, or QR codes read with the camera. */
export function ReceiveDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<'choose' | 'scan'>('choose');
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const importText = async (text: string) => {
    setBusy(true);
    setError(null);
    try {
      setResult(await shareRepository.importText(text));
    } catch (failure) {
      setError(t(errorKey(failure)));
    } finally {
      setBusy(false);
      setMode('choose');
    }
  };

  return (
    <Dialog open onClose={onClose} title={t('share.receiveTitle')}>
      <DialogBody>
        <div className="flex flex-col gap-4">
          {result ? (
            <ImportSummary result={result} />
          ) : mode === 'scan' ? (
            <>
              <QrScanner onComplete={(json) => void importText(json)} />
              <Button variant="secondary" onClick={() => setMode('choose')}>
                {t('common.cancel')}
              </Button>
            </>
          ) : (
            <>
              <p className="text-muted">{t('share.receiveIntro')}</p>
              <Button
                size="lg"
                disabled={busy}
                icon={<FileDown className="size-5" aria-hidden />}
                onClick={async () => {
                  const file = await pickFile();
                  if (file) await importText(await file.text());
                }}
              >
                {t('share.chooseFile')}
              </Button>
              <Button
                size="lg"
                variant="secondary"
                disabled={busy}
                icon={<ScanLine className="size-5" aria-hidden />}
                onClick={() => setMode('scan')}
              >
                {t('share.scanQr')}
              </Button>
              {error ? (
                <p className="text-missed text-sm" role="alert">
                  {error}
                </p>
              ) : null}
            </>
          )}
        </div>
      </DialogBody>
    </Dialog>
  );
}
