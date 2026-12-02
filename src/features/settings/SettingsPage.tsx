import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Database,
  ExternalLink,
  HardDrive,
  Inbox,
  ShieldAlert,
  ShieldCheck,
  ShieldQuestion,
} from 'lucide-react';
import { SUPPORTED_LANGUAGES, type Language, type ThemePreference } from '@/core/schemas/settings';
import { useSettings } from '@/app/settings-context';
import {
  getPersistenceStatus,
  getStorageEstimate,
  requestPersistence,
  type PersistenceStatus,
} from '@/db/persistence';
import { formatBytes, formatDate } from '@/i18n/format';
import { Badge } from '@/ui/components/Badge';
import { Button } from '@/ui/components/Button';
import { Card, SectionTitle } from '@/ui/components/Card';
import { PageHeader } from '@/ui/components/PageHeader';
import { Segmented } from '@/ui/components/Segmented';
import { AiSettingsCard } from './AiSettingsCard';
import { ReceiveDialog } from '@/features/share/ReceiveDialog';

const LANGUAGE_NAMES: Record<Language, string> = { en: 'English', fr: 'Français' };
const REPO_URL = 'https://github.com/Modi-91/coachboard';

export function SettingsPage() {
  const { t, i18n } = useTranslation();
  const { settings, update } = useSettings();
  const [persistence, setPersistence] = useState<PersistenceStatus | null>(null);
  const [usage, setUsage] = useState<number | null>(null);
  const [receiving, setReceiving] = useState(false);

  useEffect(() => {
    void getPersistenceStatus().then(setPersistence);
    void getStorageEstimate().then((estimate) => setUsage(estimate?.usageBytes ?? null));
  }, []);

  const persistenceView = {
    granted: {
      tone: 'made' as const,
      icon: <ShieldCheck className="size-4" aria-hidden />,
      text: t('settings.storage.granted'),
    },
    'not-granted': {
      tone: 'warning' as const,
      icon: <ShieldAlert className="size-4" aria-hidden />,
      text: t('settings.storage.notGranted'),
    },
    unsupported: {
      tone: 'neutral' as const,
      icon: <ShieldQuestion className="size-4" aria-hidden />,
      text: t('settings.storage.unsupported'),
    },
  };

  return (
    <>
      <PageHeader title={t('settings.title')} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="flex flex-col gap-5">
          <Segmented<Language>
            label={t('settings.language')}
            value={settings.language ?? 'en'}
            options={SUPPORTED_LANGUAGES.map((value) => ({ value, label: LANGUAGE_NAMES[value] }))}
            onChange={(language) => void update({ language })}
          />
          <Segmented<ThemePreference>
            label={t('settings.theme')}
            value={settings.theme}
            options={(['dark', 'light', 'system'] as const).map((value) => ({
              value,
              label: t(`settings.themes.${value}`),
            }))}
            onChange={(theme) => void update({ theme })}
          />
        </Card>

        <Card>
          <SectionTitle>{t('settings.storage.title')}</SectionTitle>
          <dl className="flex flex-col gap-4">
            <div>
              <dt className="flex items-center gap-2 font-medium">
                <Database className="text-muted size-5" aria-hidden />
                {t('settings.storage.persistent')}
                {persistence ? (
                  <Badge tone={persistenceView[persistence].tone}>
                    {persistenceView[persistence].icon}
                    {t(`settings.storage.badge.${persistence}`)}
                  </Badge>
                ) : null}
              </dt>
              <dd className="text-muted mt-1 text-sm">
                {persistence ? persistenceView[persistence].text : t('common.loading')}
              </dd>
              {persistence === 'not-granted' ? (
                <Button
                  variant="secondary"
                  className="mt-3"
                  onClick={async () => setPersistence(await requestPersistence())}
                >
                  {t('settings.storage.request')}
                </Button>
              ) : null}
            </div>
            {usage !== null ? (
              <div className="text-muted flex items-center gap-2 text-sm">
                <HardDrive className="size-5" aria-hidden />
                {t('settings.storage.usage', { used: formatBytes(usage, i18n.language) })}
              </div>
            ) : null}
            <div>
              <dt className="font-medium">{t('settings.storage.lastBackup')}</dt>
              <dd className="text-muted mt-1 text-sm">
                {settings.lastBackupAt
                  ? formatDate(settings.lastBackupAt, i18n.language, {
                      dateStyle: 'long',
                      timeStyle: 'short',
                    })
                  : t('settings.storage.never')}
                {' · '}
                {t('settings.storage.backupComingSoon')}
              </dd>
            </div>
          </dl>
        </Card>

        <Card className="flex flex-col gap-3">
          <SectionTitle className="mb-0">{t('share.title')}</SectionTitle>
          <p className="text-muted text-sm">{t('share.settingsIntro')}</p>
          <Button
            variant="secondary"
            icon={<Inbox className="size-5" aria-hidden />}
            onClick={() => setReceiving(true)}
          >
            {t('share.receive')}
          </Button>
          {receiving ? <ReceiveDialog onClose={() => setReceiving(false)} /> : null}
        </Card>

        <AiSettingsCard />

        <Card className="lg:col-span-2">
          <SectionTitle>{t('settings.about.title')}</SectionTitle>
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <p className="text-muted">
              {t('settings.about.version', { version: __APP_VERSION__ })} ·{' '}
              {t('settings.about.license')}
            </p>
            <a
              href={REPO_URL}
              target="_blank"
              rel="noreferrer"
              className="text-accent inline-flex min-h-12 items-center gap-2 font-semibold hover:underline"
            >
              {t('settings.about.source')}
              <ExternalLink className="size-4" aria-hidden />
            </a>
          </div>
        </Card>
      </div>
    </>
  );
}
