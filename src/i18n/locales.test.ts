import { describe, expect, it } from 'vitest';
import en from '@/locales/en.json';
import fr from '@/locales/fr.json';
import { ERROR_CODES } from '@/core/errors';
import { formatBytes } from './format';

function flattenKeys(value: unknown, prefix = ''): string[] {
  if (value === null || typeof value !== 'object') return [prefix];
  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
    flattenKeys(child, prefix ? `${prefix}.${key}` : key),
  );
}

function placeholders(text: string): string[] {
  return [...text.matchAll(/{{\s*(\w+)\s*}}/g)].map((m) => m[1] ?? '').sort();
}

describe('locales', () => {
  const enKeys = flattenKeys(en).sort();
  const frKeys = flattenKeys(fr).sort();

  it('en.json and fr.json have exactly the same keys', () => {
    expect(frKeys).toEqual(enKeys);
  });

  it('every domain error code has a translation', () => {
    for (const code of ERROR_CODES) expect(enKeys).toContain(`errors.${code}`);
  });

  it('no translation is empty and placeholders match between languages', () => {
    const get = (obj: unknown, path: string) =>
      path.split('.').reduce<unknown>((acc, k) => (acc as Record<string, unknown>)[k], obj);
    for (const key of enKeys) {
      const e = get(en, key) as string;
      const f = get(fr, key) as string;
      expect(e.trim(), key).not.toBe('');
      expect(f.trim(), key).not.toBe('');
      expect(placeholders(f), key).toEqual(placeholders(e));
    }
  });
});

describe('formatBytes', () => {
  it('formats sizes per locale', () => {
    expect(formatBytes(512, 'en')).toBe('512 byte');
    expect(formatBytes(1536, 'en')).toBe('1.5 kB');
    expect(formatBytes(1536, 'fr')).toMatch(/^1,5\s?ko$/);
  });
});
