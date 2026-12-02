import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  Check,
  Eraser,
  Hand,
  Magnet,
  MoveUpRight,
  Plus,
  Redo2,
  Shield,
  Trash2,
  Undo2,
} from 'lucide-react';
import {
  addArrow,
  ballPosition,
  hasDefense,
  insertNextStep,
  moveBall,
  moveToken,
  PLAY_CATEGORIES,
  removeArrow,
  removeStep,
  setStepNote,
  toggleDefense,
  type ArrowKind,
  type Play,
  type PlayPoint,
  type TokenId,
} from '@/core/playbook';
import { playRepository } from '@/db/plays';
import { useSettings } from '@/app/settings-context';
import { Button, IconButton } from '@/ui/components/Button';
import { Card, SectionTitle } from '@/ui/components/Card';
import { TextField } from '@/ui/components/Field';
import { Segmented } from '@/ui/components/Segmented';
import { ListSkeleton } from '@/ui/components/Skeleton';
import { useElementWidth } from '@/ui/court/useElementWidth';
import { cn } from '@/ui/cn';
import { PlayCourt, type DrawingArrow } from './PlayCourt';
import { usePlayEditor } from './usePlayEditor';

type Tool = 'select' | ArrowKind | 'erase';
const TOOLS: Tool[] = ['select', 'move', 'pass', 'dribble', 'screen', 'erase'];

/** Small inline pictograms of the four arrow kinds, matching what is drawn on the court. */
function ToolIcon({ tool }: { tool: Tool }) {
  if (tool === 'select') return <Hand className="size-5" aria-hidden />;
  if (tool === 'erase') return <Eraser className="size-5" aria-hidden />;
  const common = {
    stroke: 'currentColor',
    strokeWidth: 2,
    fill: 'none',
    strokeLinecap: 'round' as const,
  };
  return (
    <svg viewBox="0 0 24 24" className="size-5" aria-hidden>
      {tool === 'move' ? <path {...common} d="M3 20 L19 6 M13 6 H19 V12" /> : null}
      {tool === 'pass' ? (
        <path {...common} strokeDasharray="3 3" d="M3 20 L19 6 M13 6 H19 V12" />
      ) : null}
      {tool === 'dribble' ? (
        <path {...common} d="M3 20 L6 14 L9 18 L12 12 L15 16 L19 7 M14 7 H19 V12" />
      ) : null}
      {tool === 'screen' ? <path {...common} d="M3 20 L16 7 M12 3 L20 11" /> : null}
    </svg>
  );
}

const fieldClass =
  'bg-surface-2 text-text placeholder:text-muted/70 focus:border-accent border-border min-h-12 w-full rounded-xl border px-3.5 py-2.5 text-base font-normal focus:outline-none';

function Toggle({
  pressed,
  onClick,
  label,
  icon,
}: {
  pressed: boolean;
  onClick: () => void;
  label: string;
  icon: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        'inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3 text-sm font-medium transition-colors',
        pressed
          ? 'border-accent bg-accent/15 text-accent'
          : 'border-border text-muted hover:text-text',
      )}
    >
      {icon}
      {label}
    </button>
  );
}

function InfoForm({ play, commit }: { play: Play; commit: (next: Play, key?: string) => void }) {
  const { t } = useTranslation();
  // The tags field keeps the coach's raw text; the play stores the cleaned list.
  const [tags, setTags] = useState(play.tags.join(', '));
  return (
    <Card className="flex flex-col gap-4">
      <SectionTitle>{t('playbook.editor.info')}</SectionTitle>
      <TextField
        label={t('playbook.editor.name')}
        value={play.name}
        maxLength={60}
        onChange={(event) => commit({ ...play, name: event.target.value }, 'name')}
      />
      <label className="flex flex-col gap-2 text-sm font-medium">
        {t('playbook.editor.category')}
        <select
          className={fieldClass}
          value={play.category}
          onChange={(event) =>
            commit({ ...play, category: event.target.value as Play['category'] })
          }
        >
          {PLAY_CATEGORIES.map((category) => (
            <option key={category} value={category}>
              {t(`playbook.categories.${category}`)}
            </option>
          ))}
        </select>
      </label>
      <TextField
        label={t('playbook.tags')}
        hint={t('playbook.editor.tagsHint')}
        value={tags}
        onChange={(event) => {
          setTags(event.target.value);
          const list = [
            ...new Set(
              event.target.value
                .split(',')
                .map((tag) => tag.trim().slice(0, 30))
                .filter(Boolean),
            ),
          ].slice(0, 10);
          commit({ ...play, tags: list }, 'tags');
        }}
      />
      <label className="flex flex-col gap-2 text-sm font-medium">
        {t('playbook.description')}
        <textarea
          className={fieldClass}
          rows={3}
          maxLength={1000}
          value={play.description}
          onChange={(event) => commit({ ...play, description: event.target.value }, 'description')}
        />
      </label>
      <label className="flex flex-col gap-2 text-sm font-medium">
        {t('playbook.instructions')}
        <textarea
          className={fieldClass}
          rows={4}
          maxLength={2000}
          value={play.instructions}
          onChange={(event) =>
            commit({ ...play, instructions: event.target.value }, 'instructions')
          }
        />
      </label>
    </Card>
  );
}

function Editor({ initial }: { initial: Play }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { settings } = useSettings();
  const { play, commit, undo, redo, canUndo, canRedo, status, invalid, flush } =
    usePlayEditor(initial);
  const [index, setIndex] = useState(0);
  const [tool, setTool] = useState<Tool>('select');
  const [snap, setSnap] = useState(true);
  const [drawing, setDrawing] = useState<(DrawingArrow & { id: TokenId }) | null>(null);
  const [ref, width] = useElementWidth<HTMLDivElement>();

  const current = Math.min(index, play.steps.length - 1);
  const step = play.steps[current]!;
  const ball = step.ball ? ballPosition(step.ball, step.players) : null;

  // Keyboard shortcuts on desktop: Ctrl/Cmd+Z, Ctrl+Shift+Z or Ctrl+Y.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select')) return;
      if (!(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      if (key === 'z' && !event.shiftKey) {
        event.preventDefault();
        undo();
      } else if (key === 'y' || (key === 'z' && event.shiftKey)) {
        event.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  const arrowTool = tool !== 'select' && tool !== 'erase' ? tool : null;

  const startArrow = (id: TokenId) => {
    if (!arrowTool) return;
    const from = step.players.find((p) => p.id === id);
    if (!from) return;
    setDrawing({ id, kind: arrowTool, from, to: from });
  };
  const endArrow = (point: PlayPoint) => {
    if (!drawing) return;
    setDrawing(null);
    if (Math.hypot(point.x - drawing.from.x, point.y - drawing.from.y) < 0.6) return;
    commit(addArrow(play, current, drawing.id, drawing.kind, point, snap));
  };

  const done = async () => {
    await flush();
    void navigate(`/playbook/${play.id}`);
  };

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <Link
            to="/playbook"
            className="text-muted hover:text-text inline-flex min-h-10 items-center gap-1 text-sm font-medium"
          >
            <ArrowLeft className="size-4" aria-hidden />
            {t('playbook.back')}
          </Link>
          <h1 className="truncate text-2xl font-bold tracking-tight">
            {play.name || t('playbook.editor.title')}
          </h1>
        </div>
        <div className="flex items-center gap-1">
          <span className="text-muted mr-2 text-xs" aria-live="polite">
            {status === 'saving' ? t('playbook.editor.saving') : t('playbook.editor.saved')}
          </span>
          <IconButton label={t('playbook.editor.undo')} disabled={!canUndo} onClick={undo}>
            <Undo2 className="size-5" aria-hidden />
          </IconButton>
          <IconButton label={t('playbook.editor.redo')} disabled={!canRedo} onClick={redo}>
            <Redo2 className="size-5" aria-hidden />
          </IconButton>
          <Button icon={<Check className="size-5" aria-hidden />} onClick={() => void done()}>
            {t('playbook.editor.done')}
          </Button>
        </div>
      </header>

      {invalid ? (
        <p className="text-warning text-sm" role="alert">
          {t('playbook.editor.invalid')}
        </p>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-3">
          <div
            role="toolbar"
            aria-label={t('playbook.editor.toolsLabel')}
            className="border-border bg-surface grid grid-cols-6 gap-1 rounded-2xl border p-1"
          >
            {TOOLS.map((item) => (
              <button
                key={item}
                type="button"
                aria-pressed={tool === item}
                onClick={() => setTool(item)}
                className={cn(
                  'flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-medium transition-colors sm:text-xs',
                  tool === item ? 'bg-accent text-on-accent' : 'text-muted hover:bg-surface-2',
                )}
              >
                <ToolIcon tool={item} />
                {t(`playbook.editor.tools.${item}`)}
              </button>
            ))}
          </div>
          <p className="text-muted text-sm">{t(`playbook.editor.toolHints.${tool}`)}</p>

          <div
            ref={ref}
            className="mx-auto w-full"
            style={{ maxWidth: play.court === 'full' ? 420 : 720 }}
          >
            <PlayCourt
              width={width}
              view={play.court}
              ariaLabel={t('playbook.courtLabel', { name: play.name })}
              themeKey={settings.theme}
              players={step.players}
              ball={ball}
              arrows={step.arrows}
              draggable={tool === 'select'}
              cursor={arrowTool ? 'crosshair' : tool === 'erase' ? 'pointer' : 'grab'}
              onTokenMoved={(id, point) => commit(moveToken(play, current, id, point, snap))}
              onBallMoved={(point) => commit(moveBall(play, current, point))}
              onTokenPointerDown={arrowTool ? startArrow : undefined}
              onArrowTap={
                tool === 'erase' ? (id) => commit(removeArrow(play, current, id)) : undefined
              }
              onPointerMove={(point) => {
                if (drawing) setDrawing({ ...drawing, to: point });
              }}
              onPointerUp={endArrow}
              drawing={drawing}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Toggle
              pressed={hasDefense(step)}
              onClick={() => commit(toggleDefense(play, current))}
              label={t('playbook.editor.defense')}
              icon={<Shield className="size-4" aria-hidden />}
            />
            <Toggle
              pressed={snap}
              onClick={() => setSnap((v) => !v)}
              label={t('playbook.editor.snap')}
              icon={<Magnet className="size-4" aria-hidden />}
            />
            <div className="ml-auto w-full sm:w-72">
              <Segmented
                label={t('playbook.editor.court')}
                value={play.court}
                options={[
                  { value: 'half', label: t('playbook.editor.half') },
                  { value: 'full', label: t('playbook.editor.full') },
                ]}
                onChange={(court) => commit({ ...play, court })}
              />
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-4">
          <Card className="flex flex-col gap-3">
            <SectionTitle>{t('playbook.editor.steps')}</SectionTitle>
            <ol className="flex flex-wrap gap-2">
              {play.steps.map((item, i) => (
                <li key={item.id}>
                  <button
                    type="button"
                    aria-current={i === current ? 'step' : undefined}
                    onClick={() => setIndex(i)}
                    className={cn(
                      'min-h-11 min-w-11 rounded-xl border px-3 text-sm font-semibold tabular-nums',
                      i === current
                        ? 'border-accent bg-accent text-on-accent'
                        : 'border-border text-muted hover:text-text',
                    )}
                    aria-label={t('playbook.editor.step', { n: i + 1 })}
                  >
                    {i + 1}
                  </button>
                </li>
              ))}
            </ol>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                icon={<Plus className="size-5" aria-hidden />}
                disabled={play.steps.length >= 20}
                title={t('playbook.editor.addStepHint')}
                onClick={() => {
                  commit(insertNextStep(play, current));
                  setIndex(current + 1);
                }}
              >
                {t('playbook.editor.addStep')}
              </Button>
              <IconButton
                label={t('playbook.editor.deleteStep')}
                disabled={play.steps.length <= 1}
                onClick={() => {
                  commit(removeStep(play, current));
                  setIndex(Math.max(0, current - 1));
                }}
              >
                <Trash2 className="size-5" aria-hidden />
              </IconButton>
            </div>
            <p className="text-muted flex items-center gap-1.5 text-xs">
              <MoveUpRight className="size-3.5" aria-hidden />
              {t('playbook.editor.addStepHint')}
            </p>
            <label className="flex flex-col gap-2 text-sm font-medium">
              {t('playbook.editor.note')}
              <textarea
                className={fieldClass}
                rows={2}
                maxLength={300}
                placeholder={t('playbook.editor.notePlaceholder')}
                value={step.note}
                onChange={(event) =>
                  commit(setStepNote(play, current, event.target.value), `note-${step.id}`)
                }
              />
            </label>
          </Card>
          <InfoForm play={play} commit={commit} />
        </div>
      </div>
    </div>
  );
}

/** Play editor: optimized for tablet and desktop, usable on a phone. */
export function PlayEditorPage() {
  const { t } = useTranslation();
  const { playId = '' } = useParams();
  // Loaded once: afterwards the editor owns the play (autosave writes it back).
  const play = useLiveQuery(async () => (await playRepository.get(playId)) ?? null, [playId]);
  if (play === undefined) return <ListSkeleton />;
  if (play === null) return <p className="text-muted">{t('playbook.notFound')}</p>;
  return <Editor key={play.id} initial={play} />;
}
