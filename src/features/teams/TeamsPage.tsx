import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { ChevronRight, Plus, Users } from 'lucide-react';
import { db } from '@/db/db';
import { teamRepository } from '@/db/teams';
import { errorKey } from '@/i18n';
import { Button } from '@/ui/components/Button';
import { EmptyState } from '@/ui/components/EmptyState';
import { PageHeader } from '@/ui/components/PageHeader';
import { ListSkeleton } from '@/ui/components/Skeleton';
import { useToast } from '@/ui/toast';
import { SelectableItem } from '@/ui/selection/SelectableItem';
import { SelectionHeader } from '@/ui/selection/SelectionBar';
import { useSelection } from '@/ui/selection/useSelection';
import { BulkActions } from '@/features/bulk/BulkActions';
import { DemoButton } from '@/features/demo/DemoButton';
import { TeamFormDialog } from './TeamFormDialog';

const NO_TEAMS: never[] = [];

export function TeamsPage() {
  const { t } = useTranslation();
  const toast = useToast();
  const [creating, setCreating] = useState(false);

  // useLiveQuery re-renders automatically whenever IndexedDB changes.
  const teams = useLiveQuery(async () => {
    const list = await teamRepository.listTeams();
    return Promise.all(
      list.map(async (team) => ({
        team,
        players: await db.players.where('teamId').equals(team.id).count(),
      })),
    );
  });
  const selection = useSelection(teams ?? NO_TEAMS, ({ team }) => team.id);

  return (
    <>
      <PageHeader
        title={t('teams.title')}
        subtitle={t('app.tagline')}
        actions={
          teams && teams.length > 0 ? (
            <Button
              icon={<Plus className="size-5" aria-hidden />}
              onClick={() => setCreating(true)}
            >
              {t('teams.new')}
            </Button>
          ) : null
        }
      />

      {teams === undefined ? (
        <ListSkeleton />
      ) : teams.length === 0 ? (
        <EmptyState
          icon={<Users className="size-8" aria-hidden />}
          title={t('teams.emptyTitle')}
          body={t('teams.emptyBody')}
          action={
            <div className="flex flex-col items-center gap-3">
              <Button
                size="lg"
                icon={<Plus className="size-5" aria-hidden />}
                onClick={() => setCreating(true)}
              >
                {t('teams.createFirst')}
              </Button>
              <DemoButton />
              <p className="text-muted max-w-xs text-center text-xs">{t('demo.hint')}</p>
            </div>
          }
        />
      ) : (
        <div className="flex flex-col gap-3">
          <SelectionHeader selection={selection} />
          <ul className="grid gap-3 sm:grid-cols-2">
            {teams.map(({ team, players }) => (
              <li key={team.id}>
                <SelectableItem
                  selecting={selection.active}
                  checked={selection.isSelected(team.id)}
                  onToggle={() => selection.toggle(team.id)}
                  label={team.name}
                  to={`/teams/${team.id}`}
                  className="group rounded-card border-border bg-surface hover:border-accent/60 flex min-h-20 items-center gap-4 border p-4 transition-colors active:scale-[0.99]"
                >
                  <div className="bg-accent/15 text-accent flex size-12 shrink-0 items-center justify-center rounded-xl text-lg font-bold">
                    {team.name.slice(0, 1).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{team.name}</p>
                    <p className="text-muted text-sm">
                      {[team.season, t('teams.players', { count: players })]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                  {selection.active ? null : (
                    <ChevronRight
                      className="text-muted size-5 transition-transform group-hover:translate-x-0.5"
                      aria-hidden
                    />
                  )}
                </SelectableItem>
              </li>
            ))}
          </ul>
          <BulkActions kind="teams" selection={selection} />
        </div>
      )}

      <TeamFormDialog
        open={creating}
        onClose={() => setCreating(false)}
        onSubmit={async (input) => {
          try {
            await teamRepository.createTeam(input);
            setCreating(false);
            toast.show(t('teams.created'));
          } catch (error) {
            toast.show(t(errorKey(error)), { tone: 'error' });
          }
        }}
      />
    </>
  );
}
