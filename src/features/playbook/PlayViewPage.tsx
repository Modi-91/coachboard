import { useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import type Konva from 'konva';
import { ArrowLeft, Copy, Share2, ImageDown, Pencil, Trash2 } from 'lucide-react';
import { playRepository } from '@/db/plays';
import { Badge } from '@/ui/components/Badge';
import { Button } from '@/ui/components/Button';
import { Card, SectionTitle } from '@/ui/components/Card';
import { ConfirmDialog } from '@/ui/components/ConfirmDialog';
import { PageHeader } from '@/ui/components/PageHeader';
import { ListSkeleton } from '@/ui/components/Skeleton';
import { downloadDataUrl, slug } from './files';
import { shareFileName } from '@/core/share';
import { ShareDialog } from '@/features/share/ShareDialog';
import { PlayAnimator } from './PlayAnimator';

/** A play, animated: what the coach shows on a phone or tablet at practice. */
export function PlayViewPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { playId = '' } = useParams();
  const play = useLiveQuery(async () => (await playRepository.get(playId)) ?? null, [playId]);
  const stage = useRef<Konva.Stage>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [sharing, setSharing] = useState(false);

  const back = (
    <Link
      to="/playbook"
      className="text-muted hover:text-text mb-2 inline-flex min-h-10 items-center gap-1 text-sm font-medium"
    >
      <ArrowLeft className="size-4" aria-hidden />
      {t('playbook.back')}
    </Link>
  );
  if (play === undefined) return <ListSkeleton />;
  if (play === null) {
    return (
      <div className="mx-auto max-w-3xl">
        <PageHeader title={t('playbook.title')} back={back} />
        <p className="text-muted">{t('playbook.notFound')}</p>
      </div>
    );
  }

  const exportPng = () => {
    const url = stage.current?.toDataURL({ pixelRatio: 2, mimeType: 'image/png' });
    if (url) downloadDataUrl(url, `${slug(play.name)}.png`);
  };
  const duplicate = async () => {
    const copy = await playRepository.duplicate(
      play,
      t('playbook.copyName', { name: play.name }).slice(0, 60),
    );
    void navigate(`/playbook/${copy.id}/edit`);
  };

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      <PageHeader
        title={play.name}
        back={back}
        subtitle={
          <span className="flex flex-wrap items-center gap-1.5">
            <Badge tone="accent">{t(`playbook.categories.${play.category}`)}</Badge>
            {play.tags.map((tag) => (
              <Badge key={tag}>{tag}</Badge>
            ))}
            <span className="text-sm">{t('playbook.steps', { count: play.steps.length })}</span>
          </span>
        }
        actions={
          <Button
            icon={<Pencil className="size-5" aria-hidden />}
            onClick={() => void navigate(`/playbook/${play.id}/edit`)}
          >
            {t('playbook.edit')}
          </Button>
        }
      />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card className="p-3 sm:p-4">
          <PlayAnimator play={play} stageRef={stage} maxWidth={play.court === 'full' ? 440 : 640} />
        </Card>
        <div className="flex flex-col gap-4">
          {play.description || play.instructions ? (
            <Card className="flex flex-col gap-3">
              {play.description ? (
                <div>
                  <SectionTitle className="mb-1">{t('playbook.description')}</SectionTitle>
                  <p className="whitespace-pre-wrap">{play.description}</p>
                </div>
              ) : null}
              {play.instructions ? (
                <div>
                  <SectionTitle className="mb-1">{t('playbook.instructions')}</SectionTitle>
                  <p className="whitespace-pre-wrap">{play.instructions}</p>
                </div>
              ) : null}
            </Card>
          ) : null}
          <Card className="grid grid-cols-2 gap-2">
            <Button
              variant="secondary"
              icon={<Copy className="size-5" aria-hidden />}
              onClick={() => void duplicate()}
            >
              {t('playbook.duplicate')}
            </Button>
            <Button
              variant="secondary"
              icon={<ImageDown className="size-5" aria-hidden />}
              onClick={exportPng}
            >
              {t('playbook.exportPng')}
            </Button>
            <Button
              variant="secondary"
              icon={<Share2 className="size-5" aria-hidden />}
              onClick={() => setSharing(true)}
            >
              {t('playbook.share')}
            </Button>
            <Button
              variant="ghost"
              className="text-missed"
              icon={<Trash2 className="size-5" aria-hidden />}
              onClick={() => setConfirmDelete(true)}
            >
              {t('playbook.delete')}
            </Button>
          </Card>
        </div>
      </div>
      {sharing ? (
        <ShareDialog
          title={t('playbook.share')}
          intro={t('share.playIntro', { name: play.name })}
          onClose={() => setSharing(false)}
          load={async () => ({
            fileName: shareFileName('play', play.name),
            json: JSON.stringify(playRepository.toFile([play])),
          })}
        />
      ) : null}
      <ConfirmDialog
        open={confirmDelete}
        destructive
        title={t('playbook.deleteTitle')}
        body={t('playbook.deleteBody', { name: play.name })}
        confirmLabel={t('playbook.delete')}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => {
          setConfirmDelete(false);
          void playRepository.remove(play.id).then(() => navigate('/playbook'));
        }}
      />
    </div>
  );
}
