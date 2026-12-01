import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { isValidJersey } from '@/core/roster';
import type { Player, PlayerInput } from '@/core/schemas/team';
import { Button } from '@/ui/components/Button';
import { Dialog, DialogBody, DialogFooter } from '@/ui/components/Dialog';
import { TextField } from '@/ui/components/Field';

export interface PlayerFormDialogProps {
  open: boolean;
  player?: Player;
  onClose: () => void;
  /** keepOpen: "save and add another" flow for entering a full roster quickly. */
  onSubmit: (input: PlayerInput, keepOpen: boolean) => Promise<void>;
}

type Errors = Partial<Record<keyof PlayerInput, string>>;

export function PlayerFormDialog({ open, player, onClose, onSubmit }: PlayerFormDialogProps) {
  const { t } = useTranslation();
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={player ? t('roster.editPlayer') : t('roster.addPlayer')}
    >
      <PlayerForm player={player} onClose={onClose} onSubmit={onSubmit} />
    </Dialog>
  );
}

function PlayerForm({ player, onClose, onSubmit }: Omit<PlayerFormDialogProps, 'open'>) {
  const { t } = useTranslation();
  const [firstName, setFirstName] = useState(player?.firstName ?? '');
  const [lastName, setLastName] = useState(player?.lastName ?? '');
  const [jersey, setJersey] = useState(player?.usualJersey ?? '');
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const firstField = useRef<HTMLInputElement>(null);

  const validate = (): Errors => {
    const next: Errors = {};
    if (!firstName.trim()) next.firstName = t('errors.required');
    if (!lastName.trim()) next.lastName = t('errors.required');
    if (!isValidJersey(jersey)) next.usualJersey = t('errors.INVALID_JERSEY_NUMBER');
    return next;
  };

  const save = async (keepOpen: boolean) => {
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setBusy(true);
    try {
      await onSubmit({ firstName, lastName, usualJersey: jersey.trim() }, keepOpen);
      if (keepOpen) {
        setFirstName('');
        setLastName('');
        setJersey('');
        firstField.current?.focus();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        void save(false);
      }}
      className="contents"
      noValidate
    >
      <DialogBody>
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-[minmax(0,1fr)_8.5rem] gap-3">
            <TextField
              ref={firstField}
              label={t('roster.firstName')}
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              error={errors.firstName}
              autoComplete="off"
              maxLength={40}
              autoFocus
            />
            <TextField
              label={t('roster.jersey')}
              value={jersey}
              onChange={(e) => setJersey(e.target.value.replace(/[^0-9]/g, '').slice(0, 2))}
              error={errors.usualJersey}
              inputMode="numeric"
              hint={t('roster.jerseyHint')}
              className="[&_input]:tabular [&_input]:text-center [&_input]:text-lg [&_input]:font-bold"
            />
          </div>
          <TextField
            label={t('roster.lastName')}
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
            error={errors.lastName}
            autoComplete="off"
            maxLength={40}
          />
          {!player ? (
            <Button variant="ghost" onClick={() => void save(true)} disabled={busy}>
              {t('roster.saveAndAdd')}
            </Button>
          ) : null}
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
