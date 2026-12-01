import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import type { FilterValues } from './filters';

export interface FilterOption {
  value: string;
  label: string;
}

function FilterSelect({
  label,
  value,
  options,
  allLabel,
  onChange,
}: {
  label: string;
  value: string;
  options: FilterOption[];
  allLabel: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1">
      <label htmlFor={id} className="text-muted text-xs font-semibold">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="bg-surface-2 border-border text-text focus:border-accent min-h-11 w-full min-w-0 rounded-xl border px-3 text-sm focus:outline-none"
      >
        <option value="">{allLabel}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

/** One row of filters above the charts. A filter is shown only when it has choices. */
export function FilterBar({
  values,
  onChange,
  players,
  matches,
  periods,
}: {
  values: FilterValues;
  onChange: (values: FilterValues) => void;
  players?: FilterOption[];
  matches?: FilterOption[];
  periods?: FilterOption[];
}) {
  const { t } = useTranslation();
  return (
    <div
      className="flex flex-wrap gap-2 sm:flex-nowrap"
      role="group"
      aria-label={t('stats.filters')}
    >
      {players && players.length > 1 ? (
        <FilterSelect
          label={t('stats.player')}
          value={values.playerId}
          options={players}
          allLabel={t('stats.allPlayers')}
          onChange={(playerId) => onChange({ ...values, playerId })}
        />
      ) : null}
      {matches && matches.length > 1 ? (
        <FilterSelect
          label={t('stats.game')}
          value={values.matchId}
          options={matches}
          allLabel={t('stats.allGames')}
          onChange={(matchId) => onChange({ ...values, matchId })}
        />
      ) : null}
      {periods && periods.length > 1 ? (
        <FilterSelect
          label={t('stats.period')}
          value={values.periodKey}
          options={periods}
          allLabel={t('stats.allPeriods')}
          onChange={(periodKey) => onChange({ ...values, periodKey })}
        />
      ) : null}
    </div>
  );
}
