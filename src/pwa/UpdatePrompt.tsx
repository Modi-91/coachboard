import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { useToast } from '@/ui/toast';

/** Registers the service worker and shows a toast when a new version is ready. */
export function UpdatePrompt() {
  const { t } = useTranslation();
  const toast = useToast();
  const {
    needRefresh: [needRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      // Check for updates every hour while the app stays open.
      if (registration) setInterval(() => void registration.update(), 60 * 60 * 1000);
    },
  });

  useEffect(() => {
    if (needRefresh) {
      toast.show(t('pwa.updateAvailable'), {
        tone: 'info',
        durationMs: Infinity,
        action: { label: t('pwa.reload'), onClick: () => void updateServiceWorker(true) },
      });
    }
  }, [needRefresh, t, toast, updateServiceWorker]);

  useEffect(() => {
    if (offlineReady) {
      toast.show(t('pwa.offlineReady'), { tone: 'success' });
      setOfflineReady(false);
    }
  }, [offlineReady, setOfflineReady, t, toast]);

  return null;
}
