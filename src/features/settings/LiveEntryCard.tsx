import { useTranslation } from 'react-i18next';
import { useSettings } from '@/app/settings-context';
import { Card, SectionTitle } from '@/ui/components/Card';
import { speechSupported } from '@/features/matches/useSpeech';

/** How the coach records a game: shot placement, voice, live alerts. */
export function LiveEntryCard() {
  const { t } = useTranslation();
  const { settings, update } = useSettings();
  const alerts = settings.liveAlerts;
  const setAlerts = (patch: Partial<typeof alerts>) =>
    void update({ liveAlerts: { ...alerts, ...patch } });
  const select =
    'bg-surface-2 border-border text-text min-h-11 rounded-xl border px-2 text-base focus:outline-none';

  return (
    <Card className="flex flex-col gap-4">
      <SectionTitle>{t('settings.live.title')}</SectionTitle>

      <label className="flex cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          className="accent-accent mt-1 size-5 shrink-0"
          checked={settings.placeShotsOnCourt}
          onChange={(event) => void update({ placeShotsOnCourt: event.target.checked })}
        />
        <span className="flex flex-col gap-0.5">
          <span className="font-medium">{t('settings.live.placeShots')}</span>
          <span className="text-muted text-sm">{t('settings.live.placeShotsHint')}</span>
        </span>
      </label>

      <div className="flex flex-col gap-0.5">
        <span className="font-medium">{t('settings.live.voice')}</span>
        <span className="text-muted text-sm">
          {speechSupported() ? t('settings.live.voiceHint') : t('settings.live.voiceUnsupported')}
        </span>
      </div>

      <label className="flex cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          className="accent-accent mt-1 size-5 shrink-0"
          checked={alerts.enabled}
          onChange={(event) => setAlerts({ enabled: event.target.checked })}
        />
        <span className="flex flex-col gap-0.5">
          <span className="font-medium">{t('settings.live.alerts')}</span>
          <span className="text-muted text-sm">{t('settings.live.alertsHint')}</span>
        </span>
      </label>

      {alerts.enabled ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            {t('settings.live.missedStreak')}
            <select
              className={select}
              value={alerts.missedStreak}
              onChange={(event) => setAlerts({ missedStreak: Number(event.target.value) })}
            >
              {[2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {t('settings.live.missedStreakValue', { count: n })}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            {t('settings.live.opponentRun')}
            <select
              className={select}
              value={alerts.opponentRun}
              onChange={(event) => setAlerts({ opponentRun: Number(event.target.value) })}
            >
              {[6, 8, 10, 12].map((n) => (
                <option key={n} value={n}>
                  {t('settings.live.opponentRunValue', { points: n })}
                </option>
              ))}
            </select>
          </label>
        </div>
      ) : null}
    </Card>
  );
}
