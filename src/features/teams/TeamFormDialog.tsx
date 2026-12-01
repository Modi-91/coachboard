import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { Team, TeamInput } from '@/core/schemas/team';
import { Button } from '@/ui/components/Button';
import { Dialog, DialogBody, DialogFooter } from '@/ui/components/Dialog';
import { TextField } from '@/ui/components/Field';

export interface TeamFormDialogProps {
  open: boolean;
  team?: Team;
  onClose: () => void;
  onSubmit: (input: TeamInput) => Promise<void>;
}

export function TeamFormDialog({ open, team, onClose, onSubmit }: TeamFormDialogProps) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onClose={onClose} title={team ? t('teams.edit') : t('teams.new')}>
      {/* Mounted only while open, so the form state starts fresh each time. */}
      <TeamForm team={team} onClose={onClose} onSubmit={onSubmit} />
    </Dialog>
  );
}

function TeamForm({ team, onClose, onSubmit }: Omit<TeamFormDialogProps, 'open'>) {
  const { t } = useTranslation();
  const [name, setName] = useState(team?.name ?? '');
  const [season, setSeason] = useState(team?.season ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) {
      setError(t('errors.required'));
      return;
    }
    setBusy(true);
    try {
      await onSubmit({ name, season });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="contents" noValidate>
      <DialogBody>
        <div className="flex flex-col gap-4">
          <TextField
            label={t('teams.name')}
            placeholder={t('teams.namePlaceholder')}
            value={name}
            onChange={(e) => setName(e.target.value)}
            error={error}
            maxLength={60}
            autoFocus
            required
          />
          <TextField
            label={`${t('teams.season')} (${t('common.optional')})`}
            placeholder={t('teams.seasonPlaceholder')}
            value={season}
            onChange={(e) => setSeason(e.target.value)}
            maxLength={20}
          />
        </div>
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" onClick={onClose}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" disabled={busy}>
          {t('common.save')}
        </Button>
      </DialogFooter>
    </form>
  );
}
