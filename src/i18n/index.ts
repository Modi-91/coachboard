import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from '@/locales/en.json';
import fr from '@/locales/fr.json';
import type { Language } from '@/core/schemas/settings';
import type { ErrorCode } from '@/core/errors';
import { isDomainError } from '@/core/errors';

export const resources = { en: { translation: en }, fr: { translation: fr } } as const;

export async function initI18n(language: Language): Promise<typeof i18n> {
  await i18n.use(initReactI18next).init({
    resources,
    lng: language,
    fallbackLng: 'en',
    interpolation: { escapeValue: false }, // React already escapes
    returnNull: false,
  });
  document.documentElement.lang = language;
  return i18n;
}

export async function changeLanguage(language: Language): Promise<void> {
  await i18n.changeLanguage(language);
  document.documentElement.lang = language;
}

/** Translation key for any thrown value: domain codes map to errors.<CODE>. */
export function errorKey(error: unknown): `errors.${ErrorCode | 'UNKNOWN'}` {
  return isDomainError(error) ? `errors.${error.code}` : 'errors.UNKNOWN';
}

export default i18n;
