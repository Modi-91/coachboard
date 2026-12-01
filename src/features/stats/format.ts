import type { TFunction } from 'i18next';
import { periodInfo } from '@/core/match/periods';
import { pct, type Split } from '@/core/stats';
import { formatNumber } from '@/i18n/format';

/** "45 %" (locale-aware), or "—" when there was no attempt. */
export function formatPct(split: Split, locale: string): string {
  const value = pct(split);
  return value === null
    ? '—'
    : formatNumber(value / 100, locale, { style: 'percent', maximumFractionDigits: 0 });
}

export function formatAverage(value: number, locale: string): string {
  return formatNumber(value, locale, { maximumFractionDigits: 1 });
}

export function formatSigned(value: number, locale: string): string {
  return formatNumber(value, locale, { maximumFractionDigits: 1, signDisplay: 'exceptZero' });
}

/** "Q1", "H2", "OT1" keys to translated labels ("QT1", "MT2", "P1"). */
export function periodKeyLabel(t: TFunction, key: string, long = false): string {
  const kind = key.replace(/\d+$/, '') as ReturnType<typeof periodInfo>['kind'];
  const n = Number(key.replace(/^\D+/, ''));
  return t(long ? `periods.${kind}_long` : `periods.${kind}`, { n });
}
