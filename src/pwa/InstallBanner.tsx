import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Share, X } from 'lucide-react';
import { useSettings } from '@/app/settings-context';
import { Button, IconButton } from '@/ui/components/Button';
import { isIos, isStandalone } from './platform';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const SNOOZE_DAYS = 14;

/**
 * Explains how to install the app: native prompt on Android/Chrome,
 * Share > Add to Home Screen instructions on iPhone. Snoozed for 14 days when dismissed.
 */
export function InstallBanner() {
  const { t } = useTranslation();
  const { settings, update } = useSettings();
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [now] = useState(() => Date.now());

  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setDeferred(event as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, []);

  const dismissedAt = settings.installBannerDismissedAt;
  const snoozed = dismissedAt !== null && now - Date.parse(dismissedAt) < SNOOZE_DAYS * 86_400_000;
  const ios = isIos();
  if (isStandalone() || snoozed || (!deferred && !ios)) return null;

  const dismiss = () => void update({ installBannerDismissedAt: new Date().toISOString() });

  return (
    <aside
      aria-label={t('pwa.installTitle')}
      className="rounded-card border-accent/40 bg-accent/10 mb-5 flex animate-[cb-pop_200ms_ease-out] items-start gap-3 border p-4"
    >
      <div className="bg-accent text-on-accent flex size-10 shrink-0 items-center justify-center rounded-xl">
        {ios ? (
          <Share className="size-5" aria-hidden />
        ) : (
          <Download className="size-5" aria-hidden />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{t('pwa.installTitle')}</p>
        <p className="text-muted text-sm">{ios ? t('pwa.installIos') : t('pwa.installAndroid')}</p>
        {deferred ? (
          <Button
            className="mt-3"
            onClick={async () => {
              await deferred.prompt();
              await deferred.userChoice;
              setDeferred(null);
            }}
          >
            {t('pwa.installButton')}
          </Button>
        ) : null}
      </div>
      <IconButton label={t('pwa.dismiss')} onClick={dismiss} className="-mt-2 -mr-2">
        <X className="size-5" aria-hidden />
      </IconButton>
    </aside>
  );
}
