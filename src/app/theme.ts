import type { ThemePreference } from '@/core/schemas/settings';

const THEME_COLORS = { dark: '#0E1116', light: '#F7F7F5' } as const;

/**
 * Applies the theme to <html data-theme>. "system" follows the OS setting live.
 * Returns a cleanup function for the media query listener.
 */
export function applyTheme(preference: ThemePreference): () => void {
  const media = window.matchMedia?.('(prefers-color-scheme: light)');
  const set = () => {
    const resolved = preference === 'system' ? (media?.matches ? 'light' : 'dark') : preference;
    document.documentElement.dataset.theme = resolved;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', THEME_COLORS[resolved]);
  };
  set();
  if (preference !== 'system' || !media) return () => {};
  media.addEventListener('change', set);
  return () => media.removeEventListener('change', set);
}
