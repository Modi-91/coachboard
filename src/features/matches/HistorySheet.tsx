import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pencil, RotateCcw, Undo2 } from 'lucide-react';
import { amendCommand, toggleVoidCommand } from '@/core/match/commands';
import type { HistoryItem, MatchState } from '@/core/match/replay';
import { FOUL_KINDS, type Match, type MatchEvent } from '@/core/schemas/match';
import { errorKey } from '@/i18n';
import { formatDate } from '@/i18n/format';
import { Badge } from '@/ui/components/Badge';
import { Button } from '@/ui/components/Button';
import { Dialog, DialogBody } from '@/ui/components/Dialog';
import { TextField } from '@/ui/components/Field';
import { cn } from '@/ui/cn';
import { useToast } from '@/ui/toast';
import { describeEvent, formatClock, isEditable, periodLabel } from './labels';
import { PlayerGrid } from './PlayerGrid';
import { HalfCourt } from '@/ui/court/HalfCourt';
import { useElementWidth } from '@/ui/court/useElementWidth';
import { useSettings } from '@/app/settings-context';
import type { CourtPoint } from '@/core/court/geometry';
import type { MatchContext } from './useMatch';

export interface HistorySheetProps {
  open: boolean;
  onClose: () => void;
  match: Match;
  state: MatchState;
  run: MatchContext['run'];
  readOnly: boolean;
}

/**
 * Every recorded action, newest first. Cancelling or correcting adds a new event that
 * points to the original: nothing is ever erased, and every correction can be undone.
 */
export function HistorySheet({ open, onClose, match, state, run, readOnly }: HistorySheetProps) {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const [editing, setEditing] = useState<HistoryItem | null>(null);

  const exec = async (build: Parameters<MatchContext['run']>[0]) => {
    try {
      await run(build);
    } catch (error) {
      toast.show(t(errorKey(error)), { tone: 'error' });
    }
  };

  return (
    <>
      <Dialog open={open && !editing} onClose={onClose} title={t('history.title')}>
        <DialogBody>
          {state.history.length === 0 ? (
            <p className="text-muted py-6 text-center">{t('history.empty')}</p>
          ) : (
            <ol className="divide-border flex flex-col divide-y">
              {state.history.map((item) => {
                const correction = [
                  'void',
                  'amend',
                  'score_adjustment',
                  'foul_adjustment',
                ].includes(item.event.type);
                return (
                  <li key={item.event.id} className="flex items-center gap-3 py-2">
                    <span className="tabular text-muted w-10 shrink-0 text-xs font-bold">
                      {periodLabel(t, item.event.period, match.format)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p
                        className={cn(
                          'text-sm font-medium',
                          item.voided && 'text-muted line-through',
                        )}
                      >
                        {describeEvent(t, match, state, item.event, item.payload)}
                      </p>
                      <p className="text-muted flex flex-wrap items-center gap-1.5 text-xs">
                        {formatDate(item.event.createdAt, i18n.language, { timeStyle: 'short' })}
                        {item.voided ? <Badge tone="missed">{t('history.cancelled')}</Badge> : null}
                        {item.amended ? (
                          <Badge tone="warning">{t('history.corrected')}</Badge>
                        ) : null}
                        {correction && !item.voided ? <Badge>−1 / ✎</Badge> : null}
                      </p>
                    </div>
                    {!readOnly ? (
                      <div className="flex shrink-0 gap-1">
                        {isEditable(item) && !state.ended ? (
                          <button
                            type="button"
                            aria-label={t('history.edit')}
                            onClick={() => setEditing(item)}
                            className="text-muted hover:bg-surface-2 hover:text-text flex size-11 items-center justify-center rounded-xl"
                          >
                            <Pencil className="size-4" aria-hidden />
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => exec((c) => toggleVoidCommand(c, item.event.id))}
                          className="text-muted hover:bg-surface-2 hover:text-text inline-flex min-h-11 items-center gap-1 rounded-xl px-2.5 text-xs font-semibold"
                        >
                          {item.voided ? (
                            <RotateCcw className="size-4" aria-hidden />
                          ) : (
                            <Undo2 className="size-4" aria-hidden />
                          )}
                          {item.voided ? t('history.restore') : t('history.cancel')}
                        </button>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          )}
        </DialogBody>
      </Dialog>

      <Dialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={t('history.editTitle')}
      >
        {editing ? (
          <DialogBody>
            <EditForm
              item={editing}
              match={match}
              state={state}
              onSave={async (patch) => {
                await exec((c) => amendCommand(c, editing.event.id, patch));
                setEditing(null);
              }}
            />
          </DialogBody>
        ) : null}
      </Dialog>
    </>
  );
}

type Patch = Extract<MatchEvent, { type: 'amend' }>['payload']['patch'];

function EditForm({
  item,
  match,
  state,
  onSave,
}: {
  item: HistoryItem;
  match: Match;
  state: MatchState;
  onSave: (patch: Patch) => void;
}) {
  const { t } = useTranslation();
  const payload = item.payload as Record<string, unknown>;
  const [playerId, setPlayerId] = useState(payload.playerId as string);
  const [made, setMade] = useState(payload.made as boolean | number);
  const [value, setValue] = useState(payload.value as 2 | 3 | undefined);
  const [kind, setKind] = useState(payload.kind as (typeof FOUL_KINDS)[number] | undefined);
  const { settings } = useSettings();
  const [courtRef, courtWidth] = useElementWidth<HTMLDivElement>();
  const initialPoint =
    typeof payload.x === 'number' && typeof payload.y === 'number'
      ? { x: payload.x, y: payload.y }
      : null;
  const [point, setPoint] = useState<CourtPoint | null>(initialPoint);
  const attempted = (payload.attempted as number | undefined) ?? 1;
  const [team, setTeam] = useState(payload.team as 'us' | 'them' | undefined);
  const [clock, setClock] = useState(
    typeof payload.remaining === 'number' ? formatClock(payload.remaining) : '',
  );
  const clockMatch = /^(\d{1,2}):([0-5]\d)$/.exec(clock.trim());
  const remaining = clockMatch ? Number(clockMatch[1]) * 60 + Number(clockMatch[2]) : null;

  const option = (selected: boolean) =>
    cn(
      'min-h-12 rounded-xl border px-3 font-semibold',
      selected ? 'border-accent bg-accent text-on-accent' : 'border-border bg-surface-2',
    );

  return (
    <div className="flex flex-col gap-4">
      {item.event.type === 'substitution' ? (
        <TextField
          label={t('history.subTime')}
          hint={t('history.subTimeHint')}
          inputMode="numeric"
          value={clock}
          onChange={(e) => setClock(e.target.value)}
        />
      ) : item.event.type === 'timeout' ? (
        <div className="grid grid-cols-2 gap-2">
          {(['us', 'them'] as const).map((side) => (
            <button
              key={side}
              type="button"
              className={cn('truncate', option(team === side))}
              onClick={() => setTeam(side)}
            >
              {side === 'us' ? match.teamName : match.opponent}
            </button>
          ))}
        </div>
      ) : (
        <PlayerGrid
          players={state.players}
          allowFouledOut
          selectedId={playerId}
          onPick={setPlayerId}
        />
      )}
      {item.event.type === 'shot' ? (
        <div className="grid grid-cols-4 gap-2">
          <button type="button" className={option(made === true)} onClick={() => setMade(true)}>
            ✓ {t('live.made')}
          </button>
          <button type="button" className={option(made === false)} onClick={() => setMade(false)}>
            ✕ {t('live.missed')}
          </button>
          <button type="button" className={option(value === 2)} onClick={() => setValue(2)}>
            {t('live.twoPoints')}
          </button>
          <button type="button" className={option(value === 3)} onClick={() => setValue(3)}>
            {t('live.threePoints')}
          </button>
        </div>
      ) : null}
      {item.event.type === 'shot' ? (
        <div className="flex flex-col gap-1.5">
          <p className="text-sm font-medium">
            {initialPoint && !payload.approximate ? t('history.position') : t('history.placeShot')}
          </p>
          <div ref={courtRef} className="rounded-card mx-auto w-full max-w-xs overflow-hidden">
            <HalfCourt
              width={courtWidth}
              themeKey={settings.theme}
              ariaLabel={t('history.placeShot')}
              pending={point}
              onTap={setPoint}
            />
          </div>
        </div>
      ) : null}
      {item.event.type === 'free_throw' ? (
        <div className="grid grid-cols-4 gap-2">
          {Array.from({ length: attempted + 1 }, (_, n) => (
            <button
              key={n}
              type="button"
              className={cn('tabular', option(made === n))}
              onClick={() => setMade(n)}
            >
              {n}/{attempted}
            </button>
          ))}
        </div>
      ) : null}
      {item.event.type === 'foul' ? (
        <div className="grid grid-cols-2 gap-2">
          {FOUL_KINDS.map((k) => (
            <button key={k} type="button" className={option(kind === k)} onClick={() => setKind(k)}>
              {t(`fouls.${k}`)}
            </button>
          ))}
        </div>
      ) : null}
      <Button
        size="lg"
        block
        disabled={item.event.type === 'substitution' && remaining === null}
        onClick={() => {
          const patch: Patch = {};
          if (remaining !== null && remaining !== payload.remaining) patch.remaining = remaining;
          if (playerId !== payload.playerId) patch.playerId = playerId;
          if (team && team !== payload.team) patch.team = team;
          if (made !== payload.made) patch.made = made;
          if (value !== undefined && value !== payload.value) {
            patch.value = value;
            patch.valueOverridden = true;
          }
          if (kind && kind !== payload.kind) patch.kind = kind;
          if (point && (point.x !== initialPoint?.x || point.y !== initialPoint?.y)) {
            patch.x = Math.round(point.x * 100) / 100;
            patch.y = Math.round(point.y * 100) / 100;
          }
          onSave(patch);
        }}
      >
        {t('common.save')}
      </Button>
    </div>
  );
}
