import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, X } from 'lucide-react';
import {
  SHOT_ZONES,
  ZONE_LABEL_POINTS,
  placedShots,
  summarizeShooting,
  type ShotRecord,
} from '@/core/stats';
import { Segmented } from '@/ui/components/Segmented';
import { HalfCourt } from '@/ui/court/HalfCourt';
import { courtToPixels } from '@/ui/court/courtLayout';
import { useElementWidth } from '@/ui/court/useElementWidth';
import { useSettings } from '@/app/settings-context';
import { formatPct } from './format';

type Mode = 'shots' | 'zones';

/**
 * Shot chart: every shot (green dot made, red cross missed), or the success rate per
 * zone. Free throws are not on the chart: they have no position, and neither have shots
 * recorded in quick entry (they still count in every percentage).
 */
export function ShotChart({ shots: all, title }: { shots: readonly ShotRecord[]; title: string }) {
  const { t, i18n } = useTranslation();
  const { settings } = useSettings();
  const [mode, setMode] = useState<Mode>('shots');
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const shots = placedShots(all);
  const unplaced = all.length - shots.length;
  const zones = summarizeShooting(shots, []).zones;
  const made = shots.filter((s) => s.made).length;

  return (
    <div className="flex flex-col gap-3">
      <Segmented
        label={t('stats.chartMode')}
        value={mode}
        onChange={setMode}
        options={[
          { value: 'shots', label: t('stats.modeShots') },
          { value: 'zones', label: t('stats.modeZones') },
        ]}
      />
      <div ref={ref} className="relative mx-auto w-full max-w-md">
        <HalfCourt
          width={width}
          themeKey={settings.theme}
          markers={mode === 'shots' ? shots.map((s) => ({ ...s })) : []}
          ariaLabel={`${title}: ${t('stats.shotsSummary', { made, attempted: shots.length })}`}
        />
        {mode === 'zones' && width > 0
          ? SHOT_ZONES.map((zone) => {
              const split = zones[zone];
              const { left, top } = courtToPixels(ZONE_LABEL_POINTS[zone], width);
              const half = 30;
              return (
                <div
                  key={zone}
                  aria-hidden
                  className="bg-surface/90 border-border text-text pointer-events-none absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center rounded-lg border px-1.5 py-0.5 shadow-sm"
                  style={{ left: Math.min(Math.max(left, half), width - half), top }}
                >
                  <span className="tabular text-sm leading-tight font-bold">
                    {formatPct(split, i18n.language)}
                  </span>
                  <span className="tabular text-muted text-[11px] leading-tight">
                    {split.made}/{split.attempted}
                  </span>
                </div>
              );
            })
          : null}
      </div>

      {unplaced > 0 ? (
        <p className="text-muted text-center text-xs">
          {t('stats.unplacedShots', { count: unplaced })}
        </p>
      ) : null}
      {mode === 'shots' ? (
        <p className="text-muted flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-sm">
          <span className="inline-flex items-center gap-1">
            <Check className="text-made size-4" aria-hidden />
            {t('stats.legendMade', { count: made })}
          </span>
          <span className="inline-flex items-center gap-1">
            <X className="text-missed size-4" aria-hidden />
            {t('stats.legendMissed', { count: shots.length - made })}
          </span>
        </p>
      ) : (
        <table className="tabular w-full text-sm">
          <caption className="sr-only">{t('stats.zonesTable')}</caption>
          <thead>
            <tr className="text-muted text-right">
              <th className="py-1.5 text-left font-medium">{t('stats.zone')}</th>
              <th className="px-2 font-medium">{t('stats.madeAttempted')}</th>
              <th className="pl-2 font-medium">%</th>
            </tr>
          </thead>
          <tbody>
            {SHOT_ZONES.map((zone) => (
              <tr key={zone} className="border-border border-t text-right">
                <td className="py-1.5 text-left">{t(`stats.zones.${zone}`)}</td>
                <td className="px-2">
                  {zones[zone].made}/{zones[zone].attempted}
                </td>
                <td className="pl-2 font-semibold">{formatPct(zones[zone], i18n.language)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
