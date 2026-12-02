import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import {
  Share2,
  AlertTriangle,
  ArrowLeft,
  CalendarPlus,
  Pencil,
  Trash2,
  UserPlus,
  UserRound,
} from 'lucide-react';
import { displayName, duplicateJerseys, sortRoster } from '@/core/roster';
import type { Player } from '@/core/schemas/team';
import { teamRepository } from '@/db/teams';
import { shareRepository } from '@/db/share';
import { shareFileName } from '@/core/share';
import { ShareDialog } from '@/features/share/ShareDialog';
import { errorKey } from '@/i18n';
import { JerseyChip } from '@/ui/components/Badge';
import { Button, IconButton } from '@/ui/components/Button';
import { Card, SectionTitle } from '@/ui/components/Card';
import { ConfirmDialog } from '@/ui/components/ConfirmDialog';
import { EmptyState } from '@/ui/components/EmptyState';
import { PageHeader } from '@/ui/components/PageHeader';
import { ListSkeleton } from '@/ui/components/Skeleton';
import { useToast } from '@/ui/toast';
import { PlayerFormDialog } from './PlayerFormDialog';
import { TeamFormDialog } from './TeamFormDialog';

type PlayerDialog = { mode: 'add' } | { mode: 'edit'; player: Player } | null;

export function TeamDetailPage() {
  const { teamId = '' } = useParams();
  const { t } = useTranslation();
  const toast = useToast();
  const navigate = useNavigate();

  const data = useLiveQuery(async () => {
    const team = await teamRepository.getTeam(teamId);
    const players = team ? sortRoster(await teamRepository.listPlayers(teamId)) : [];
    return { team, players };
  }, [teamId]);

  const [editingTeam, setEditingTeam] = useState(false);
  const [deletingTeam, setDeletingTeam] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [playerDialog, setPlayerDialog] = useState<PlayerDialog>(null);
  const [removing, setRemoving] = useState<Player | null>(null);
  const [eraseHistory, setEraseHistory] = useState(false);

  const back = (
    <Link
      to="/"
      className="text-muted hover:text-text mb-2 inline-flex min-h-10 items-center gap-1 text-sm font-medium"
    >
      <ArrowLeft className="size-4" aria-hidden />
      {t('teams.title')}
    </Link>
  );

  if (data === undefined) return <ListSkeleton rows={4} />;
  const { team, players } = data;
  if (!team) {
    return (
      <>
        {back}
        <p className="text-muted">{t('teams.notFound')}</p>
      </>
    );
  }

  const dupes = duplicateJerseys(players);
  const fail = (error: unknown) => toast.show(t(errorKey(error)), { tone: 'error' });

  return (
    <>
      <PageHeader
        back={back}
        title={team.name}
        subtitle={[team.season, t('roster.count', { count: players.length })]
          .filter(Boolean)
          .join(' · ')}
        actions={
          <>
            {players.length > 0 ? (
              <Link to={`/matches/new?team=${team.id}`}>
                <Button tabIndex={-1} icon={<CalendarPlus className="size-5" aria-hidden />}>
                  {t('matches.new')}
                </Button>
              </Link>
            ) : null}
            <IconButton label={t('share.shareTeam')} onClick={() => setSharing(true)}>
              <Share2 className="size-5" aria-hidden />
            </IconButton>
            <IconButton label={t('teams.edit')} onClick={() => setEditingTeam(true)}>
              <Pencil className="size-5" aria-hidden />
            </IconButton>
            <IconButton
              label={t('common.delete')}
              onClick={() => setDeletingTeam(true)}
              className="hover:text-missed"
            >
              <Trash2 className="size-5" aria-hidden />
            </IconButton>
          </>
        }
      />

      {sharing ? (
        <ShareDialog
          title={t('share.shareTeam')}
          intro={t('share.teamIntro')}
          onClose={() => setSharing(false)}
          load={async () => ({
            fileName: shareFileName('team', team.name),
            json: JSON.stringify(await shareRepository.exportTeam(team.id)),
          })}
        />
      ) : null}

      <Card>
        <div className="mb-3 flex items-center justify-between gap-3">
          <SectionTitle className="mb-0">{t('roster.title')}</SectionTitle>
          {players.length > 0 ? (
            <Button
              size="md"
              variant="secondary"
              icon={<UserPlus className="size-5" aria-hidden />}
              onClick={() => setPlayerDialog({ mode: 'add' })}
            >
              {t('roster.addPlayer')}
            </Button>
          ) : null}
        </div>

        {players.length === 0 ? (
          <EmptyState
            icon={<UserRound className="size-8" aria-hidden />}
            title={t('roster.emptyTitle')}
            body={t('roster.emptyBody')}
            action={
              <Button
                size="lg"
                icon={<UserPlus className="size-5" aria-hidden />}
                onClick={() => setPlayerDialog({ mode: 'add' })}
              >
                {t('roster.addPlayer')}
              </Button>
            }
          />
        ) : (
          <>
            {[...dupes].map((jersey) => (
              <p
                key={jersey}
                className="border-warning/40 bg-warning/10 mb-3 flex gap-2 rounded-xl border p-3 text-sm"
                role="note"
              >
                <AlertTriangle className="text-warning size-5 shrink-0" aria-hidden />
                {t('roster.duplicateWarning', { jersey })}
              </p>
            ))}
            <ul className="divide-border divide-y">
              {players.map((player) => (
                <li key={player.id} className="flex items-center gap-3 py-2">
                  <JerseyChip number={player.usualJersey} />
                  <span className="min-w-0 flex-1 truncate font-medium">
                    {player.firstName} <span className="font-bold">{player.lastName}</span>
                  </span>
                  <IconButton
                    label={`${t('common.edit')} ${displayName(player)}`}
                    onClick={() => setPlayerDialog({ mode: 'edit', player })}
                  >
                    <Pencil className="size-5" aria-hidden />
                  </IconButton>
                  <IconButton
                    label={`${t('common.delete')} ${displayName(player)}`}
                    onClick={() => setRemoving(player)}
                    className="hover:text-missed"
                  >
                    <Trash2 className="size-5" aria-hidden />
                  </IconButton>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>

      <TeamFormDialog
        open={editingTeam}
        team={team}
        onClose={() => setEditingTeam(false)}
        onSubmit={async (input) => {
          try {
            await teamRepository.updateTeam(team.id, input);
            setEditingTeam(false);
            toast.show(t('teams.updated'));
          } catch (error) {
            fail(error);
          }
        }}
      />

      <PlayerFormDialog
        open={playerDialog !== null}
        player={playerDialog?.mode === 'edit' ? playerDialog.player : undefined}
        onClose={() => setPlayerDialog(null)}
        onSubmit={async (input, keepOpen) => {
          try {
            if (playerDialog?.mode === 'edit') {
              await teamRepository.updatePlayer(playerDialog.player.id, input);
              toast.show(t('roster.updated'));
            } else {
              await teamRepository.addPlayer(team.id, input);
              toast.show(t('roster.added'));
            }
            if (!keepOpen) setPlayerDialog(null);
          } catch (error) {
            fail(error);
          }
        }}
      />

      <ConfirmDialog
        open={deletingTeam}
        title={t('teams.deleteTitle', { name: team.name })}
        body={t('teams.deleteBody')}
        confirmLabel={t('common.delete')}
        onCancel={() => setDeletingTeam(false)}
        onConfirm={async () => {
          try {
            await teamRepository.deleteTeam(team.id);
            toast.show(t('teams.deleted'));
            navigate('/');
          } catch (error) {
            fail(error);
          }
        }}
      />

      <ConfirmDialog
        open={removing !== null}
        title={t('roster.deleteTitle', { name: removing ? displayName(removing) : '' })}
        body={t('roster.deleteBody')}
        confirmLabel={t('common.delete')}
        onCancel={() => {
          setRemoving(null);
          setEraseHistory(false);
        }}
        onConfirm={async () => {
          if (!removing) return;
          try {
            await teamRepository.deletePlayer(
              removing.id,
              eraseHistory
                ? { firstName: t('roster.erasedFirstName'), lastName: t('roster.erasedLastName') }
                : undefined,
            );
            toast.show(t(eraseHistory ? 'roster.erased' : 'roster.removed'));
          } catch (error) {
            fail(error);
          } finally {
            setRemoving(null);
            setEraseHistory(false);
          }
        }}
      >
        <label className="border-border mt-4 flex cursor-pointer items-start gap-3 rounded-xl border p-3">
          <input
            type="checkbox"
            className="accent-accent mt-1 size-5 shrink-0"
            checked={eraseHistory}
            onChange={(event) => setEraseHistory(event.target.checked)}
          />
          <span className="text-sm">
            <span className="block font-medium">{t('roster.eraseLabel')}</span>
            <span className="text-muted">{t('roster.eraseHint')}</span>
          </span>
        </label>
      </ConfirmDialog>
    </>
  );
}
