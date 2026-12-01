import { describe, expect, it } from 'vitest';
import { detectLanguage } from './settings';

describe('detectLanguage', () => {
  it('uses the first supported browser language', () => {
    expect(detectLanguage(['de-DE', 'fr-FR', 'en'])).toBe('fr');
    expect(detectLanguage(['en-GB', 'fr'])).toBe('en');
  });

  it('falls back to English', () => {
    expect(detectLanguage(['es-ES', 'it'])).toBe('en');
    expect(detectLanguage([])).toBe('en');
  });
});
