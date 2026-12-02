import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { BookOpen, FileDown, FileUp, Plus, Search } from 'lucide-react';
import { newId } from '@/core/ids';
import { PLAY_CATEGORIES, playFromTemplate, TEMPLATE_IDS, type TemplateId } from '@/core/playbook';
import { PlayImportError, playRepository } from '@/db/plays';
import { Badge } from '@/ui/components/Badge';
import { Button } from '@/ui/components/Button';
import { Dialog, DialogBody, DialogFooter } from '@/ui/components/Dialog';
import { EmptyState } from '@/ui/components/EmptyState';
import { TextField } from '@/ui/components/Field';
import { PageHeader } from '@/ui/components/PageHeader';
import { ListSkeleton } from '@/ui/components/Skeleton';
import { cn } from '@/ui/cn';
import { downloadPlays } from './files';
import { PlayThumbnail } from './PlayThumbnail';

const fold = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function NewPlayDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [template, setTemplate] = useState<TemplateId>('pick_and_roll');
  const [name, setName] = useState('');
  const create = async () => {
    const play = playFromTemplate(template, {
      id: newId(),
      name: name.trim() || t(`playbook.templates.${template}`),
      now: new Date().toISOString(),
    });
    await playRepository.save(play);
    onClose();
    void navigate(`/playbook/${play.id}/edit`);
  };
  return (
    <Dialog open={open} onClose={onClose} title={t('playbook.new')}>
      <DialogBody>
        <form
          id="new-play"
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void create();
          }}
        >
          <TextField
            label={t('playbook.nameLabel')}
            value={name}
            maxLength={60}
            placeholder={t(`playbook.templates.${template}`)}
            onChange={(event) => setName(event.target.value)}
          />
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-medium">{t('playbook.templateTitle')}</legend>
            {TEMPLATE_IDS.map((id) => {
              const preview = playFromTemplate(id, { id: newId(), name: '', now: '' });
              return (
                <label
                  key={id}
                  className={cn(
                    'has-[:focus-visible]:outline-focus flex cursor-pointer items-center gap-3 rounded-xl border p-2 has-[:focus-visible]:outline-2',
                    template === id ? 'border-accent bg-accent/10' : 'border-border',
                  )}
                >
                  <input
                    type="radio"
                    name="template"
                    className="sr-only"
                    checked={template === id}
                    onChange={() => setTemplate(id)}
                  />
                  <PlayThumbnail play={preview} className="h-16 w-16 shrink-0 rounded-lg" />
                  <span className="flex min-w-0 flex-col">
                    <span className="font-medium">{t(`playbook.templates.${id}`)}</span>
                    <span className="text-muted text-sm">{t(`playbook.templateHints.${id}`)}</span>
                  </span>
                </label>
              );
            })}
          </fieldset>
        </form>
      </DialogBody>
      <DialogFooter>
        <Button variant="ghost" onClick={onClose}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" form="new-play">
          {t('playbook.create')}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}

/** The team's playbook: plays drawn by the coach, from templates, the assistant or a file. */
export function PlaybookPage() {
  const { t } = useTranslation();
  const plays = useLiveQuery(() => playRepository.list(), []);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const visible = useMemo(() => {
    const q = fold(query.trim());
    return (plays ?? []).filter(
      (play) =>
        (!category || play.category === category) &&
        (!q || fold([play.name, ...play.tags, play.description].join(' ')).includes(q)),
    );
  }, [plays, query, category]);

  const importFile = async (file: File) => {
    try {
      const imported = await playRepository.importFile(await file.text());
      setMessage({ tone: 'ok', text: t('playbook.imported', { count: imported.length }) });
    } catch (error) {
      const code = error instanceof PlayImportError ? error.message : 'INVALID_PLAYBOOK_FILE';
      setMessage({ tone: 'error', text: t(`playbook.importError.${code}`) });
    }
  };

  const used = new Set((plays ?? []).map((p) => p.category));

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      <PageHeader
        title={t('playbook.title')}
        subtitle={t('playbook.subtitle')}
        actions={
          <Button icon={<Plus className="size-5" aria-hidden />} onClick={() => setCreating(true)}>
            {t('playbook.new')}
          </Button>
        }
      />
      <input
        ref={fileInput}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void importFile(file);
        }}
      />
      {plays === undefined ? (
        <ListSkeleton />
      ) : plays.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="size-8" aria-hidden />}
          title={t('playbook.emptyTitle')}
          body={t('playbook.emptyBody')}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button
                icon={<Plus className="size-5" aria-hidden />}
                onClick={() => setCreating(true)}
              >
                {t('playbook.new')}
              </Button>
              <Button
                variant="secondary"
                icon={<FileUp className="size-5" aria-hidden />}
                onClick={() => fileInput.current?.click()}
              >
                {t('playbook.import')}
              </Button>
            </div>
          }
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative min-w-0 flex-1 basis-56">
              <span className="sr-only">{t('playbook.searchLabel')}</span>
              <Search
                className="text-muted pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2"
                aria-hidden
              />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t('playbook.searchPlaceholder')}
                className="bg-surface-2 text-text placeholder:text-muted/70 focus:border-accent border-border min-h-12 w-full rounded-xl border pr-3 pl-10 text-base focus:outline-none"
              />
            </label>
            <Button
              variant="secondary"
              icon={<FileUp className="size-5" aria-hidden />}
              onClick={() => fileInput.current?.click()}
            >
              {t('playbook.import')}
            </Button>
            <Button
              variant="secondary"
              icon={<FileDown className="size-5" aria-hidden />}
              onClick={() => downloadPlays(plays, 'playbook.coachboard.json')}
            >
              {t('playbook.exportAll')}
            </Button>
          </div>
          <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="group">
            {[null, ...PLAY_CATEGORIES.filter((c) => used.has(c))].map((item) => (
              <button
                key={item ?? 'all'}
                type="button"
                aria-pressed={category === item}
                onClick={() => setCategory(item)}
                className={cn(
                  'min-h-10 shrink-0 rounded-full border px-4 text-sm font-medium whitespace-nowrap',
                  category === item
                    ? 'border-accent bg-accent text-on-accent'
                    : 'border-border text-muted hover:text-text',
                )}
              >
                {item ? t(`playbook.categories.${item}`) : t('playbook.allCategories')}
              </button>
            ))}
          </div>
          {visible.length === 0 ? <p className="text-muted">{t('playbook.noMatch')}</p> : null}
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {visible.map((play) => (
              <li key={play.id}>
                <Link
                  to={`/playbook/${play.id}`}
                  className="rounded-card border-border bg-surface hover:border-accent flex h-full flex-col gap-2 border p-2 transition-colors"
                >
                  <PlayThumbnail
                    play={play}
                    className={cn(
                      'w-full rounded-lg',
                      play.court === 'full' ? 'aspect-[3/5]' : 'aspect-[16/15]',
                    )}
                  />
                  <span className="truncate px-1 font-semibold">{play.name}</span>
                  <span className="flex flex-wrap items-center gap-1 px-1 pb-1">
                    <Badge tone="accent">{t(`playbook.categories.${play.category}`)}</Badge>
                    <span className="text-muted text-xs">
                      {t('playbook.steps', { count: play.steps.length })}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
      {message ? (
        <p
          role="status"
          className={cn('text-sm', message.tone === 'error' ? 'text-missed' : 'text-made')}
        >
          {message.text}
        </p>
      ) : null}
      {creating ? <NewPlayDialog open onClose={() => setCreating(false)} /> : null}
    </div>
  );
}
